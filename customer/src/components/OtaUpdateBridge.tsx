'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AndroidOtaBridge {
  confirmBoot?: () => void;
  getOtaStatus?: () => string;
  applyStagedUpdateNow?: () => boolean;
  syncOta?: (apiBaseUrl: string) => void;
  forceSyncOta?: (apiBaseUrl: string) => void;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
const AUTH_PATHS = ['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email'];

export function OtaUpdateBridge() {
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const [stagedVersion, setStagedVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const isAuthRoute = AUTH_PATHS.some(
    (p) => normalizedPath === p || normalizedPath.startsWith(`${p}/`)
  );
  const canShowRefreshPrompt = !authLoading && Boolean(user) && !isAuthRoute;

  useEffect(() => {
    const bridge =
      typeof window !== 'undefined'
        ? (((window as any).AndroidOtaUpdater as AndroidOtaBridge | undefined) ?? undefined)
        : undefined;
    if (!bridge) return;

    try {
      bridge.confirmBoot?.();
    } catch {}
  }, []);

  useEffect(() => {
    const bridge =
      typeof window !== 'undefined'
        ? (((window as any).AndroidOtaUpdater as AndroidOtaBridge | undefined) ?? undefined)
        : undefined;
    if (!bridge) return;

    if (!canShowRefreshPrompt) {
      setStagedVersion(null);
      return;
    }

    let active = true;
    (window as any).__onOtaUpdateState = (payload: any) => {
      if (!active || !payload || typeof payload !== 'object') return;
      try {
        window.dispatchEvent(new CustomEvent('cafteria:ota-status', { detail: payload }));
      } catch {}
      if (payload.status === 'staged' && payload.applyMode === 'prompt_reload') {
        const ver = String(payload.otaVersion || '').trim();
        if (ver) {
          setStagedVersion(ver);
          setDismissed(false);
        }
      }
    };

    const runSync = () => {
      if (!API_BASE_URL) return;
      try {
        bridge.syncOta?.(API_BASE_URL);
      } catch {}
    };

    runSync();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      if ((window as any).__onOtaUpdateState) {
        delete (window as any).__onOtaUpdateState;
      }
    };
  }, [canShowRefreshPrompt]);

  if (!canShowRefreshPrompt || !stagedVersion || dismissed) {
    return null;
  }

  const handleApplyNow = () => {
    const bridge = (window as any).AndroidOtaUpdater as AndroidOtaBridge | undefined;
    if (bridge?.applyStagedUpdateNow) {
      const started = bridge.applyStagedUpdateNow();
      if (started) return;
    }
    window.location.reload();
  };

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[115] w-[calc(100%-2rem)] max-w-sm">
      <div className="flex items-center justify-between gap-2.5 rounded-full border border-stone-200 dark:border-white/15 bg-white/95 dark:bg-[#161822]/95 backdrop-blur-md px-3.5 py-2 shadow-xl">
        <button
          type="button"
          onClick={handleApplyNow}
          className="inline-flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-white flex-1 text-left"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ff5e3a] text-white">
            <RefreshCw className="h-3 w-3" />
          </span>
          <span className="truncate">Update v{stagedVersion} ready &middot; Tap to refresh</span>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss refresh notice"
          className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
