'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';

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
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-3xl border border-stone-200 dark:border-[#2a2d3a] bg-[#fafaf9] dark:bg-[#161822] p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-black text-stone-900 dark:text-white tracking-tight">
              {isPlayStoreUpdate ? 'Update Available on Play Store' : 'App Update Available'}
            </h2>
            <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5">
              v{installedVersion} to v{latestVersion}
            </p>
          </div>

          {!isBusy && (
            <button
              type="button"
              onClick={() => setDismissedThisSession(true)}
              aria-label="Dismiss update prompt for now"
              className="rounded-full p-2 text-stone-400 hover:bg-stone-200/70 dark:hover:bg-white/10 hover:text-stone-800 dark:hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {config.latest_notes && (
          <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-white/5 px-4 py-3 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            {config.latest_notes}
          </div>
        )}

        {stage === 'downloading' && (
          <div className="space-y-2 rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-white/5 p-3.5">
            <div className="flex items-center justify-between text-xs font-bold text-stone-800 dark:text-stone-200">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5200]" />
                <span>Downloading update...</span>
              </span>
              <span className="font-mono text-[#FF5200]">
                {progress >= 0 ? `${progress}%` : 'Working'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#FF5200] transition-all duration-200"
                style={{ width: `${progress >= 0 ? Math.max(8, progress) : 65}%` }}
              />
            </div>
          </div>
        )}

        {stage === 'permission_required' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            Allow installs from this source in Android Settings, then tap Install APK.
          </div>
        )}

        {stage === 'installer_launched' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
            Installer opened. Finish installing to switch to the latest version.
          </div>
        )}

        {stage === 'error' && errorMessage && (
          <div className="rounded-2xl border border-red-200 bg-red-50 dark:bg-red-500/10 dark:border-red-500/30 p-3.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
            {errorMessage}
          </div>
        )}

        <div className="space-y-2 pt-1">
          {stage === 'permission_required' ? (
            <button
              type="button"
              onClick={handleInstallCachedOrSettings}
              className="w-full rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-3 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 active:scale-[0.98] transition"
            >
              Open Settings &amp; Install
            </button>
          ) : stage === 'installer_launched' ? (
            <button
              type="button"
              onClick={handleInstallCachedOrSettings}
              className="w-full rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-3 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 active:scale-[0.98] transition"
            >
              Reopen Installer
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartUpdate}
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-3 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-60 active:scale-[0.98] transition"
            >
              {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {isPlayStoreUpdate
                  ? 'Update on Google Play'
                  : isBusy
                    ? 'Downloading...'
                    : stage === 'error'
                      ? 'Retry Update'
                      : 'Update Now'}
              </span>
            </button>
          )}

          {stage === 'error' && (
            <button
              type="button"
              onClick={handleOpenExternalFallback}
              className="w-full rounded-full border border-stone-200 dark:border-white/10 bg-white dark:bg-white/5 px-5 py-2.5 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 transition"
            >
              Download in Browser
            </button>
          )}

          {!isBusy && (
            <button
              type="button"
              onClick={() => setDismissedThisSession(true)}
              className="w-full rounded-full px-5 py-2.5 text-xs font-bold text-stone-500 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-white/5 transition"
            >
              Later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
