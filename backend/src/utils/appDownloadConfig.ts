export type AppReleaseChannel = 'stable' | 'pre_release' | 'beta' | 'unstable';

export interface AppReleaseEntry {
  id: string;
  version: string;
  apk_url: string;
  channel: AppReleaseChannel;
  file_size: string;
  notes: string;
}

export interface AppDownloadConfig {
  latest_version: string;
  latest_apk_url: string;
  latest_channel: AppReleaseChannel;
  latest_size: string;
  latest_notes: string;
  notify_update: boolean;
  previous_releases: AppReleaseEntry[];
  google_play_url: string;
  app_store_url: string;
  updated_at?: string;
}

export const DEFAULT_APP_DOWNLOAD_CONFIG: AppDownloadConfig = {
  latest_version: '1.0.0',
  latest_apk_url: '',
  latest_channel: 'pre_release',
  latest_size: '',
  latest_notes: '',
  notify_update: false,
  previous_releases: [],
  google_play_url: '',
  app_store_url: '',
};

function normalizeChannel(val: unknown): AppReleaseChannel {
  if (val === 'stable' || val === 'beta' || val === 'pre_release' || val === 'unstable') {
    return val;
  }
  return 'stable';
}

function normalizeText(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

export function normalizeAppDownloadConfig(raw: any): AppDownloadConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APP_DOWNLOAD_CONFIG };
  }

  const prevList: AppReleaseEntry[] = Array.isArray(raw.previous_releases)
    ? raw.previous_releases
        .slice(0, 20)
        .map((entry: any, idx: number) => ({
          id: normalizeText(entry?.id) || `rel-${idx + 1}`,
          version: normalizeText(entry?.version, '1.0.0'),
          apk_url: normalizeText(entry?.apk_url),
          channel: normalizeChannel(entry?.channel),
          file_size: normalizeText(entry?.file_size),
          notes: normalizeText(entry?.notes),
        }))
        .filter((entry: AppReleaseEntry) => Boolean(entry.version || entry.apk_url))
    : [];

  return {
    latest_version: normalizeText(raw.latest_version, DEFAULT_APP_DOWNLOAD_CONFIG.latest_version),
    latest_apk_url: normalizeText(raw.latest_apk_url),
    latest_channel: normalizeChannel(raw.latest_channel),
    latest_size: normalizeText(raw.latest_size),
    latest_notes: normalizeText(raw.latest_notes),
    notify_update: Boolean(raw.notify_update),
    previous_releases: prevList,
    google_play_url: normalizeText(raw.google_play_url),
    app_store_url: normalizeText(raw.app_store_url),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export async function getAppDownloadConfig(adminClient: any): Promise<AppDownloadConfig> {
  if (!adminClient) {
    return { ...DEFAULT_APP_DOWNLOAD_CONFIG };
  }

  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value, updated_at')
      .eq('key', 'app_download_config')
      .maybeSingle();

    if (error || !data?.value) {
      return { ...DEFAULT_APP_DOWNLOAD_CONFIG };
    }

    const normalized = normalizeAppDownloadConfig(data.value);
    if (!normalized.updated_at && typeof data.updated_at === 'string') {
      normalized.updated_at = data.updated_at;
    }
    return normalized;
  } catch {
    return { ...DEFAULT_APP_DOWNLOAD_CONFIG };
  }
}
