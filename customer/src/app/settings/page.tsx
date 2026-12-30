'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';
import {
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
  LogOut,
  User,
  Link as LinkIcon,
  X,
  Smartphone,
  Moon,
  Sun,
  Palette,
  RefreshCw,
} from 'lucide-react';

interface NativeOtaStatus {
  nativeVersion: string;
  activeOtaVersion: string;
  stagedOtaVersion: string;
  lastError: string;
  lastSyncAt: number;
  isSyncing: boolean;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

export default function SettingsPage() {
  const router = useRouter();
  const { user, profile, loading, signOut } = useAuth();
  const { themeMode, setThemeMode } = useTheme();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pageNotice, setPageNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleSuccess, setGoogleSuccess] = useState<string | null>(null);
  const [otaStatus, setOtaStatus] = useState<NativeOtaStatus | null>(null);
  const [otaChecking, setOtaChecking] = useState(false);
  const [otaNotice, setOtaNotice] = useState<string | null>(null);

  useEffect(() => {
    const readOta = () => {
      const bridge = (window as any)?.AndroidOtaUpdater;
      if (!bridge || typeof bridge.getOtaStatus !== 'function') return;
      try {
        const parsed = JSON.parse(bridge.getOtaStatus());
        setOtaStatus({
          nativeVersion: String(parsed?.nativeVersion || '1.0.0'),
          activeOtaVersion: String(parsed?.activeOtaVersion || ''),
          stagedOtaVersion: String(parsed?.stagedOtaVersion || ''),
          lastError: String(parsed?.lastError || ''),
          lastSyncAt: Number(parsed?.lastSyncAt || 0),
          isSyncing: Boolean(parsed?.isSyncing),
        });
      } catch {}
    };

    readOta();
    const onOtaEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      setOtaChecking(false);
      if (detail?.status === 'up_to_date') {
        setOtaNotice('Your app UI is already up to date.');
      } else if (detail?.status === 'staged') {
        setOtaNotice(`Update v${detail.otaVersion || ''} downloaded and ready.`);
      } else if (detail?.status === 'incompatible' || detail?.status === 'error') {
        setOtaNotice(String(detail?.error || 'Could not apply OTA update.'));
      }
      readOta();
    };
    window.addEventListener('cafteria:ota-status', onOtaEvent);
    return () => {
      window.removeEventListener('cafteria:ota-status', onOtaEvent);
    };
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters in length');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }

    setPasswordLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        throw updateError;
      }

      setShowPasswordModal(false);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(null);
      setPasswordError(null);
      setPageNotice({ type: 'success', message: 'Password updated successfully!' });
      setTimeout(() => {
        setPageNotice(null);
      }, 4000);
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to update password');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleLinkGoogle = async () => {
    setGoogleError(null);
    setGoogleSuccess(null);
    setGoogleLoading(true);

