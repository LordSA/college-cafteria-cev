import type { Env } from '../types/env';

export type WalletQrMode = 'store' | 'friend';

const STORE_PREFIX = 'CEV-WST-1';
const FRIEND_PREFIX = 'CEV-WFR-1';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getSigningSecret(env?: Env): string {
  return (
    env?.WALLET_QR_SECRET ||
    env?.RAZORPAY_WEBHOOK_SECRET ||
    env?.SUPABASE_SERVICE_ROLE_KEY ||
    env?.RAZORPAY_KEY_SECRET ||
    'cafeteria-cev-dev-wallet-qr-secret'
  );
}

async function computeHmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function extractWalletQrToken(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/^#/, '');
  if (!trimmed) return '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.qr_token) return String(parsed.qr_token).trim();
      if (parsed.token) return String(parsed.token).trim();
    } catch {}
  }

  if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('token=')) {
    try {
      const match = trimmed.match(/[?&]token=([^&#\s]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    } catch {}
  }

  const tokenMatch = trimmed.match(/CEV-W(?:ST|FR)-1\.[0-9a-f-]+\.\d+\.[0-9a-f]+/i);
  if (tokenMatch) {
    return tokenMatch[0];
  }

  return trimmed;
}

export async function signWalletQrToken(params: {
  userId: string;
  mode: WalletQrMode;
  ttlSeconds?: number;
  env?: Env;
}): Promise<{
  qrToken: string;
  mode: WalletQrMode;
  expiresAt: number;
  expiresInSeconds: number;
}> {
  const ttl = params.ttlSeconds ?? (params.mode === 'store' ? 900 : 3600);
  const expiresAt = Math.floor(Date.now() / 1000) + ttl;
  const prefix = params.mode === 'store' ? STORE_PREFIX : FRIEND_PREFIX;
  const canonical = `${params.mode}:${params.userId}:${expiresAt}`;
  const sig = await computeHmacHex(getSigningSecret(params.env), canonical);

  return {
    qrToken: `${prefix}.${params.userId}.${expiresAt}.${sig}`,
    mode: params.mode,
    expiresAt,
    expiresInSeconds: ttl,
  };
}

export async function verifyWalletQrToken(params: {
  rawToken: string;
  expectedMode: WalletQrMode;
  env?: Env;
}): Promise<
  | {
      ok: true;
      userId: string;
      mode: WalletQrMode;
      expiresAt: number;
      normalizedToken: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
      status: number;
    }
> {
  const clean = extractWalletQrToken(params.rawToken);
  if (!clean) {
    return {
      ok: false,
      code: 'INVALID_QR_TOKEN',
      message: 'QR token is required',
      status: 400,
    };
  }

  const parts = clean.split('.');
  if (parts.length !== 4) {
    return {
      ok: false,
      code: 'INVALID_QR_TOKEN',
      message: 'Unrecognized wallet QR format',
      status: 400,
    };
  }

  const [prefix, userId, expiresRaw, providedSig] = parts as [string, string, string, string];
  let detectedMode: WalletQrMode | null = null;
  if (prefix === STORE_PREFIX) detectedMode = 'store';
  else if (prefix === FRIEND_PREFIX) detectedMode = 'friend';

  if (!detectedMode) {
    return {
      ok: false,
      code: 'INVALID_QR_TOKEN',
      message: 'Unrecognized wallet QR prefix',
      status: 400,
    };
  }

  if (detectedMode !== params.expectedMode) {
    return {
      ok: false,
      code: 'WRONG_QR_MODE',
      message:
        params.expectedMode === 'store'
          ? 'This is a Friend QR. Ask the student to toggle their Wallet QR to Store mode.'
          : 'This is a Store Recharge QR. Ask your friend to toggle their Wallet QR to Friend mode.',
      status: 400,
    };
  }

  if (!UUID_REGEX.test(userId)) {
    return {
      ok: false,
      code: 'INVALID_QR_TOKEN',
      message: 'Malformed student identifier in wallet QR',
      status: 400,
    };
  }

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return {
      ok: false,
      code: 'INVALID_QR_TOKEN',
      message: 'Malformed expiry timestamp in wallet QR',
      status: 400,
    };
  }

  const canonical = `${detectedMode}:${userId}:${expiresAt}`;
  const expectedSig = await computeHmacHex(getSigningSecret(params.env), canonical);
  if (!timingSafeEqualStr(providedSig.toLowerCase(), expectedSig.toLowerCase())) {
    return {
      ok: false,
      code: 'INVALID_QR_SIGNATURE',
      message: 'Wallet QR security signature verification failed',
      status: 400,
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec > expiresAt) {
    return {
      ok: false,
      code: 'QR_EXPIRED',
      message: 'Wallet QR has expired. Ask the student to tap Refresh QR.',
      status: 400,
    };
  }

  return {
    ok: true,
    userId,
    mode: detectedMode,
    expiresAt,
    normalizedToken: clean,
  };
}
