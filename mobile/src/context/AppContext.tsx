import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';

import {
  fetchCategories,
  fetchMenu,
  fetchMyProfile,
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
  MenuItem,
  StoreStatus,
  UserProfile,
  WalletSummary,
} from '../types/api';

const CART_LOCK_SECONDS = 300;

interface AppContextValue {
  env: AppEnv;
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
  }, [env.hasRequiredEnv, refreshMenu, refreshStoreStatus]);

  useEffect(() => {
    if (!session?.access_token) {
      setProfile(null);
      setWallet(null);
      return;
    }
    void refreshProfile();
    void refreshWallet();
  }, [refreshProfile, refreshWallet, session?.access_token]);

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
      const target = menuItems.find((m) => m.id === menuItemId) ?? cart.find((c) => c.item.id === menuItemId)?.item;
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
      const nextQty = current + delta;
      return setCartQty(item.id, nextQty);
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
  }, [clearCart]);

  const cartCount = useMemo(() => cart.reduce((acc, c) => acc + c.quantity, 0), [cart]);
  const cartTotal = useMemo(
    () => cart.reduce((acc, c) => acc + Number(c.item.price || 0) * c.quantity, 0),
    [cart]
  );

  const value: AppContextValue = {
    env,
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
