import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg && arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        out[key] = 'true';
      } else {
        out[key] = next;
        i++;
      }
    }
  }
  return out;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function collectFiles(rootDir, currentDir = rootDir) {
  const results = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(rootDir, fullPath));
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      results.push({ fullPath, relPath: rel });
    }
  }
  return results;
}

function buildZipBuffer(rootDir) {
  const files = collectFiles(rootDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.fullPath);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(file.relPath, 'utf8');
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const customerDir = path.resolve(import.meta.dirname, '..');
  const outDir = path.join(customerDir, 'out');
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(customerDir, 'src-tauri', 'tauri.conf.json'), 'utf8')
  );

  const nativeVersion = args['min-native'] || tauriConf.version || '1.4.3';
  const otaVersion = args.version || `${nativeVersion}+ota.${new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 12)}`;
  const applyMode = args['apply-mode'] === 'prompt_reload' ? 'prompt_reload' : 'next_launch';
  const notes = args.notes || 'UI and feature update';
  const skipBuild = args['skip-build'] === 'true';

  if (!skipBuild) {
    execSync('npm run build', { cwd: customerDir, stdio: 'inherit' });
  }

  if (!fs.existsSync(path.join(outDir, 'index.html'))) {
    throw new Error(`Static export missing index.html at ${outDir}`);
  }

  const zipBuffer = buildZipBuffer(outDir);
  const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
  const bundleOutPath = path.join(customerDir, `ota-bundle-${otaVersion.replace(/[^a-zA-Z0-9._-]/g, '_')}.zip`);
  fs.writeFileSync(bundleOutPath, zipBuffer);

  console.log(`Built OTA bundle: ${bundleOutPath}`);
  console.log(`Size: ${(zipBuffer.length / 1024).toFixed(1)} KB (${zipBuffer.length} bytes)`);
  console.log(`SHA-256: ${sha256}`);

  const apiUrl = (args.api || process.env.OTA_API_URL || '').replace(/\/+$/, '');
  const token = args.token || process.env.OTA_DEV_TOKEN || '';

  if (!apiUrl || !token) {
    console.log('Upload the generated .zip manually in Admin Developer -> OTA Updates, or pass --api <url> --token <jwt>.');
    return;
  }

  const form = new FormData();
  form.append('ota_version', otaVersion);
  form.append('file', new Blob([zipBuffer], { type: 'application/zip' }), path.basename(bundleOutPath));

  const uploadRes = await fetch(`${apiUrl}/api/v1/admin/system/ota-upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok || !uploadJson.success) {
    throw new Error(uploadJson?.error?.message || `OTA upload failed (${uploadRes.status})`);
  }

  const currentCfgRes = await fetch(`${apiUrl}/api/v1/admin/system/ota-config`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const currentCfgJson = await currentCfgRes.json();
  const prevCfg = currentCfgJson?.data || {};
  const previousBundles = Array.isArray(prevCfg.previous_bundles) ? [...prevCfg.previous_bundles] : [];
  if (prevCfg.bundle_url && prevCfg.sha256) {
    previousBundles.unshift({
      id: `ota-${Date.now()}`,
      ota_version: prevCfg.ota_version || '1.0.0',
      bundle_url: prevCfg.bundle_url,
      sha256: prevCfg.sha256,
      size_bytes: Number(prevCfg.size_bytes || 0),
      min_native_version: prevCfg.min_native_version || nativeVersion,
      notes: prevCfg.notes || '',
      published_at: prevCfg.updated_at || new Date().toISOString(),
    });
  }

  const publishRes = await fetch(`${apiUrl}/api/v1/admin/system/ota-config`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      enabled: true,
      ota_version: otaVersion,
      bundle_url: uploadJson.data.bundle_url,
      sha256: uploadJson.data.sha256,
      size_bytes: uploadJson.data.size_bytes,
      min_native_version: nativeVersion,
      apply_mode: applyMode,
      notes,
      previous_bundles: previousBundles.slice(0, 15),
    }),
  });
  const publishJson = await publishRes.json();
  if (!publishRes.ok || !publishJson.success) {
    throw new Error(publishJson?.error?.message || `OTA config publish failed (${publishRes.status})`);
  }

  console.log(`Published OTA v${otaVersion} successfully (min_native_version=${nativeVersion}, apply_mode=${applyMode}).`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
