export type OtaApplyMode = 'next_launch' | 'prompt_reload';

export interface OtaBundleEntry {
  id: string;
  ota_version: string;
  bundle_url: string;
  sha256: string;
  size_bytes: number;
  min_native_version: string;
  notes: string;
  published_at: string;
}

export interface OtaUpdateConfig {
  enabled: boolean;
  ota_version: string;
  bundle_url: string;
  sha256: string;
  size_bytes: number;
  min_native_version: string;
  apply_mode: OtaApplyMode;
  notes: string;
  previous_bundles: OtaBundleEntry[];
  updated_at?: string;
}

export const DEFAULT_OTA_UPDATE_CONFIG: OtaUpdateConfig = {
  enabled: false,
  ota_version: '1.0.0',
  bundle_url: '',
  sha256: '',
  size_bytes: 0,
  min_native_version: '1.0.0',
  apply_mode: 'next_launch',
  notes: '',
  previous_bundles: [],
};

function normalizeText(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function normalizeApplyMode(val: unknown): OtaApplyMode {
  return val === 'prompt_reload' ? 'prompt_reload' : 'next_launch';
}

export function parseSemverCore(rawVersion: string): [number, number, number] {
  const cleaned = String(rawVersion || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    ?.split('+')[0] ?? '';
  const parts = cleaned.split('.').map((seg) => {
    const digits = seg.replace(/[^\d]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compareSemverCore(a: string, b: string): number {
  const [a0, a1, a2] = parseSemverCore(a);
  const [b0, b1, b2] = parseSemverCore(b);
  if (a0 !== b0) return a0 < b0 ? -1 : 1;
  if (a1 !== b1) return a1 < b1 ? -1 : 1;
  if (a2 !== b2) return a2 < b2 ? -1 : 1;
  return 0;
}

export function normalizeOtaUpdateConfig(raw: any): OtaUpdateConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_OTA_UPDATE_CONFIG };
  }

  const prevList: OtaBundleEntry[] = Array.isArray(raw.previous_bundles)
    ? raw.previous_bundles
        .slice(0, 15)
        .map((entry: any, idx: number) => ({
          id: normalizeText(entry?.id) || `ota-${idx + 1}`,
          ota_version: normalizeText(entry?.ota_version, '1.0.0'),
          bundle_url: normalizeText(entry?.bundle_url),
          sha256: normalizeText(entry?.sha256).toLowerCase(),
          size_bytes: Math.max(0, Number(entry?.size_bytes || 0)),
          min_native_version: normalizeText(entry?.min_native_version, '1.0.0'),
          notes: normalizeText(entry?.notes),
          published_at: normalizeText(entry?.published_at),
        }))
        .filter((entry: OtaBundleEntry) => Boolean(entry.bundle_url && entry.sha256))
    : [];

  return {
    enabled: Boolean(raw.enabled),
    ota_version: normalizeText(raw.ota_version, DEFAULT_OTA_UPDATE_CONFIG.ota_version),
    bundle_url: normalizeText(raw.bundle_url),
    sha256: normalizeText(raw.sha256).toLowerCase(),
    size_bytes: Math.max(0, Number(raw.size_bytes || 0)),
    min_native_version: normalizeText(
      raw.min_native_version,
      DEFAULT_OTA_UPDATE_CONFIG.min_native_version
    ),
    apply_mode: normalizeApplyMode(raw.apply_mode),
    notes: normalizeText(raw.notes),
    previous_bundles: prevList,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export async function getOtaUpdateConfig(adminClient: any): Promise<OtaUpdateConfig> {
  if (!adminClient || typeof adminClient.from !== 'function') {
    return { ...DEFAULT_OTA_UPDATE_CONFIG };
  }

  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value, updated_at')
      .eq('key', 'ota_update_config')
      .maybeSingle();

    if (error || !data?.value) {
      return { ...DEFAULT_OTA_UPDATE_CONFIG };
    }

    const normalized = normalizeOtaUpdateConfig(data.value);
    if (!normalized.updated_at && typeof data.updated_at === 'string') {
      normalized.updated_at = data.updated_at;
    }
    return normalized;
  } catch {
    return { ...DEFAULT_OTA_UPDATE_CONFIG };
  }
}
