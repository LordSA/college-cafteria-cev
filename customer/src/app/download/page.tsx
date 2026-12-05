'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { QRCodeSvg } from '../../components/QRCodeSvg';
import { useTheme } from '../../context/ThemeContext';
import { SITE_URL } from '../../lib/siteConfig';
import {
  ArrowLeft,
  Download,
  Smartphone,
  Share,
  PlusSquare,
  ChevronDown,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  X,
  QrCode,
  ShieldCheck,
  Loader2,
} from 'lucide-react';

type ReleaseChannel = 'stable' | 'pre_release' | 'beta' | 'unstable';

interface ReleaseEntry {
  id: string;
  version: string;
  apk_url: string;
  channel: ReleaseChannel;
  file_size: string;
  notes: string;
}

interface DownloadConfigData {
  latest_version: string;
  latest_apk_url: string;
  latest_channel: ReleaseChannel;
  latest_size: string;
  latest_notes: string;
  previous_releases: ReleaseEntry[];
  google_play_url: string;
  app_store_url: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

const DEFAULT_CONFIG: DownloadConfigData = {
  latest_version: '1.0.0',
  latest_apk_url: '',
  latest_channel: 'pre_release',
  latest_size: '',
  latest_notes: '',
  previous_releases: [],
  google_play_url: '',
  app_store_url: '',
};

function getChannelBadge(channel: ReleaseChannel) {
  if (channel === 'stable') {
    return {
      label: 'Stable',
      classes:
        'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (channel === 'beta') {
    return {
      label: 'Beta',
      classes:
        'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300',
    };
  }
  if (channel === 'unstable') {
    return {
      label: 'Unstable',
      classes:
        'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300',
    };
  }
  return {
    label: 'Pre-Release',
    classes:
      'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-500/30 text-[#ff5e3a] dark:text-orange-300',
  };
}

export default function DownloadPage() {
  const { activeTheme } = useTheme();
  const [config, setConfig] = useState<DownloadConfigData>(DEFAULT_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [deviceType, setDeviceType] = useState<'android' | 'ios' | 'desktop'>('desktop');
  const [iosNonSafariBrowser, setIosNonSafariBrowser] = useState(false);
  const [showIosModal, setShowIosModal] = useState(false);
  const [showOldBuilds, setShowOldBuilds] = useState(false);
  const [showTooOldBuilds, setShowTooOldBuilds] = useState(false);
  const [loadingTooOldBuilds, setLoadingTooOldBuilds] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareUrl, setShareUrl] = useState(`${SITE_URL}/download/`);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setShareUrl(window.location.href);
      const ua = navigator.userAgent || '';
      const isAndroid = /Android/i.test(ua);
      const isIosDevice =
        /iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

      if (isAndroid) {
        setDeviceType('android');
      } else if (isIosDevice) {
        setDeviceType('ios');
        const isInAppOrNonSafari =
          /Instagram|FBAN|FBAV|WhatsApp|Line|CriOS|FxiOS|EdgiOS|OPiOS|GSA/i.test(ua) ||
          !/Safari/i.test(ua);
        setIosNonSafariBrowser(isInAppOrNonSafari);
      } else {
        setDeviceType('desktop');
      }
    }

    async function loadConfig() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/store-status/download-config?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setConfig({
              ...DEFAULT_CONFIG,
              ...json.data,
              previous_releases: Array.isArray(json.data.previous_releases)
                ? json.data.previous_releases
                : [],
            });
          }
        }
      } catch {
      } finally {
        setLoadingConfig(false);
      }
    }

    loadConfig();
  }, []);

  const publishedPreviousReleases = useMemo(
    () => config.previous_releases.filter((r) => Boolean(r.apk_url?.trim())),
    [config.previous_releases]
  );

  const latestChannelMeta = getChannelBadge(config.latest_channel);

  const handleCopyDownloadUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast('Download link copied — paste it into Safari.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('Copy the URL from your address bar and open it in Safari.');
    }
  };

  const handleLoadTooOldBuilds = () => {
    if (loadingTooOldBuilds) return;
    setLoadingTooOldBuilds(true);
    setTimeout(() => {
      setShowTooOldBuilds(true);
      setLoadingTooOldBuilds(false);
    }, 320);
  };

  const androidCard = (
    <section
      className={`rounded-3xl bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs transition flex flex-col justify-between space-y-5 border ${deviceType === 'android'
        ? 'border-[#ff5e3a] ring-2 ring-[#ff5e3a]/25'
        : 'border-stone-200/80 dark:border-white/10'
        }`}
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17.523 15.341a1.028 1.028 0 0 1-1.028-1.028c0-.568.46-1.028 1.028-1.028s1.028.46 1.028 1.028a1.028 1.028 0 0 1-1.028 1.028m-11.046 0a1.028 1.028 0 0 1-1.028-1.028c0-.568.46-1.028 1.028-1.028s1.028.46 1.028 1.028a1.028 1.028 0 0 1-1.028 1.028m11.414-6.185 1.841-3.189a.384.384 0 0 0-.14-.524.384.384 0 0 0-.524.14l-1.864 3.229A11.41 11.41 0 0 0 12 7.456a11.41 11.41 0 0 0-5.204 1.356L4.932 5.583a.384.384 0 0 0-.524-.14.384.384 0 0 0-.14.524l1.841 3.189C2.993 10.922 1 14.12 1 17.807h22c0-3.687-1.993-6.885-5.109-8.651" />
              </svg>
            </div>
            <div>
              <h2 className="text-base font-black text-stone-900 dark:text-white">Android APK</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">Direct one-tap package download</p>
            </div>
          </div>

          {deviceType === 'android' && (
            <span className="rounded-full bg-[#ff5e3a]/10 border border-[#ff5e3a]/30 px-2.5 py-1 text-[10px] font-bold text-[#ff5e3a] whitespace-nowrap">
              Recommended
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-stone-50 dark:bg-white/[0.03] border border-stone-200/70 dark:border-white/10 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-black text-stone-900 dark:text-white">
                v{config.latest_version || '1.0.0'}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${latestChannelMeta.classes}`}>
                {latestChannelMeta.label}
              </span>
            </div>
            {config.latest_size && (
              <span className="font-mono text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                {config.latest_size}
              </span>
            )}
          </div>
          {config.latest_notes && (
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {config.latest_notes}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {loadingConfig ? (
          <div className="h-12 w-full animate-pulse rounded-2xl bg-stone-200 dark:bg-white/10" />
        ) : config.latest_apk_url ? (
          <a
            href={config.latest_apk_url}
            download
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] py-3.5 px-5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-[0.98] transition"
          >
            <Download className="h-4 w-4" />
            <span>Download (v{config.latest_version})</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-100 dark:bg-white/5 py-3.5 px-5 text-xs font-bold text-stone-400 dark:text-stone-500 cursor-not-allowed"
          >
            <Download className="h-4 w-4" />
            <span>APK Download Currently Unavailable</span>
          </button>
        )}

        <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed flex items-start gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#ff5e3a] flex-shrink-0 mt-0.5" />
          <span>If Android asks about unknown apps, tap Allow from this source → Install anyway.</span>
        </p>

        {publishedPreviousReleases.length > 0 && (
          <div className="pt-2 border-t border-stone-100 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setShowOldBuilds((prev) => {
                  if (prev) setShowTooOldBuilds(false);
                  return !prev;
                });
              }}
              className="w-full flex items-center justify-between text-xs font-bold text-stone-600 dark:text-stone-300 hover:text-[#ff5e3a] transition py-1"
            >
              <span>Older APK Versions ({publishedPreviousReleases.length})</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${showOldBuilds ? 'rotate-180' : ''}`}
              />
            </button>

            {showOldBuilds && (
              <div className="mt-2.5 space-y-2">
                {(showTooOldBuilds
                  ? publishedPreviousReleases
                  : publishedPreviousReleases.slice(0, 3)
                ).map((rel, idx) => {
                  const badge = getChannelBadge(rel.channel);
                  return (
                    <div key={rel.id} className="space-y-2">
                      {idx === 3 && (
                        <div className="flex items-center gap-2 pt-1">
                          <span className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                            Too old versions
                          </span>
                          <span className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
                        </div>
                      )}
                      <div className="rounded-xl border border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-stone-900 dark:text-white">
                              v{rel.version || 'Previous'}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${badge.classes}`}>
                              {badge.label}
                            </span>
                            {rel.file_size && (
                              <span className="font-mono text-[10px] text-stone-400">{rel.file_size}</span>
                            )}
                          </div>
                          {rel.notes && (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                              {rel.notes}
                            </p>
                          )}
                        </div>

                        <a
                          href={rel.apk_url}
                          download
                          className="inline-flex items-center gap-1 rounded-xl border border-stone-200 dark:border-white/15 bg-white dark:bg-[#161822] px-3 py-1.5 text-[11px] font-bold text-stone-700 dark:text-stone-200 hover:border-[#ff5e3a] hover:text-[#ff5e3a] transition flex-shrink-0"
                        >
                          <Download className="h-3 w-3" />
                          <span>Get APK</span>
                        </a>
                      </div>
                    </div>
                  );
                })}

                {publishedPreviousReleases.length > 3 && !showTooOldBuilds && (
                  <button
                    type="button"
                    onClick={handleLoadTooOldBuilds}
                    disabled={loadingTooOldBuilds}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-stone-200 dark:border-white/15 bg-stone-50/80 dark:bg-white/[0.02] hover:border-[#ff5e3a]/50 hover:text-[#ff5e3a] py-2.5 px-3 text-[11px] font-bold text-stone-500 dark:text-stone-400 transition disabled:opacity-70"
                  >
                    <Loader2
                      className={`h-3.5 w-3.5 text-[#ff5e3a] ${loadingTooOldBuilds ? 'animate-spin' : ''
                        }`}
                    />
                    <span>
                      {loadingTooOldBuilds
                        ? 'Loading older versions...'
                        : `Load too old versions (${publishedPreviousReleases.length - 3} more)`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );

  const iosCard = (
    <section
      className={`rounded-3xl bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs transition flex flex-col justify-between space-y-5 border ${deviceType === 'ios'
        ? 'border-[#ff5e3a] ring-2 ring-[#ff5e3a]/25'
        : 'border-stone-200/80 dark:border-white/10'
        }`}
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 dark:bg-white/10 border border-stone-200/80 dark:border-white/10 text-stone-900 dark:text-white">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43m4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
              </svg>
            </div>
            <div>
              <h2 className="text-base font-black text-stone-900 dark:text-white">iPhone &amp; iPad (iOS)</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">Install via Safari Home Screen app</p>
            </div>
          </div>

          {deviceType === 'ios' && (
            <span className="rounded-full bg-[#ff5e3a]/10 border border-[#ff5e3a]/30 px-2.5 py-1 text-[10px] font-bold text-[#ff5e3a] whitespace-nowrap">
              Recommended
            </span>
          )}
        </div>

        <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
          Apple blocks direct website `.ipa` installs, so Cafeteria CEV installs directly through Safari as a fast full-screen web app with zero App Store wait.
        </p>

        {iosNonSafariBrowser && (
          <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-3.5 space-y-2">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
              Open this page in Safari first
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
              In-app browsers (WhatsApp, Instagram, or Chrome on iOS) cannot install Home Screen apps. Copy this link and open it in Safari.
            </p>
            <button
              type="button"
              onClick={handleCopyDownloadUrl}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-white/10 border border-amber-300/80 dark:border-amber-500/30 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 transition active:scale-95"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedLink ? 'Copied!' : 'Copy Page Link'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowIosModal(true)}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl py-3.5 px-5 text-xs font-black uppercase tracking-wider transition active:scale-[0.98] ${deviceType === 'ios'
            ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-lg shadow-orange-500/25 hover:opacity-95'
            : 'border border-stone-200 dark:border-white/15 bg-stone-900 dark:bg-white text-white dark:text-stone-900 hover:opacity-90'
            }`}
        >
          <PlusSquare className="h-4 w-4" />
          <span>Install for iOS (2-Step Guide)</span>
        </button>

        <p className="text-[11px] text-stone-500 dark:text-stone-400">
          Works seamlessly on iOS 16+ in Safari without touching device security settings.
        </p>
      </div>
    </section>
  );

  const storesCard = (
    <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/80 dark:border-orange-500/20 text-[#ff5e3a]">
            <Smartphone className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-black text-stone-900 dark:text-white">Official App Stores</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">Store distribution links</p>
          </div>
        </div>

        <div className="space-y-3">
          {config.google_play_url ? (
            <a
              href={config.google_play_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-2xl border border-stone-200 dark:border-white/15 bg-stone-900 dark:bg-black px-4 py-3 text-white hover:opacity-95 active:scale-[0.99] transition"
            >
              <div className="flex items-center gap-3">
                <svg className="h-6 w-6 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M3.61 1.814L13.793 12 3.61 22.186a1.76 1.76 0 0 1-.443-1.187V3.001c0-.463.175-.878.443-1.187z" />
                  <path fill="#34A853" d="M17.445 8.348L13.793 12 3.61 1.814c.385-.343.927-.443 1.448-.142l12.387 6.676z" />
                  <path fill="#FBBC05" d="M21.036 10.283c.965.52.965 2.914 0 3.434l-3.591 1.935L13.793 12l3.652-3.652 3.591 1.935z" />
                  <path fill="#EA4335" d="M13.793 12l3.652 3.652-12.387 6.676c-.521.301-1.063.201-1.448-.142L13.793 12z" />
                </svg>
                <div className="text-left">
                  <div className="text-[9px] uppercase tracking-wider text-stone-300 font-semibold">GET IT ON</div>
                  <div className="text-sm font-black leading-tight">Google Play</div>
                </div>
              </div>
              <ExternalLink className="h-4 w-4 text-stone-300" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() =>
                showToast('Play Store release is currently in review — use Direct Android Download in the meantime.')
              }
              className="w-full flex items-center justify-between rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-100/90 dark:bg-white/[0.04] px-4 py-3 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/[0.07] transition text-left"
            >
              <div className="flex items-center gap-3 opacity-60 grayscale">
                <svg className="h-6 w-6 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M3.61 1.814L13.793 12 3.61 22.186a1.76 1.76 0 0 1-.443-1.187V3.001c0-.463.175-.878.443-1.187z" />
                  <path fill="currentColor" d="M17.445 8.348L13.793 12 3.61 1.814c.385-.343.927-.443 1.448-.142l12.387 6.676z" />
                  <path fill="currentColor" d="M21.036 10.283c.965.52.965 2.914 0 3.434l-3.591 1.935L13.793 12l3.652-3.652 3.591 1.935z" />
                  <path fill="currentColor" d="M13.793 12l3.652 3.652-12.387 6.676c-.521.301-1.063.201-1.448-.142L13.793 12z" />
                </svg>
                <div>
                  <div className="text-[9px] uppercase tracking-wider font-semibold">GET IT ON</div>
                  <div className="text-sm font-black leading-tight">Google Play</div>
                </div>
              </div>
              <span className="rounded-full bg-stone-200/80 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-stone-600 dark:text-stone-300">
                Coming Soon
              </span>
            </button>
          )}

          {config.app_store_url ? (
            <a
              href={config.app_store_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-2xl border border-stone-200 dark:border-white/15 bg-stone-900 dark:bg-black px-4 py-3 text-white hover:opacity-95 active:scale-[0.99] transition"
            >
              <div className="flex items-center gap-3">
                <svg className="h-6 w-6 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43m4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                <div className="text-left">
                  <div className="text-[9px] uppercase tracking-wider text-stone-300 font-semibold">Download on the</div>
                  <div className="text-sm font-black leading-tight">App Store</div>
                </div>
              </div>
              <ExternalLink className="h-4 w-4 text-stone-300" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() =>
                showToast('App Store version is currently unavailable — use Install for iOS via Safari instead.')
              }
              className="w-full flex items-center justify-between rounded-2xl border border-stone-200 dark:border-white/10 bg-stone-100/90 dark:bg-white/[0.04] px-4 py-3 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/[0.07] transition text-left"
            >
              <div className="flex items-center gap-3 opacity-60 grayscale">
                <svg className="h-6 w-6 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43m4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                <div>
                  <div className="text-[9px] uppercase tracking-wider font-semibold">Download on the</div>
                  <div className="text-sm font-black leading-tight">App Store</div>
                </div>
              </div>
              <span className="rounded-full bg-stone-200/80 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-stone-600 dark:text-stone-300">
                Unavailable
              </span>
            </button>
          )}
        </div>
      </div>

      <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
        Direct APK and iOS Safari web installation always receive the latest campus menu and payment updates immediately.
      </p>
    </section>
  );

  const orderedCards =
    deviceType === 'ios'
      ? [iosCard, androidCard, storesCard]
      : [androidCard, iosCard, storesCard];

  return (
    <>
      <Header />
      <main className="flex-1 pb-28 md:pb-16 bg-[#fafaf9] dark:bg-[#0d0e12] transition-colors duration-200">
        <section className="bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] rounded-b-[2rem] md:rounded-none py-10 sm:py-12 text-white shadow-sm">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-100 hover:text-white transition"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Cafeteria</span>
            </Link>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {/* <div className="flex h-16 w-16 items-center justify-center">
                  <img
                    src={activeTheme === 'dark' ? '/icons/cafe ico 2.png' : '/icons/cafe ico 1.png'}
                    alt="Cafeteria CEV"
                    className="h-full w-full object-contain rounded-full"
                  />
                </div> */}
                <div>
                  <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                    Get Cafeteria CEV App
                  </h1>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-4 sm:px-6 -mt-4 sm:mt-8 space-y-6">
          <div className="grid gap-5 lg:grid-cols-3">
            {orderedCards.map((card, idx) => (
              <div key={idx} className="flex flex-col [&>section]:flex-1">
                {card}
              </div>
            ))}
          </div>

          {deviceType === 'desktop' && (
            <section className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-6 sm:p-7 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="space-y-2 text-center sm:text-left">
                <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 dark:bg-orange-950/30 border border-orange-200/80 dark:border-orange-500/20 px-3 py-1 text-[11px] font-bold text-[#ff5e3a]">
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Open Directly on Your Phone</span>
                </div>
                <h2 className="text-lg font-black text-stone-900 dark:text-white">
                  Scan QR Code with Phone Camera
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-300 max-w-md leading-relaxed">
                  Point your Android or iPhone camera at this QR code to open the download page directly on mobile for 1-tap APK download or Safari installation.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleCopyDownloadUrl}
                    className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-white/5 px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:border-[#ff5e3a] hover:text-[#ff5e3a] transition"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Download URL'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center gap-2 flex-shrink-0">
                <QRCodeSvg value={shareUrl} size={148} />
                <span className="font-mono text-[10px] text-stone-400">cafeteria.cev.ac.in/download</span>
              </div>
            </section>
          )}
        </div>

        {toastMessage && (
          <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md">
            <div className="flex items-center gap-2.5 rounded-2xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 px-4 py-3 text-xs font-bold shadow-2xl border border-white/10 dark:border-stone-200">
              <AlertCircle className="h-4 w-4 text-[#ff5e3a] flex-shrink-0" />
              <span className="flex-1">{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-stone-400 hover:text-white dark:hover:text-stone-700 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {showIosModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161822] border border-stone-200 dark:border-white/10 p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
                <div>
                  <h3 className="text-base font-black text-stone-900 dark:text-white">
                    Install on iPhone &amp; iPad
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">2 quick steps in Safari</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIosModal(false)}
                  className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {iosNonSafariBrowser && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                  Switch to Apple <strong>Safari</strong> first before running these steps.
                </div>
              )}

              <ol className="space-y-3">
                <li className="flex items-start gap-3.5 rounded-2xl border border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] p-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/80 dark:border-blue-500/20 flex-shrink-0">
                    <Share className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#ff5e3a]">
                      Step 1
                    </span>
                    <p className="text-xs font-bold text-stone-900 dark:text-white mt-0.5">
                      Tap the Share icon at the bottom of Safari
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      Look for the square icon with an upward arrow in Safari&apos;s toolbar.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3.5 rounded-2xl border border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] p-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 dark:bg-orange-950/40 text-[#ff5e3a] border border-orange-200/80 dark:border-orange-500/20 flex-shrink-0">
                    <PlusSquare className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#ff5e3a]">
                      Step 2
                    </span>
                    <p className="text-xs font-bold text-stone-900 dark:text-white mt-0.5">
                      Scroll down and tap &quot;Add to Home Screen&quot;
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      Tap <strong>Add</strong> in the top-right corner to place Cafeteria CEV on your Home Screen.
                    </p>
                  </div>
                </li>
              </ol>

              <div className="flex items-center gap-2 pt-1">
                {iosNonSafariBrowser && (
                  <button
                    type="button"
                    onClick={handleCopyDownloadUrl}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 dark:border-white/15 py-3 text-xs font-bold text-stone-700 dark:text-stone-200"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Link</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowIosModal(false)}
                  className="flex-1 rounded-2xl bg-[#ff5e3a] hover:bg-[#ff4b4b] py-3 text-xs font-black text-white transition"
                >
                  Got It
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
