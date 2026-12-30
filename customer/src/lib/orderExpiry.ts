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
