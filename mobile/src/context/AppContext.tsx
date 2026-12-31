import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import type { Session } from '@supabase/supabase-js';

import {
  fetchCategories,
  fetchDownloadConfig,
  fetchMenu,
  fetchMyProfile,
  fetchNotificationFeed,
  fetchStoreStatus,
  fetchWalletSummary,
  lockCartItem,
  pauseCartTimer,
  releaseAllCartLocks,
  resumeCartTimer,
  unlockCartItem,
} from '../lib/api';
import { getAppEnv, type AppEnv } from '../lib/env';
import { getSupabaseClient } from '../lib/supabase';
import type {
  CartItem,
  Category,
  CustomerNotificationConfig,
  DownloadConfigPayload,
  MenuItem,
  NotificationFeedItem,
  StoreStatus,
  UserProfile,
  WalletSummary,
} from '../types/api';

const CART_LOCK_SECONDS = 300;
const SEEN_NOTIF_STORAGE_KEY = 'cafeteria_seen_notification_ids';

const DEFAULT_NOTIF_CONFIG: CustomerNotificationConfig = {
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

export function compareSemver(a: string, b: string): number {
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

interface AppContextValue {
  env: AppEnv;
  appVersion: string;
  session: Session | null;
  profile: UserProfile | null;
  authLoading: boolean;
  storeStatus: StoreStatus;
  categories: Category[];
  menuItems: MenuItem[];
  menuLoading: boolean;
  cart: CartItem[];
  cartCount: number;
  cartTotal: number;
  cartSecondsLeft: number | null;
  cartPaused: boolean;
  sessionId: string;
  wallet: WalletSummary | null;
  walletLoading: boolean;
  notificationConfig: CustomerNotificationConfig;
  notifications: NotificationFeedItem[];
  unreadCount: number;
  activeToast: NotificationFeedItem | null;
  updateConfig: DownloadConfigPayload | null;
  updatePromptVisible: boolean;
  dismissUpdatePrompt: () => void;
  dismissToast: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  refreshNotifications: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshStoreStatus: () => Promise<void>;
  refreshMenu: () => Promise<void>;
  refreshWallet: () => Promise<void>;
  addToCart: (item: MenuItem, delta?: number) => Promise<{ ok: boolean; error?: string }>;
  setCartQty: (menuItemId: string, quantity: number) => Promise<{ ok: boolean; error?: string }>;
  clearCart: () => Promise<void>;
  pauseReservation: () => Promise<void>;
  resumeReservation: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeSessionId(): string {
  return `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const env = useMemo(() => getAppEnv(), []);
  const appVersion = useMemo(() => String(Constants.expoConfig?.version || '1.5.2'), []);
  const sessionIdRef = useRef<string>(makeSessionId());

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [storeStatus, setStoreStatus] = useState<StoreStatus>({ is_open: true, message: null });
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartSecondsLeft, setCartSecondsLeft] = useState<number | null>(null);
  const [cartPaused, setCartPaused] = useState(false);

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);

  const [notificationConfig, setNotificationConfig] =
    useState<CustomerNotificationConfig>(DEFAULT_NOTIF_CONFIG);
  const [rawNotifications, setRawNotifications] = useState<NotificationFeedItem[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [activeToast, setActiveToast] = useState<NotificationFeedItem | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const toastedRef = useRef<Set<string>>(new Set());
  const feedInitializedRef = useRef(false);

  const [updateConfig, setUpdateConfig] = useState<DownloadConfigPayload | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(SEEN_NOTIF_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const trimmed = parsed.slice(-200);
          seenRef.current = new Set(trimmed);
          setSeenIds(trimmed);
        }
      })
      .catch(() => {});
  }, []);

  const persistSeen = useCallback((next: string[]) => {
    const trimmed = next.slice(-200);
    seenRef.current = new Set(trimmed);
    setSeenIds(trimmed);
    SecureStore.setItemAsync(SEEN_NOTIF_STORAGE_KEY, JSON.stringify(trimmed)).catch(() => {});
  }, []);

  const markNotificationRead = useCallback(
    (id: string) => {
      if (!seenRef.current.has(id)) {
        persistSeen([...Array.from(seenRef.current), id]);
      }
      setActiveToast((prev) => (prev?.id === id ? null : prev));
    },
    [persistSeen]
  );

  const markAllNotificationsRead = useCallback(() => {
    const allIds = rawNotifications.map((n) => n.id);
    if (allIds.length > 0) {
      persistSeen(Array.from(new Set([...Array.from(seenRef.current), ...allIds])));
    }
    setActiveToast(null);
  }, [persistSeen, rawNotifications]);

  const dismissToast = useCallback(() => setActiveToast(null), []);
  const dismissUpdatePrompt = useCallback(() => setUpdateDismissed(true), []);

  const refreshProfile = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setProfile(null);
      return;
    }
    const next = await fetchMyProfile(token);
    if (next) setProfile(next);
  }, [session?.access_token]);

  const refreshStoreStatus = useCallback(async () => {
    const next = await fetchStoreStatus();
    setStoreStatus(next);
  }, []);

  const refreshMenu = useCallback(async () => {
    setMenuLoading(true);
    try {
      const [cats, items] = await Promise.all([
        fetchCategories(),
        fetchMenu(sessionIdRef.current, session?.access_token ?? null),
      ]);
      setCategories(cats.filter((c) => c.is_active !== false));
      setMenuItems(items);
    } finally {
      setMenuLoading(false);
    }
  }, [session?.access_token]);

  const refreshWallet = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setWallet(null);
      return;
    }
    setWalletLoading(true);
    try {
      const data = await fetchWalletSummary(token);
      if (data) setWallet(data);
    } finally {
      setWalletLoading(false);
    }
  }, [session?.access_token]);

  const refreshNotifications = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setRawNotifications([]);
      setActiveToast(null);
      feedInitializedRef.current = false;
      return;
    }
    const feed = await fetchNotificationFeed(token, appVersion);
    if (!feed) return;

    const nextCfg = feed.config || DEFAULT_NOTIF_CONFIG;
    const rawItems = Array.isArray(feed.items) ? feed.items : [];
    const filtered = rawItems.filter((item) => {
      if (item.category !== 'app_updates') return true;
      const ver = item.id.startsWith('apk:') ? item.id.split(':')[1] || '' : '';
      if (!ver) return true;
      return compareSemver(appVersion, ver) < 0;
    });

    setNotificationConfig(nextCfg);
    setRawNotifications(filtered);

    if (!nextCfg.enabled) return;

    const unseen = filtered.filter(
      (item) => !seenRef.current.has(item.id) && !toastedRef.current.has(item.id)
    );
    if (!feedInitializedRef.current) {
      feedInitializedRef.current = true;
      for (const item of filtered) {
        toastedRef.current.add(item.id);
      }
      return;
    }
    if (unseen.length > 0) {
      setActiveToast(unseen[0]);
      for (const item of unseen) {
        toastedRef.current.add(item.id);
      }
    }
  }, [appVersion, session?.access_token]);

  const checkReleaseAndOta = useCallback(async () => {
    if (env.hasRequiredEnv) {
      const cfg = await fetchDownloadConfig();
      if (cfg) {
        const latestVer = String(cfg.latest_version || '').trim();
        const apkUrl = String(cfg.latest_apk_url || '').trim();
        const playUrl = String(cfg.google_play_url || '').trim();
        const shouldNotify =
          Boolean(latestVer) &&
          (Boolean(playUrl) || (Boolean(cfg.notify_update) && Boolean(apkUrl)));
        if (shouldNotify && compareSemver(appVersion, latestVer) < 0) {
          setUpdateConfig(cfg);
        } else {
          setUpdateConfig(null);
        }
      }
    }

    if (!__DEV__ && Updates.isEnabled) {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (check.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch {}
    }
  }, [appVersion, env.hasRequiredEnv]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setAuthLoading(false);
      })
      .catch(() => {
        if (mounted) setAuthLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!env.hasRequiredEnv) return;
    void refreshStoreStatus();
    void refreshMenu();
    void checkReleaseAndOta();
  }, [checkReleaseAndOta, env.hasRequiredEnv, refreshMenu, refreshStoreStatus]);

  useEffect(() => {
    if (!session?.access_token) {
      setProfile(null);
      setWallet(null);
      setRawNotifications([]);
      setActiveToast(null);
      feedInitializedRef.current = false;
      return;
    }
    void refreshProfile();
    void refreshWallet();
    void refreshNotifications();
  }, [refreshNotifications, refreshProfile, refreshWallet, session?.access_token]);

  useEffect(() => {
    if (!session?.access_token) return;
    const intervalMs =
      Math.max(10, Math.min(300, notificationConfig.poll_interval_seconds || 20)) * 1000;
    const timer = setInterval(() => {
      void refreshNotifications();
    }, intervalMs);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshNotifications();
        void refreshStoreStatus();
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [
    notificationConfig.poll_interval_seconds,
    refreshNotifications,
    refreshStoreStatus,
    session?.access_token,
  ]);

  useEffect(() => {
    if (!activeToast) return;
    const t = setTimeout(() => setActiveToast(null), 5000);
    return () => clearTimeout(t);
  }, [activeToast]);

  useEffect(() => {
    if (cart.length === 0) {
      setCartSecondsLeft(null);
      setCartPaused(false);
      return;
    }
    if (cartPaused) return;
    if (cartSecondsLeft === null) {
      setCartSecondsLeft(CART_LOCK_SECONDS);
      return;
    }
    const timer = setInterval(() => {
      setCartSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          void releaseAllCartLocks(sessionIdRef.current, session?.access_token ?? null);
          setCart([]);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cart.length, cartPaused, cartSecondsLeft, session?.access_token]);

  const setCartQty = useCallback(
    async (menuItemId: string, quantity: number): Promise<{ ok: boolean; error?: string }> => {
      const target =
        menuItems.find((m) => m.id === menuItemId) ??
        cart.find((c) => c.item.id === menuItemId)?.item;
      if (!target) return { ok: false, error: 'Item not found' };

      if (quantity <= 0) {
        setCart((prev) => prev.filter((c) => c.item.id !== menuItemId));
        await unlockCartItem(sessionIdRef.current, session?.access_token ?? null, menuItemId);
        return { ok: true };
      }

      const lockRes = await lockCartItem(
        sessionIdRef.current,
        session?.access_token ?? null,
        menuItemId,
        quantity
      );
      if (!lockRes.success) {
        return {
          ok: false,
          error: lockRes.error?.message ?? 'Could not reserve item stock.',
        };
      }

      setCart((prev) => {
        const exists = prev.some((c) => c.item.id === menuItemId);
        if (exists) {
          return prev.map((c) => (c.item.id === menuItemId ? { item: target, quantity } : c));
        }
        return [...prev, { item: target, quantity }];
      });

      setCartSecondsLeft((prev) => (prev === null ? CART_LOCK_SECONDS : prev));
      return { ok: true };
    },
    [cart, menuItems, session?.access_token]
  );

  const addToCart = useCallback(
    async (item: MenuItem, delta = 1): Promise<{ ok: boolean; error?: string }> => {
      const current = cart.find((c) => c.item.id === item.id)?.quantity ?? 0;
      return setCartQty(item.id, current + delta);
    },
    [cart, setCartQty]
  );

  const clearCart = useCallback(async () => {
    setCart([]);
    setCartSecondsLeft(null);
    setCartPaused(false);
    await releaseAllCartLocks(sessionIdRef.current, session?.access_token ?? null);
  }, [session?.access_token]);

  const pauseReservation = useCallback(async () => {
    setCartPaused(true);
    if (cartSecondsLeft !== null) {
      await pauseCartTimer(sessionIdRef.current, session?.access_token ?? null, cartSecondsLeft);
    }
  }, [cartSecondsLeft, session?.access_token]);

  const resumeReservation = useCallback(async () => {
    setCartPaused(false);
    await resumeCartTimer(sessionIdRef.current, session?.access_token ?? null);
  }, [session?.access_token]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    await clearCart();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    setProfile(null);
    setWallet(null);
    setRawNotifications([]);
  }, [clearCart]);

  const notifications = useMemo(() => {
    if (!notificationConfig.enabled || !session?.access_token) return [];
    const seenSet = new Set(seenIds);
    return rawNotifications.filter((item) => !seenSet.has(item.id));
  }, [notificationConfig.enabled, rawNotifications, seenIds, session?.access_token]);

  const cartCount = useMemo(() => cart.reduce((acc, c) => acc + c.quantity, 0), [cart]);
  const cartTotal = useMemo(
    () => cart.reduce((acc, c) => acc + Number(c.item.price || 0) * c.quantity, 0),
    [cart]
  );

  const value: AppContextValue = {
    env,
    appVersion,
    session,
    profile,
    authLoading,
    storeStatus,
    categories,
    menuItems,
    menuLoading,
    cart,
    cartCount,
    cartTotal,
    cartSecondsLeft,
    cartPaused,
    sessionId: sessionIdRef.current,
    wallet,
    walletLoading,
    notificationConfig,
    notifications,
    unreadCount: notifications.length,
    activeToast,
    updateConfig,
    updatePromptVisible: Boolean(updateConfig) && !updateDismissed,
    dismissUpdatePrompt,
    dismissToast,
    markNotificationRead,
    markAllNotificationsRead,
    refreshNotifications,
    refreshProfile,
    refreshStoreStatus,
    refreshMenu,
    refreshWallet,
    addToCart,
    setCartQty,
    clearCart,
    pauseReservation,
    resumeReservation,
    signOut,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
