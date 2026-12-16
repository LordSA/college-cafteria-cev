export type NotificationCategory =
  | 'order_updates'
  | 'canteen_status'
  | 'app_updates'
  | 'pay_later_dues'
  | 'announcements';

export type AnnouncementSeverity = 'info' | 'offer' | 'urgent';

export interface NotificationTypeToggles {
  order_updates: boolean;
  canteen_status: boolean;
  app_updates: boolean;
  pay_later_dues: boolean;
  announcements: boolean;
}

export interface AppNotificationConfig {
  enabled: boolean;
  android_push_enabled: boolean;
  poll_interval_seconds: number;
  types: NotificationTypeToggles;
  updated_at?: string;
}

export interface NotificationAnnouncement {
  id: string;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  active: boolean;
  created_at: string;
  created_by?: string;
}

export const DEFAULT_NOTIFICATION_CONFIG: AppNotificationConfig = {
  enabled: true,
  android_push_enabled: true,
  poll_interval_seconds: 20,
  types: {
    order_updates: true,
    canteen_status: true,
    app_updates: true,
    pay_later_dues: true,
    announcements: true,
  },
};

function normalizeSeverity(val: unknown): AnnouncementSeverity {
  if (val === 'offer' || val === 'urgent') return val;
  return 'info';
}

export function normalizeNotificationConfig(raw: any): AppNotificationConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_NOTIFICATION_CONFIG,
      types: { ...DEFAULT_NOTIFICATION_CONFIG.types },
    };
  }

  const rawTypes = raw.types && typeof raw.types === 'object' ? raw.types : {};
  const intervalRaw = Number(raw.poll_interval_seconds ?? 20);
  const pollInterval = Number.isFinite(intervalRaw)
    ? Math.min(300, Math.max(10, Math.round(intervalRaw)))
    : 20;

  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    android_push_enabled: raw.android_push_enabled !== undefined ? Boolean(raw.android_push_enabled) : true,
    poll_interval_seconds: pollInterval,
    types: {
      order_updates: rawTypes.order_updates !== undefined ? Boolean(rawTypes.order_updates) : true,
      canteen_status: rawTypes.canteen_status !== undefined ? Boolean(rawTypes.canteen_status) : true,
      app_updates: rawTypes.app_updates !== undefined ? Boolean(rawTypes.app_updates) : true,
      pay_later_dues: rawTypes.pay_later_dues !== undefined ? Boolean(rawTypes.pay_later_dues) : true,
      announcements: rawTypes.announcements !== undefined ? Boolean(rawTypes.announcements) : true,
    },
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export function normalizeAnnouncementsList(raw: unknown): NotificationAnnouncement[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .map((entry: any, idx: number) => ({
      id: typeof entry?.id === 'string' && entry.id.trim() ? entry.id.trim() : `ann-${idx + 1}`,
      title: typeof entry?.title === 'string' ? entry.title.trim() : '',
      message: typeof entry?.message === 'string' ? entry.message.trim() : '',
      severity: normalizeSeverity(entry?.severity),
      active: entry?.active !== undefined ? Boolean(entry.active) : true,
      created_at:
        typeof entry?.created_at === 'string' && entry.created_at.trim()
          ? entry.created_at.trim()
          : new Date().toISOString(),
      created_by: typeof entry?.created_by === 'string' ? entry.created_by : undefined,
    }))
    .filter((entry) => Boolean(entry.title && entry.message));
}

export async function getNotificationConfig(adminClient: any): Promise<AppNotificationConfig> {
  if (!adminClient) {
    return {
      ...DEFAULT_NOTIFICATION_CONFIG,
      types: { ...DEFAULT_NOTIFICATION_CONFIG.types },
    };
  }

  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value, updated_at')
      .eq('key', 'app_notification_config')
      .maybeSingle();

    if (error || !data?.value) {
      return {
        ...DEFAULT_NOTIFICATION_CONFIG,
        types: { ...DEFAULT_NOTIFICATION_CONFIG.types },
      };
    }

    const normalized = normalizeNotificationConfig(data.value);
    if (!normalized.updated_at && typeof data.updated_at === 'string') {
      normalized.updated_at = data.updated_at;
    }
    return normalized;
  } catch {
    return {
      ...DEFAULT_NOTIFICATION_CONFIG,
      types: { ...DEFAULT_NOTIFICATION_CONFIG.types },
    };
  }
}

export async function getNotificationAnnouncements(adminClient: any): Promise<NotificationAnnouncement[]> {
  if (!adminClient) return [];

  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value')
      .eq('key', 'app_notification_announcements')
      .maybeSingle();

    if (error || !data?.value) return [];
    return normalizeAnnouncementsList(data.value);
  } catch {
    return [];
  }
}