    try {
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/settings` : undefined;
      const { error } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
        },
      });
      if (error) throw error;
      setGoogleSuccess('Redirecting to Google authorization...');
    } catch (err: any) {
      setGoogleError(err.message || 'Failed to connect Google account');
      setGoogleLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
  };

  if (loading || !user) {
    return (
      <>
        <Header />
        <main className="flex-1 flex items-center justify-center py-20 pb-28 md:pb-12 bg-[#fafaf9] dark:bg-[#0d0e12]">
          <Loader2 className="h-8 w-8 animate-spin text-[#ff5e3a]" />
        </main>
        <Footer />
      </>
    );
  }

  const isGoogleLinked =
    (user as any)?.identities?.some((id: any) => id.provider === 'google') ||
    (user as any)?.app_metadata?.providers?.includes('google');

  return (
    <>
      <Header />

      <div className="md:hidden sticky top-0 z-30">
        <header className="rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-orange-500/15">
          <div className="flex items-center gap-3">
            <Link
              href="/profile"
              aria-label="Back to profile"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition active:scale-90"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">
                Settings
              </h1>
              <p className="text-[11px] font-medium text-orange-100">
                Theme, security &amp; account
              </p>
            </div>
          </div>
        </header>
      </div>

      <main className="flex-1 py-6 px-4 sm:px-6 lg:px-8 bg-[#fafaf9] dark:bg-[#0d0e12] pb-32 md:pb-12 transition-colors duration-200">
        <div className="mx-auto max-w-2xl space-y-5">
          <div className="hidden md:flex items-center justify-between border-b border-stone-200 dark:border-white/10 pb-4">
            <div>
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-[#ff5e3a] transition mb-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Profile</span>
              </Link>
              <h1 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">
                Settings
              </h1>
            </div>
          </div>

          {pageNotice && (
            <div className={`rounded-2xl border p-3.5 text-xs flex items-center justify-between gap-3 shadow-xs transition-all ${
              pageNotice.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
            }`}>
              <div className="flex items-center gap-2.5">
                {pageNotice.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0" />
                )}
                <span className="font-semibold">{pageNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setPageNotice(null)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-0.5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs space-y-3.5">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#ff5e3a]" />
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Appearance</h2>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setThemeMode('device')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full border text-xs transition active:scale-95 ${themeMode === 'device'
                  ? 'border-[#ff5e3a] bg-[#ff5e3a]/10 dark:bg-[#ff5e3a]/15 text-[#ff5e3a] font-bold shadow-xs'
                  : 'border-stone-200 dark:border-white/10 bg-stone-50/70 dark:bg-white/[0.03] text-stone-600 dark:text-stone-300 font-semibold hover:border-stone-300'
                  }`}
              >
                <Smartphone className="h-4 w-4" />
                <span>System</span>
              </button>

