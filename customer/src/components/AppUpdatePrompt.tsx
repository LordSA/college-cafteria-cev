'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  X,
  RefreshCw,
} from 'lucide-react';

interface AndroidUpdaterBridge {
  getAppVersionInfo: () => string;
  openInstallPermissionSettings: () => void;
  installCachedApk: () => boolean;
  downloadAndInstallApk: (apkUrl: string, versionTag: string) => void;
  openPlayStore?: (playUrl: string) => boolean;
}

interface DownloadConfigPayload {
  latest_version?: string;
  latest_apk_url?: string;
  google_play_url?: string;
  latest_channel?: string;
  latest_size?: string;
  latest_notes?: string;
  notify_update?: boolean;
}

interface NativeVersionInfo {
  versionName: string;
  versionCode: number;
  canInstallPackages: boolean;
}

type UpdateStage = 'idle' | 'downloading' | 'permission_required' | 'installer_launched' | 'error';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

function parseSemverParts(rawVersion: string): [number, number, number] {
  const cleaned = rawVersion.trim().replace(/^v/i, '').split('-')[0]?.split('+')[0] ?? '';
  const parts = cleaned
    .split('.')
    .map((segment) => {
      const digits = segment.replace(/[^\d]/g, '');
      return digits ? parseInt(digits, 10) : 0;
    });

  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function compareSemver(current: string, target: string): number {
  const [a0, a1, a2] = parseSemverParts(current);
  const [b0, b1, b2] = parseSemverParts(target);

  if (a0 !== b0) return a0 < b0 ? -1 : 1;
  if (a1 !== b1) return a1 < b1 ? -1 : 1;
  if (a2 !== b2) return a2 < b2 ? -1 : 1;
  return 0;
}

function getChannelLabel(channel?: string): string {
  switch (channel) {
    case 'stable':
      return 'Stable';
    case 'beta':
      return 'Beta';
    case 'unstable':
      return 'Unstable';
    default:
      return 'Release';
  }
}

export function AppUpdatePrompt() {
  const [visible, setVisible] = useState(false);
  const [dismissedThisSession, setDismissedThisSession] = useState(false);
  const [installedVersion, setInstalledVersion] = useState('1.0.0');
  const [config, setConfig] = useState<DownloadConfigPayload | null>(null);
  const [stage, setStage] = useState<UpdateStage>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stageRef = useRef<UpdateStage>('idle');
  stageRef.current = stage;

  const getUpdaterBridge = (): AndroidUpdaterBridge | null => {
    if (typeof window === 'undefined') return null;
    return ((window as any).AndroidAppUpdater as AndroidUpdaterBridge) || null;
  };

  useEffect(() => {
    const updater = getUpdaterBridge();
    if (!updater) return;

    let active = true;

    const readNativeVersion = (): NativeVersionInfo => {
      try {
        const parsed = JSON.parse(updater.getAppVersionInfo());
        return {
          versionName: String(parsed?.versionName || '1.0.0'),
          versionCode: Number(parsed?.versionCode || 1),
          canInstallPackages: Boolean(parsed?.canInstallPackages),
        };
      } catch {
        return {
          versionName: '1.0.0',
          versionCode: 1,
          canInstallPackages: false,
        };
      }
    };

    const checkForUpdates = async () => {
      if (!API_BASE_URL) return;
      const versionInfo = readNativeVersion();
      if (!active) return;
      setInstalledVersion(versionInfo.versionName);

      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/store-status/download-config?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        const data: DownloadConfigPayload | undefined = json?.success ? json.data : undefined;
        if (!active || !data) return;

        const latestVer = String(data.latest_version || '').trim();
        const apkUrl = String(data.latest_apk_url || '').trim();
        const playStoreUrl = String(data.google_play_url || '').trim();
        const shouldNotify =
          Boolean(latestVer) &&
          (Boolean(playStoreUrl) || (Boolean(data.notify_update) && Boolean(apkUrl)));

        if (shouldNotify && compareSemver(versionInfo.versionName, latestVer) < 0) {
          setConfig(data);
          setVisible(true);
        } else {
          setVisible(false);
        }
      } catch {
      }
    };

    (window as any).__onApkUpdateState = (payload: any) => {
      if (!active || !payload || typeof payload !== 'object') return;
      const nextStatus = String(payload.status || '');
      if (nextStatus === 'downloading') {
        setStage('downloading');
        setProgress(typeof payload.progress === 'number' ? payload.progress : 0);
        setErrorMessage(null);
      } else if (nextStatus === 'permission_required') {
        setStage('permission_required');
        setErrorMessage(null);
      } else if (nextStatus === 'installer_launched') {
        setStage('installer_launched');
        setErrorMessage(null);
      } else if (nextStatus === 'error') {
        setStage('error');
        setErrorMessage(String(payload.message || 'Failed to download or install update.'));
      }
    };

    (window as any).__onAndroidAppResume = () => {
      if (!active) return;
      if (stageRef.current === 'permission_required') {
        const info = readNativeVersion();
        if (info.canInstallPackages) {
          const launched = updater.installCachedApk();
          if (launched) {
            setStage('installer_launched');
          }
        }
      }
    };

    checkForUpdates();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && stageRef.current === 'idle') {
        checkForUpdates();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if ((window as any).__onApkUpdateState) {
        delete (window as any).__onApkUpdateState;
      }
      if ((window as any).__onAndroidAppResume) {
        delete (window as any).__onAndroidAppResume;
      }
    };
  }, []);

  if (!visible || dismissedThisSession || !config) {
    return null;
  }

  const latestVersion = (config.latest_version || '1.0.0').trim();
  const apkUrl = (config.latest_apk_url || '').trim();
  const playStoreUrl = (config.google_play_url || '').trim();
  const isPlayStoreUpdate = Boolean(playStoreUrl);
  const updater = getUpdaterBridge();

  const handleOpenPlayStore = async () => {
    if (!playStoreUrl) return;
    try {
      if (updater?.openPlayStore && updater.openPlayStore(playStoreUrl)) {
        return;
      }
    } catch {}
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(playStoreUrl);
    } catch {
      window.open(playStoreUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleStartUpdate = () => {
    if (isPlayStoreUpdate) {
      void handleOpenPlayStore();
      return;
    }
    if (!updater || !apkUrl) return;
    setErrorMessage(null);
    setProgress(0);
    setStage('downloading');
    updater.downloadAndInstallApk(apkUrl, latestVersion);
  };

  const handleInstallCachedOrSettings = () => {
    if (!updater) return;
    const launched = updater.installCachedApk();
    if (!launched) {
      updater.openInstallPermissionSettings();
    }
  };

  const handleOpenExternalFallback = async () => {
    if (!apkUrl) return;
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(apkUrl);
    } catch {
      window.open(apkUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const isBusy = stage === 'downloading';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-3xl border border-stone-200 dark:border-[#2a2d3a] bg-white dark:bg-[#161822] p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ff5e3a] to-[#ffa040] text-white shadow-md shadow-[#ff5e3a]/25">
              <Download className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#ff5e3a]">
                {isPlayStoreUpdate ? 'Play Store Update' : `${getChannelLabel(config.latest_channel)} Update`}
              </span>
              <h2 className="mt-1 text-base font-black text-stone-900 dark:text-white leading-tight">
                {isPlayStoreUpdate ? 'Update on Play Store' : 'Update Available'}
              </h2>
            </div>
          </div>

          {!isBusy && (
            <button
              type="button"
              onClick={() => setDismissedThisSession(true)}
              aria-label="Dismiss update prompt for now"
              className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 hover:text-stone-700 dark:hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/5 p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500 dark:text-stone-400 font-medium">Installed Version</span>
            <span className="font-mono font-bold text-stone-700 dark:text-stone-300">
              v{installedVersion}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-500 dark:text-stone-400 font-medium">Latest Version</span>
            <span className="font-mono font-black text-[#ff5e3a]">
              v{latestVersion}
              {!isPlayStoreUpdate && config.latest_size ? ` · ${config.latest_size}` : ''}
            </span>
          </div>
          {config.latest_notes && (
            <p className="pt-2 border-t border-stone-200/70 dark:border-white/10 text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
              {config.latest_notes}
            </p>
          )}
        </div>

        {stage === 'downloading' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-stone-700 dark:text-stone-200">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff5e3a]" />
                <span>Downloading APK...</span>
              </span>
              <span className="font-mono">
                {progress >= 0 ? `${progress}%` : 'Working'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#ff5e3a] to-[#ffa040] transition-all duration-200"
                style={{ width: `${progress >= 0 ? Math.max(8, progress) : 65}%` }}
              />
            </div>
          </div>
        )}

        {stage === 'permission_required' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-3.5 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Install Permission Required</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Enable &quot;Allow from this source&quot; in Android Settings for Cafeteria CEV, then tap Install Downloaded APK.
            </p>
          </div>
        )}

        {stage === 'installer_launched' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
            Android installer opened. Complete the installation and reopen the app to finish updating.
          </div>
        )}

        {stage === 'error' && errorMessage && (
          <div className="rounded-2xl border border-red-200 bg-red-50 dark:bg-red-500/10 dark:border-red-500/30 p-3.5 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-2 pt-1">
          {stage === 'permission_required' ? (
            <button
              type="button"
              onClick={handleInstallCachedOrSettings}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7043] px-4 py-3 text-xs font-black text-white shadow-lg shadow-[#ff5e3a]/25 active:scale-95 transition"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Open Settings / Install APK</span>
            </button>
          ) : stage === 'installer_launched' ? (
            <button
              type="button"
              onClick={handleInstallCachedOrSettings}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7043] px-4 py-3 text-xs font-black text-white shadow-lg shadow-[#ff5e3a]/25 active:scale-95 transition"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reopen Package Installer</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartUpdate}
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5e3a] to-[#ff7043] px-4 py-3 text-xs font-black text-white shadow-lg shadow-[#ff5e3a]/25 disabled:opacity-60 active:scale-95 transition"
            >
              {isPlayStoreUpdate ? (
                <>
                  <ExternalLink className="h-4 w-4" />
                  <span>Update on Google Play</span>
                </>
              ) : isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Downloading Update...</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>{stage === 'error' ? 'Retry Download & Install' : 'Update Now'}</span>
                </>
              )}
            </button>
          )}

          {stage === 'error' && (
            <button
              type="button"
              onClick={handleOpenExternalFallback}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/5 px-4 py-2.5 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Download in Browser</span>
            </button>
          )}

          {!isBusy && (
            <button
              type="button"
              onClick={() => setDismissedThisSession(true)}
              className="w-full rounded-2xl px-4 py-2.5 text-xs font-bold text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/5 transition"
            >
              Later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
