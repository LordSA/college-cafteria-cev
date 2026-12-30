'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  Bell,
  X,
  CheckCheck,
  Sparkles,
  Store,
  Download,
  CreditCard,
  Package,
} from 'lucide-react';
import {
  useNotifications,
  type NotificationCategory,
  type NotificationFeedItem,
} from '../context/NotificationContext';
import { useAuth } from '../context/AuthContext';
import { useIsTauriApp } from '../lib/tauriAuth';
import { navigateApp } from '../lib/tauriNav';

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'order_updates':
      return Package;
    case 'canteen_status':
      return Store;
    case 'app_updates':
      return Download;
    case 'pay_later_dues':
      return CreditCard;
    default:
      return Sparkles;
  }
}

function getSeverityBadge(severity: NotificationFeedItem['severity']) {
  if (severity === 'urgent') {
    return 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-500/30';
  }
  if (severity === 'offer') {
    return 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
  }
  return 'bg-[#fff1ea] dark:bg-[#FF5200]/15 text-[#FF5200] border-[#FF5200]/25';
}

function normalizeNotificationRoute(route: string): string {
  const trimmed = route.trim();
  if (!trimmed || trimmed === '/') return '/';
  if (trimmed.includes('?') || trimmed.includes('#')) return trimmed;
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function NotificationBell({ variant = 'header' }: { variant?: 'header' | 'mobile' }) {
  const router = useRouter();
  const inTauri = useIsTauriApp();
  const { user, session, loading: authLoading } = useAuth();
  const { config, items, unreadCount, markAsRead, markAllAsRead, activeToast, dismissToast } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  if (!inTauri || authLoading || !user || !session?.access_token || !config.enabled) {
    return null;
  }

  const handleBellClick = () => {
    setOpen(true);
    try {
      const bridge = typeof window !== 'undefined' ? (window as any).AndroidNotifications : null;
      if (bridge && typeof bridge.hasPermission === 'function' && !bridge.hasPermission()) {
        bridge.requestPermission?.();
      }
    } catch {}
  };

  const handleOpenItem = (item: NotificationFeedItem) => {
    markAsRead(item.id);
    setOpen(false);
    if (item.route) {
      navigateApp(router, normalizeNotificationRoute(item.route));
    }
  };

  const toastNode =
    portalReady && activeToast && !open
      ? createPortal(
          <div
            style={{ top: 'calc(0.75rem + var(--tauri-safe-top, 0px))' }}
            className="fixed right-4 left-4 sm:left-auto sm:w-96 z-[95] rounded-2xl border border-stone-200 dark:border-white/15 bg-white dark:bg-[#161822] p-3.5 shadow-2xl flex items-start gap-3"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fff1ea] dark:bg-[#FF5200]/15 text-[#FF5200]">
              <Bell className="h-4 w-4" />
            </div>
            <button
              type="button"
              onClick={() => handleOpenItem(activeToast)}
              className="flex-1 text-left min-w-0 touch-manipulation"
            >
              <p className="text-xs font-black text-stone-900 dark:text-white truncate">
                {activeToast.title}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 mt-0.5">
                {activeToast.message}
              </p>
            </button>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Close notification alert"
              className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>,
          document.body
        )
      : null;

  const modalNode =
    portalReady && open
      ? createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-end sm:items-start sm:justify-end bg-black/55 pt-[calc(1rem+var(--tauri-safe-top,0px))] sm:p-5"
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-white/10 bg-[#fafaf9] dark:bg-[#161822] shadow-2xl overflow-hidden flex flex-col max-h-[82dvh] safe-area-bottom"
            >
              <div className="flex items-center justify-between border-b border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] px-5 py-4">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#FF5200]" />
                  <h2 className="text-sm font-black text-stone-900 dark:text-white">Notifications</h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#FF5200] px-2 py-0.5 text-[10px] font-black text-white">
                      {unreadCount} new
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      className="inline-flex items-center gap-1 rounded-full bg-stone-100 dark:bg-white/10 px-3 py-1.5 text-[11px] font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-200 transition touch-manipulation"
                    >
                      <CheckCheck className="h-3 w-3" />
                      <span>Mark read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close notifications"
                    className="rounded-full p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-white/10 transition touch-manipulation"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto p-4 space-y-2.5">
                {items.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <Bell className="h-7 w-7 text-stone-300 dark:text-stone-600 mx-auto" />
                    <p className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      All caught up
                    </p>
                    <p className="text-[11px] text-stone-400 dark:text-stone-500">
                      Order status alerts, canteen notices, and updates appear here.
                    </p>
                  </div>
                ) : (
                  items.map((item) => {
                    const Icon = getCategoryIcon(item.category);
                    return (
                      <div
                        key={item.id}
                        className="w-full rounded-2xl border border-[#FF5200]/25 bg-white dark:bg-[#1d202b] p-3.5 transition flex items-start gap-3 shadow-2xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenItem(item)}
                          className="flex flex-1 items-start gap-3 text-left min-w-0 touch-manipulation"
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${getSeverityBadge(
                              item.severity
                            )}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="h-2 w-2 rounded-full bg-[#FF5200] shrink-0" />
                              <p className="text-xs font-bold text-stone-900 dark:text-white truncate">
                                {item.title}
                              </p>
                            </div>
                            <p className="mt-1 text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                              {item.message}
                            </p>
                            <p className="mt-1.5 text-[10px] text-stone-400 dark:text-stone-500 font-medium">
                              {new Date(item.created_at).toLocaleString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => markAsRead(item.id)}
                          aria-label="Mark notification as read"
                          title="Mark as read"
                          className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 hover:text-stone-700 dark:hover:text-white transition shrink-0 touch-manipulation"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleBellClick}
        aria-label="Notifications"
        className={
          variant === 'mobile'
            ? 'relative flex h-10 w-10 items-center justify-center rounded-full bg-white text-stone-900 border border-white shadow-sm hover:bg-stone-50 dark:bg-white/20 dark:text-white dark:border-white/25 dark:hover:bg-white/30 active:scale-95 transition touch-manipulation'
            : 'relative flex h-9 w-9 items-center justify-center rounded-full bg-white/15 dark:bg-white/10 border border-white/20 text-white hover:bg-white/25 active:scale-95 transition touch-manipulation'
        }
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-stone-900 dark:bg-[#FF5200] px-1 text-[9px] font-black text-white shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {toastNode}
      {modalNode}
    </>
  );
}
