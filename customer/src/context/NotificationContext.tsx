'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useIsTauriApp } from '../lib/tauriAuth';

export type NotificationCategory =
  | 'order_updates'
  | 'canteen_status'
  | 'app_updates'
  | 'pay_later_dues'
  | 'announcements';

export interface NotificationFeedItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  severity: 'info' | 'offer' | 'urgent';
  route: string;
  created_at: string;
}

export interface CustomerNotificationConfig {
  enabled: boolean;
  android_push_enabled: boolean;
  poll_interval_seconds: number;
  types: Record<NotificationCategory, boolean>;
}

interface NotificationContextValue {
  config: CustomerNotificationConfig;
  items: NotificationFeedItem[];
  unreadCount: number;
  seenIds: Set<string>;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  refreshNotifications: () => Promise<void>;
  activeToast: NotificationFeedItem | null;
  dismissToast: () => void;
}

const DEFAULT_CONFIG: CustomerNotificationConfig = {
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

const SEEN_STORAGE_KEY = 'cafteria_seen_notification_ids';
const NOTIFIED_OS_STORAGE_KEY = 'cafteria_os_notified_ids';
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

function readInstalledNativeVersion(): string {
  if (typeof window === 'undefined') return '';
  try {
    const updater = (window as any).AndroidAppUpdater;
    if (updater && typeof updater.getAppVersionInfo === 'function') {
      const parsed = JSON.parse(updater.getAppVersionInfo());
      return String(parsed?.versionName || '').trim();
    }
  } catch {}
  return '';
}

function compareSemverParts(a: string, b: string): number {
  const parse = (raw: string): [number, number, number] => {
    const clean = raw.trim().replace(/^v/i, '').split('-')[0]?.split('+')[0] ?? '';
    const p = clean.split('.').map((s) => {
      const d = s.replace(/[^\d]/g, '');
      return d ? parseInt(d, 10) : 0;
    });
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];
  };
  const [a0, a1, a2] = parse(a);
  const [b0, b1, b2] = parse(b);
  if (a0 !== b0) return a0 < b0 ? -1 : 1;
  if (a1 !== b1) return a1 < b1 ? -1 : 1;
  if (a2 !== b2) return a2 < b2 ? -1 : 1;
  return 0;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user, session, loading: authLoading } = useAuth();
  const inTauri = useIsTauriApp();
  const isAuthenticated = Boolean(inTauri && !authLoading && user && session?.access_token);
  const [config, setConfig] = useState<CustomerNotificationConfig>(DEFAULT_CONFIG);
  const [rawItems, setRawItems] = useState<NotificationFeedItem[]>([]);
  const [seenList, setSeenList] = useState<string[]>([]);
  const [activeToast, setActiveToast] = useState<NotificationFeedItem | null>(null);
  const initializedFeedRef = useRef(false);
  const permissionRequestedRef = useRef(false);
  const osNotifiedRef = useRef<Set<string>>(new Set());
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    try {
      const rawSeen = localStorage.getItem(SEEN_STORAGE_KEY);
      if (rawSeen) {
        const parsed = JSON.parse(rawSeen);
        if (Array.isArray(parsed)) {
          const trimmed = parsed.slice(-200);
          seenRef.current = new Set(trimmed);
          setSeenList(trimmed);
        }
      }
      const rawOs = localStorage.getItem(NOTIFIED_OS_STORAGE_KEY);
      if (rawOs) {
        const parsedOs = JSON.parse(rawOs);
        if (Array.isArray(parsedOs)) osNotifiedRef.current = new Set(parsedOs.slice(-200));
      }
    } catch {}
  }, []);

  const persistSeenList = useCallback((next: string[]) => {
    const trimmed = next.slice(-200);
    seenRef.current = new Set(trimmed);
    setSeenList(trimmed);
    try {
      localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {}
  }, []);

  const persistOsNotified = useCallback((id: string) => {
    osNotifiedRef.current.add(id);
    try {
      localStorage.setItem(
        NOTIFIED_OS_STORAGE_KEY,
        JSON.stringify(Array.from(osNotifiedRef.current).slice(-200))
      );
    } catch {}
  }, []);

  const triggerNativeNotification = useCallback((item: NotificationFeedItem, androidPushEnabled: boolean) => {
    if (!androidPushEnabled || typeof window === 'undefined') return;
    const bridge = (window as any).AndroidNotifications;
    if (!bridge || typeof bridge.showNotification !== 'function') return;

    try {
      if (typeof bridge.hasPermission === 'function' && !bridge.hasPermission()) {
        if (!permissionRequestedRef.current && typeof bridge.requestPermission === 'function') {
          permissionRequestedRef.current = true;
          bridge.requestPermission();
        }
        return;
      }
      bridge.showNotification(item.id, item.title, item.message, item.route || '/');
    } catch {}
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!API_BASE_URL || !isAuthenticated || !session?.access_token) {
      setRawItems([]);
      setActiveToast(null);
      initializedFeedRef.current = false;
      return;
    }

    try {
      const installedVersion = readInstalledNativeVersion();
      const params = new URLSearchParams({ t: String(Date.now()) });
      if (installedVersion) {
        params.set('app_version', installedVersion);
      }
      const res = await fetch(`${API_BASE_URL}/api/v1/notifications/feed?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = await res.json();
      if (!json?.success || !json?.data) return;

      const nextConfig: CustomerNotificationConfig = json.data.config || DEFAULT_CONFIG;
      const rawFeed: NotificationFeedItem[] = Array.isArray(json.data.items) ? json.data.items : [];
      const nextItems = installedVersion
        ? rawFeed.filter((item) => {
            if (item.category !== 'app_updates') return true;
            const verMatch = item.id.startsWith('apk:') ? item.id.split(':')[1] || '' : '';
            if (!verMatch) return true;
            return compareSemverParts(installedVersion, verMatch) < 0;
          })
        : rawFeed;
      setConfig(nextConfig);
      setRawItems(nextItems);

      if (!nextConfig.enabled) return;

      const unseenForOs = nextItems.filter(
        (item) => !seenRef.current.has(item.id) && !osNotifiedRef.current.has(item.id)
      );
      if (!initializedFeedRef.current) {
        initializedFeedRef.current = true;
        if (nextItems.length > 0 && osNotifiedRef.current.size === 0) {
          for (const existing of nextItems) {
            persistOsNotified(existing.id);
          }
          return;
        }
      }

      if (unseenForOs.length > 0) {
        const newest = unseenForOs[0];
        if (newest) {
          setActiveToast(newest);
          triggerNativeNotification(newest, nextConfig.android_push_enabled);
        }
        for (const item of unseenForOs) {
          persistOsNotified(item.id);
        }
      }
    } catch {}
  }, [isAuthenticated, session?.access_token, persistOsNotified, triggerNativeNotification]);

  useEffect(() => {
    if (!isAuthenticated) {
      setRawItems([]);
      setActiveToast(null);
      initializedFeedRef.current = false;
      return;
    }
    refreshNotifications();
    const intervalMs = Math.max(10, Math.min(300, config.poll_interval_seconds || 20)) * 1000;
    const timer = setInterval(refreshNotifications, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAuthenticated, refreshNotifications, config.poll_interval_seconds]);

  useEffect(() => {
    if (!activeToast) return;
    const t = setTimeout(() => setActiveToast(null), 5000);
    return () => clearTimeout(t);
  }, [activeToast]);

  const seenIds = useMemo(() => new Set(seenList), [seenList]);

  const items = useMemo(
    () => (config.enabled && isAuthenticated ? rawItems.filter((item) => !seenIds.has(item.id)) : []),
    [config.enabled, isAuthenticated, rawItems, seenIds]
  );

  const unreadCount = items.length;

  const markAsRead = useCallback(
    (id: string) => {
      if (seenRef.current.has(id)) return;
      persistSeenList([...seenRef.current, id]);
      setActiveToast((curr) => (curr?.id === id ? null : curr));
    },
    [persistSeenList]
  );

  const markAllAsRead = useCallback(() => {
    const merged = Array.from(new Set([...seenRef.current, ...rawItems.map((i) => i.id)]));
    persistSeenList(merged);
    setActiveToast(null);
  }, [rawItems, persistSeenList]);

  return (
    <NotificationContext.Provider
      value={{
        config,
        items,
        unreadCount,
        seenIds,
        markAsRead,
        markAllAsRead,
        refreshNotifications,
        activeToast,
        dismissToast: () => setActiveToast(null),
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    return {
      config: DEFAULT_CONFIG,
      items: [],
      unreadCount: 0,
      seenIds: new Set(),
      markAsRead: () => {},
      markAllAsRead: () => {},
      refreshNotifications: async () => {},
      activeToast: null,
      dismissToast: () => {},
    };
  }
  return ctx;
}