              <button
                type="button"
                onClick={() => setThemeMode('dark')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full border text-xs transition active:scale-95 ${themeMode === 'dark'
                  ? 'border-[#ff5e3a] bg-[#ff5e3a]/10 dark:bg-[#ff5e3a]/15 text-[#ff5e3a] font-bold shadow-xs'
                  : 'border-stone-200 dark:border-white/10 bg-stone-50/70 dark:bg-white/[0.03] text-stone-600 dark:text-stone-300 font-semibold hover:border-stone-300'
                  }`}
              >
                <Moon className="h-4 w-4" />
                <span>Dark</span>
              </button>

              <button
                type="button"
                onClick={() => setThemeMode('light')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full border text-xs transition active:scale-95 ${themeMode === 'light'
                  ? 'border-[#ff5e3a] bg-[#ff5e3a]/10 dark:bg-[#ff5e3a]/15 text-[#ff5e3a] font-bold shadow-xs'
                  : 'border-stone-200 dark:border-white/10 bg-stone-50/70 dark:bg-white/[0.03] text-stone-600 dark:text-stone-300 font-semibold hover:border-stone-300'
                  }`}
              >
                <Sun className="h-4 w-4" />
                <span>Light</span>
              </button>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs space-y-3.5">
            <div className="flex items-center gap-2 border-b border-stone-100 dark:border-white/10 pb-2.5">
              <User className="h-4 w-4 text-[#ff5e3a]" />
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">Account</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">Email</span>
                <span className="font-bold text-stone-900 dark:text-white truncate">{user.email}</span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">Account Type</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-stone-900 dark:text-white capitalize">
                    {profile?.account_type === 'staff_t' ? 'Faculty' : 'Student'}
                  </span>
                  <span className="rounded-full bg-orange-100 dark:bg-orange-950/40 px-2 py-0.5 text-[10px] font-bold text-[#ff5e3a] uppercase">
                    {profile?.app_role || 'Customer'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-xs divide-y divide-stone-100 dark:divide-white/10 overflow-hidden">
            <div className="p-5 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-stone-900 dark:text-white">Password</h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                  Update your login password
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPasswordError(null);
                  setPasswordSuccess(null);
                  setNewPassword('');
                  setConfirmPassword('');
                  setShowPasswordModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-2 text-xs font-bold text-white shadow-xs hover:opacity-95 transition active:scale-95"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Change</span>
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-stone-900 dark:text-white">Google Sign-In</h3>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    One-tap Google authentication
                  </p>
                </div>

                {isGoogleLinked ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/40 px-3 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    <LinkIcon className="h-3 w-3" />
                    Connected
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleLinkGoogle}
                    disabled={googleLoading}
                    className="rounded-full border border-stone-200 dark:border-white/15 bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-bold text-stone-700 dark:text-stone-200 hover:border-[#ff5e3a] transition disabled:opacity-50"
                  >
                    {googleLoading ? 'Linking...' : 'Link Google'}
                  </button>
                )}
              </div>

              {googleSuccess && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                  <span>{googleSuccess}</span>
                </div>
              )}

              {googleError && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0" />
                  <span>{googleError}</span>
                </div>
              )}
            </div>
          </div>

          {otaStatus && (
            <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-400">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>App &amp; OTA Updates</span>
                </div>
                <span className="font-mono text-[11px] font-bold text-stone-600 dark:text-stone-300">
                  APK v{otaStatus.nativeVersion}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Active UI Bundle</span>
                  <span className="font-mono font-bold text-stone-900 dark:text-white">
                    {otaStatus.activeOtaVersion ? `v${otaStatus.activeOtaVersion}` : 'Built-in'}
                  </span>
                </div>
                {otaStatus.stagedOtaVersion && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-500 dark:text-stone-400">Staged Update</span>
                    <span className="font-mono font-bold text-[#ff5e3a]">
                      v{otaStatus.stagedOtaVersion}
                    </span>
                  </div>
                )}
              </div>

              {(otaStatus.lastError || otaNotice) && (
                <div className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/[0.04] p-2.5 text-[11px] text-stone-700 dark:text-stone-300 break-words">
                  {otaStatus.lastError || otaNotice}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={otaChecking || !API_BASE_URL}
                  onClick={() => {
                    const bridge = (window as any)?.AndroidOtaUpdater;
                    if (bridge && API_BASE_URL) {
                      setOtaChecking(true);
                      setOtaNotice(null);
                      if (typeof bridge.forceSyncOta === 'function') {
                        bridge.forceSyncOta(API_BASE_URL);
                      } else {
                        bridge.syncOta?.(API_BASE_URL);
                      }
                      setTimeout(() => setOtaChecking(false), 12000);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-white/[0.04] px-4 py-2 text-xs font-bold text-stone-800 dark:text-stone-200 hover:border-[#ff5e3a] transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${otaChecking ? 'animate-spin text-[#ff5e3a]' : ''}`} />
                  <span>{otaChecking ? 'Checking...' : 'Check UI Updates'}</span>
                </button>

                {otaStatus.stagedOtaVersion && (
                  <button
                    type="button"
                    onClick={() => {
                      (window as any)?.AndroidOtaUpdater?.applyStagedUpdateNow?.();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#ff5e3a] px-4 py-2 text-xs font-bold text-white shadow-xs active:scale-95 transition"
                  >
                    <span>Apply Now</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 py-3.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition active:scale-[0.99] shadow-xs"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>

        {showPasswordModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#161820] border border-stone-200 dark:border-white/10 p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-stone-900 dark:text-white">Change Account Password</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">Set a new password for signing into Cafeteria CEV</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {passwordSuccess && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              {passwordError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1" htmlFor="modalNewPassword">
                    New Password
                  </label>
                  <input
                    id="modalNewPassword"
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-full border border-stone-300 dark:border-white/10 bg-white dark:bg-white/[0.04] px-4 py-2.5 text-xs text-stone-900 dark:text-white focus:border-[#ff5e3a] focus:outline-none focus:ring-1 focus:ring-[#ff5e3a] transition-all duration-200"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1" htmlFor="modalConfirmPassword">
                    Confirm New Password
                  </label>
                  <input
                    id="modalConfirmPassword"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-type password"
                    className="w-full rounded-full border border-stone-300 dark:border-white/10 bg-white dark:bg-white/[0.04] px-4 py-2.5 text-xs text-stone-900 dark:text-white focus:border-[#ff5e3a] focus:outline-none focus:ring-1 focus:ring-[#ff5e3a] transition-all duration-200"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] py-2.5 text-xs font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-50 transition-all duration-200 active:scale-95"
                  >
                    {passwordLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Updating...</span>
                      </>
                    ) : (
                      <span>Update Password</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPasswordModal(false)}
                    disabled={passwordLoading}
                    className="rounded-full border border-stone-300 dark:border-white/20 px-4 py-2.5 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-white/[0.08] transition-all duration-200 active:scale-95"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
