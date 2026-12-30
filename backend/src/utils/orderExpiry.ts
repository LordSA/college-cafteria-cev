export interface QrExpiryConfig {
  enabled: boolean;
  mode: 'daily_cutoff' | 'duration_hours';
  cutoff_time: string;
  duration_hours: number;
  timezone: string;
}

export const DEFAULT_QR_EXPIRY_CONFIG: QrExpiryConfig = {
  enabled: true,
  mode: 'daily_cutoff',
  cutoff_time: '22:00',
  duration_hours: 12,
  timezone: 'Asia/Kolkata',
};

export function normalizeQrExpiryConfig(raw: any): QrExpiryConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_QR_EXPIRY_CONFIG;
  }

  const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : true;
  const mode = raw.mode === 'duration_hours' ? 'duration_hours' : 'daily_cutoff';
  const rawTime = typeof raw.cutoff_time === 'string' && /^\d{2}:\d{2}$/.test(raw.cutoff_time.trim())
    ? raw.cutoff_time.trim()
    : '22:00';
  const durationHours = typeof raw.duration_hours === 'number' && raw.duration_hours >= 1
    ? Math.min(168, Math.round(raw.duration_hours))
    : 12;

  return {
    enabled,
    mode,
    cutoff_time: rawTime,
    duration_hours: durationHours,
    timezone: 'Asia/Kolkata',
  };
}

export async function getQrExpiryConfig(adminClient: any): Promise<QrExpiryConfig> {
  if (!adminClient || typeof adminClient.from !== 'function') {
    return DEFAULT_QR_EXPIRY_CONFIG;
  }

  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value')
      .eq('key', 'qr_expiry_config')
      .maybeSingle();

    if (error || !data || !data.value || typeof data.value !== 'object') {
      return DEFAULT_QR_EXPIRY_CONFIG;
    }

    if (!('cutoff_time' in data.value) && !('mode' in data.value) && !('enabled' in data.value)) {
      return DEFAULT_QR_EXPIRY_CONFIG;
    }

    return normalizeQrExpiryConfig(data.value);
  } catch {
    return DEFAULT_QR_EXPIRY_CONFIG;
  }
}

export function formatCutoffTimeLabel(cutoffTime: string): string {
  const [hStr, mStr] = (cutoffTime || '22:00').split(':');
  const h = parseInt(hStr || '22', 10);
  const m = parseInt(mStr || '0', 10);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period} IST`;
}

export function isOrderQrExpired(
  createdAt?: string | Date | null,
  now: Date = new Date(),
  config: QrExpiryConfig = DEFAULT_QR_EXPIRY_CONFIG
): boolean {
  if (!createdAt || !config.enabled) return false;
  const orderDate = new Date(createdAt);
  if (isNaN(orderDate.getTime())) return false;

  if (config.mode === 'duration_hours') {
    const durationMs = Math.max(1, config.duration_hours) * 60 * 60 * 1000;
    return now.getTime() > orderDate.getTime() + durationMs;
  }

  const [hourStr, minStr] = (config.cutoff_time || '22:00').split(':');
  const cutoffHour = Math.min(23, Math.max(0, parseInt(hourStr || '22', 10)));
  const cutoffMin = Math.min(59, Math.max(0, parseInt(minStr || '0', 10)));

  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const orderIstTime = new Date(orderDate.getTime() + istOffsetMs);
  const year = orderIstTime.getUTCFullYear();
  const month = orderIstTime.getUTCMonth();
  const day = orderIstTime.getUTCDate();
  const orderMinutes = orderIstTime.getUTCHours() * 60 + orderIstTime.getUTCMinutes();
  const cutoffMinutes = cutoffHour * 60 + cutoffMin;
  const expiryDay = orderMinutes >= cutoffMinutes ? day + 1 : day;

  const expiryTimeMs = Date.UTC(year, month, expiryDay, cutoffHour, cutoffMin, 0, 0) - istOffsetMs;

  return now.getTime() > expiryTimeMs;
}
