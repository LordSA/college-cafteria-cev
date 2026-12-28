import type { Env } from '../types/env';

export type WalletQrMode = 'store' | 'friend' | 'unified';

const UNIFIED_PREFIX = 'CEV-WLT-1';
const LEGACY_STORE_PREFIX = 'CEV-WST-1';
const LEGACY_FRIEND_PREFIX = 'CEV-WFR-1';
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

  const unifiedMatch = trimmed.match(/CEV-WLT-1\.[0-9a-f-]+\.[0-9a-f]+/i);
  if (unifiedMatch) {
    return unifiedMatch[0];
  }

  const legacyMatch = trimmed.match(/CEV-W(?:ST|FR)-1\.[0-9a-f-]+\.\d+\.[0-9a-f]+/i);
  if (legacyMatch) {
    return legacyMatch[0];
  }

  return trimmed;
}

export function isWalletQrToken(raw: string): boolean {
  const token = extractWalletQrToken(raw);
  return /^CEV-W(?:LT|ST|FR)-1\.[0-9a-f-]+/i.test(token);
}

export async function signWalletQrToken(params: {
  userId: string;
  mode?: WalletQrMode;
  ttlSeconds?: number;
  env?: Env;
}): Promise<{
  qrToken: string;
  mode: WalletQrMode;
  expiresAt: null;
  expiresInSeconds: null;
  permanent: true;
}> {
  const canonical = `wallet:${params.userId}`;
  const sig = await computeHmacHex(getSigningSecret(params.env), canonical);

  return {
    qrToken: `${UNIFIED_PREFIX}.${params.userId}.${sig}`,
    mode: 'unified',
    expiresAt: null,
    expiresInSeconds: null,
    permanent: true,
  };
}

export async function verifyWalletQrToken(params: {
  rawToken: string;
  expectedMode?: WalletQrMode;
  env?: Env;
}): Promise<
  | {
      ok: true;
      userId: string;
      mode: WalletQrMode;
      expiresAt: null;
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
  const secret = getSigningSecret(params.env);

  if (parts.length === 3 && parts[0] === UNIFIED_PREFIX) {
    const [, userId, providedSig] = parts as [string, string, string];
    if (!UUID_REGEX.test(userId)) {
      return {
        ok: false,
        code: 'INVALID_QR_TOKEN',
        message: 'Malformed student identifier in wallet QR',
        status: 400,
      };
    }

    const expectedSig = await computeHmacHex(secret, `wallet:${userId}`);
    if (!timingSafeEqualStr(providedSig.toLowerCase(), expectedSig.toLowerCase())) {
      return {
        ok: false,
        code: 'INVALID_QR_SIGNATURE',
        message: 'Wallet QR security signature verification failed',
        status: 400,
      };
    }

    return {
      ok: true,
      userId,
      mode: 'unified',
      expiresAt: null,
      normalizedToken: clean,
    };
  }

  if (parts.length === 4 && (parts[0] === LEGACY_STORE_PREFIX || parts[0] === LEGACY_FRIEND_PREFIX)) {
    const [prefix, userId, expiresRaw, providedSig] = parts as [string, string, string, string];
    if (!UUID_REGEX.test(userId)) {
      return {
        ok: false,
        code: 'INVALID_QR_TOKEN',
        message: 'Malformed student identifier in wallet QR',
        status: 400,
      };
    }

    const legacyMode = prefix === LEGACY_STORE_PREFIX ? 'store' : 'friend';
    const expiresAt = Number(expiresRaw);
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
      return {
        ok: false,
        code: 'INVALID_QR_TOKEN',
        message: 'Malformed timestamp in wallet QR',
        status: 400,
      };
    }

    const expectedSig = await computeHmacHex(secret, `${legacyMode}:${userId}:${expiresAt}`);
    if (!timingSafeEqualStr(providedSig.toLowerCase(), expectedSig.toLowerCase())) {
      return {
        ok: false,
        code: 'INVALID_QR_SIGNATURE',
        message: 'Wallet QR security signature verification failed',
        status: 400,
      };
    }

    return {
      ok: true,
      userId,
      mode: 'unified',
      expiresAt: null,
      normalizedToken: clean,
    };
  }

  return {
    ok: false,
    code: 'INVALID_QR_TOKEN',
    message: 'Unrecognized wallet QR format',
    status: 400,
  };
}
