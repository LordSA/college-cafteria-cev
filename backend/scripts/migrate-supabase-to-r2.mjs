import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { createClient } from '@supabase/supabase-js';

function loadDevVars(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

const PY_OPTIMIZER = `
import io, sys
from PIL import Image, ImageOps

src_path, dst_path = sys.argv[1], sys.argv[2]
target_bytes = int(sys.argv[3]) if len(sys.argv) > 3 else 160 * 1024
max_dim = int(sys.argv[4]) if len(sys.argv) > 4 else 1080

with Image.open(src_path) as im:
    im = ImageOps.exif_transpose(im)
    if im.mode not in ('RGB', 'RGBA'):
        im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB')

    w, h = im.size
    base_scale = min(1.0, max_dim / max(w, h, 1))
    best_bytes = None

    for factor in (1.0, 0.82, 0.65):
        nw = max(1, round(w * base_scale * factor))
        nh = max(1, round(h * base_scale * factor))
        resized = im if (nw == w and nh == h) else im.resize((nw, nh), Image.Resampling.LANCZOS)
        for q in (84, 76, 68, 60, 52):
            buf = io.BytesIO()
            resized.save(buf, format='WEBP', quality=q, method=6)
            data = buf.getvalue()
            if best_bytes is None or len(data) < len(best_bytes):
                best_bytes = data
            if len(data) <= target_bytes:
                best_bytes = data
                break
        if best_bytes is not None and len(best_bytes) <= target_bytes:
            break

with open(dst_path, 'wb') as f:
    f.write(best_bytes)
print(len(best_bytes))
`;

function optimizeBufferToWebp(inputBuffer, originalExt) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cev-webp-'));
  const srcPath = path.join(tmpDir, `input.${originalExt || 'bin'}`);
  const dstPath = path.join(tmpDir, 'output.webp');
  try {
    fs.writeFileSync(srcPath, inputBuffer);
    execFileSync('python', ['-c', PY_OPTIMIZER, srcPath, dstPath, '163840', '1080'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return fs.readFileSync(dstPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function toTargetWebpKey(rawKey) {
  let clean = rawKey;
  const marker = '/storage/v1/object/public/food-images/';
  const idx = clean.indexOf(marker);
  if (idx !== -1) {
    clean = clean.slice(idx + marker.length);
  } else if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return null;
  }
  clean = clean.replace(/^\/+/, '');
  if (!clean.startsWith('food/')) {
    clean = `food/${path.posix.basename(clean)}`;
  }
  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  return `${stem}.webp`;
}

function extractSourceStoragePath(imageKey) {
  const marker = '/storage/v1/object/public/food-images/';
  const idx = imageKey.indexOf(marker);
  if (idx !== -1) {
    return imageKey.slice(idx + marker.length).replace(/^\/+/, '');
  }
  if (!imageKey.startsWith('http://') && !imageKey.startsWith('https://')) {
    return imageKey.replace(/^\/+/, '');
  }
  return null;
}

async function r2ObjectExists(s3, bucket, key) {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { exists: true, size: res.ContentLength || 0, contentType: res.ContentType };
  } catch {
    return { exists: false };
  }
}

async function main() {
  const varsPath = path.resolve(process.cwd(), '.dev.vars');
  const vars = loadDevVars(varsPath);
  const args = new Set(process.argv.slice(2));
  const forceUpdateDb = args.has('--force-update-db');
  const updateDbOnly = args.has('--update-db');

  const bucket = vars.R2_BUCKET_NAME;
  const publicBase = (vars.R2_PUBLIC_URL || '').replace(/\/+$/, '');
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${vars.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: vars.R2_ACCESS_KEY_ID,
      secretAccessKey: vars.R2_SECRET_ACCESS_KEY,
    },
  });

  const sb = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY);

  const { data: menuItems, error: menuErr } = await sb
    .from('menu_items')
    .select('id, name, image_key')
    .not('image_key', 'is', null);
  if (menuErr) throw menuErr;

  const { data: sbFiles, error: listErr } = await sb.storage
    .from('food-images')
    .list('food', { limit: 500 });
  if (listErr) throw listErr;

  const filesToMigrate = new Map();
  for (const f of sbFiles || []) {
    if (!f.name || f.name.endsWith('/')) continue;
    const srcPath = `food/${f.name}`;
    const dstKey = toTargetWebpKey(srcPath);
    if (dstKey) filesToMigrate.set(srcPath, dstKey);
  }
  for (const item of menuItems || []) {
    if (!item.image_key) continue;
    const srcPath = extractSourceStoragePath(item.image_key);
    const dstKey = toTargetWebpKey(item.image_key);
    if (srcPath && dstKey) {
      filesToMigrate.set(srcPath, dstKey);
    }
  }

  let totalOriginalBytes = 0;
  let totalOptimizedBytes = 0;
  let uploadedCount = 0;
  let skippedCount = 0;

  if (!updateDbOnly) {
    for (const [srcPath, dstKey] of filesToMigrate.entries()) {
      const existing = await r2ObjectExists(s3, bucket, dstKey);
      if (existing.exists && existing.contentType === 'image/webp' && existing.size <= 170 * 1024) {
        skippedCount++;
        totalOptimizedBytes += existing.size;
        continue;
      }

      const { data: blob, error: dlErr } = await sb.storage.from('food-images').download(srcPath);
      if (dlErr || !blob) {
        console.error(`Failed to download ${srcPath}:`, dlErr?.message || 'Empty response');
        continue;
      }

      const origBuf = Buffer.from(await blob.arrayBuffer());
      totalOriginalBytes += origBuf.length;
      const ext = path.posix.extname(srcPath).slice(1) || 'png';
      const webpBuf =
        srcPath.endsWith('.webp') && origBuf.length <= 160 * 1024
          ? origBuf
          : optimizeBufferToWebp(origBuf, ext);

      totalOptimizedBytes += webpBuf.length;

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: dstKey,
          Body: webpBuf,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      uploadedCount++;
      console.log(
        `Migrated ${srcPath} -> ${dstKey} (${Math.round(origBuf.length / 1024)} KB -> ${Math.round(
          webpBuf.length / 1024
        )} KB)`
      );
    }
  }

  const r2List = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'food/' }));
  const r2Keys = new Set((r2List.Contents || []).map((o) => o.Key));
  console.log(`R2 bucket "${bucket}" total food/ objects verified:`, r2Keys.size);

  let publicUrlHealthy = false;
  const sampleKey = Array.from(r2Keys)[0];
  if (publicBase && sampleKey) {
    try {
      const checkRes = await fetch(`${publicBase}/${sampleKey}`);
      const checkCt = checkRes.headers.get('content-type') || '';
      publicUrlHealthy = checkRes.ok && checkCt.includes('image/webp');
      console.log(
        `Public URL check (${publicBase}/${sampleKey}): HTTP ${checkRes.status} (${checkCt})`
      );
    } catch (err) {
      console.log(`Public URL check failed:`, err.message);
    }
  }

  if (publicUrlHealthy || forceUpdateDb) {
    let dbUpdated = 0;
    for (const item of menuItems || []) {
      const targetKey = toTargetWebpKey(item.image_key || '');
      if (!targetKey || !r2Keys.has(targetKey)) continue;
      if (item.image_key === targetKey) continue;

      const { error: upErr } = await sb
        .from('menu_items')
        .update({ image_key: targetKey })
        .eq('id', item.id);
      if (upErr) {
        console.error(`DB update failed for ${item.name}:`, upErr.message);
      } else {
        dbUpdated++;
      }
    }
    console.log(`Updated ${dbUpdated} menu_items.image_key rows to relative R2 WebP keys.`);
  } else {
    console.log(
      'Skipped Postgres menu_items.image_key switch because R2_PUBLIC_URL did not return HTTP 200 image/webp yet. Re-run with --update-db once Custom Domain is healthy.'
    );
  }

  console.log({
    uploadedCount,
    skippedCount,
    totalOriginalKB: Math.round(totalOriginalBytes / 1024),
    totalOptimizedKB: Math.round(totalOptimizedBytes / 1024),
    r2VerifiedObjects: r2Keys.size,
    publicUrlHealthy,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
