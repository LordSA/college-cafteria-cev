'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';

export interface CartItem {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  category_name?: string;
  quantity: number;
  expires_at?: number;
  track_inventory?: boolean;
  stock_quantity?: number;
}

export interface CartContextType {
  items: CartItem[];
  addItem: (item: Omit<CartItem, 'quantity'>) => Promise<{ success: boolean; error?: string }>;
  removeItem: (id: string) => Promise<void>;
  updateQuantity: (id: string, quantity: number) => Promise<{ success: boolean; error?: string }>;
  clearCart: () => Promise<void>;
  itemCount: number;
  subtotal: number;
  expiresAt: number | null;
  remainingSeconds: number;
  isExpired: boolean;
  isTimerPaused: boolean;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  sessionId: string;
}

const CART_STORAGE_KEY = 'cafteria_customer_cart';
const CART_EXPIRY_KEY = 'cafteria_cart_expires_at';
const CART_EXPIRED_AT_KEY = 'cafteria_cart_expired_at';
const CART_PAUSED_REMAINING_KEY = 'cafteria_cart_paused_remaining_ms';
const CART_SESSION_KEY = 'cafteria_cart_session_id';
const LOCK_DURATION_SECONDS = 300;
const EXPIRED_NOTICE_DURATION_MS = 4000;
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [isTimerPaused, setIsTimerPaused] = useState<boolean>(false);
  const [pausedRemainingMs, setPausedRemainingMs] = useState<number>(0);
  const [sessionId, setSessionId] = useState<string>('');
  const [isInitialized, setIsInitialized] = useState(false);

  const latestItemsRef = useRef<CartItem[]>([]);
  const expiresAtRef = useRef<number | null>(null);
  const isTimerPausedRef = useRef<boolean>(false);
  const pausedRemainingMsRef = useRef<number>(0);
  const pendingQtyRef = useRef<Map<string, number>>(new Map());
  const itemQueueRef = useRef<Map<string, Promise<unknown>>>(new Map());
  const itemSeqRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    latestItemsRef.current = items;
  }, [items]);

  useEffect(() => {
    expiresAtRef.current = expiresAt;
  }, [expiresAt]);

  useEffect(() => {
    isTimerPausedRef.current = isTimerPaused;
  }, [isTimerPaused]);

  useEffect(() => {
    pausedRemainingMsRef.current = pausedRemainingMs;
  }, [pausedRemainingMs]);

  const enqueueItemOp = useCallback(<T,>(id: string, task: () => Promise<T>): Promise<T> => {
    const prev = itemQueueRef.current.get(id) || Promise.resolve();
    const next = prev.then(task, task);
    const tail = next.then(
      () => {
        if (itemQueueRef.current.get(id) === tail) {
          itemQueueRef.current.delete(id);
        }
      },
      () => {
        if (itemQueueRef.current.get(id) === tail) {
          itemQueueRef.current.delete(id);
        }
      }
    );
    itemQueueRef.current.set(id, tail);
    return next;
  }, []);

  const triggerExpired = useCallback(() => {
    setIsExpired(true);
    try {
      localStorage.setItem(CART_EXPIRED_AT_KEY, Date.now().toString());
    } catch {}
    setTimeout(() => {
      setIsExpired(false);
      try {
        localStorage.removeItem(CART_EXPIRED_AT_KEY);
      } catch {}
    }, 4000);
  }, []);

  useEffect(() => {
    let sid = '';
    try {
      sid = localStorage.getItem(CART_SESSION_KEY) || '';
      if (!sid) {
        sid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'sess_' + Date.now();
        localStorage.setItem(CART_SESSION_KEY, sid);
      }
      setSessionId(sid);

      const storedItems = localStorage.getItem(CART_STORAGE_KEY);
      if (storedItems) {
        const parsed = JSON.parse(storedItems);
        if (Array.isArray(parsed)) {
          const now = Date.now();
          const valid = parsed.filter((item: any) => !item.expires_at || item.expires_at > now);
          if (valid.length > 0) {
            setItems(valid);
          } else {
            localStorage.removeItem(CART_STORAGE_KEY);
            localStorage.removeItem(CART_EXPIRY_KEY);
            triggerExpired();
          }
        }
      }

      const storedPaused = localStorage.getItem(CART_PAUSED_REMAINING_KEY);
      if (storedPaused) {
        const pausedMs = parseInt(storedPaused, 10);
        if (!isNaN(pausedMs) && pausedMs > 0) {
          setIsTimerPaused(true);
          setPausedRemainingMs(pausedMs);
          setRemainingSeconds(Math.max(1, Math.ceil(pausedMs / 1000)));
        } else {
          localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
        }
      } else {
        const storedExpiry = localStorage.getItem(CART_EXPIRY_KEY);
        if (storedExpiry) {
          const expTime = parseInt(storedExpiry, 10);
          if (!isNaN(expTime) && expTime > Date.now()) {
            setExpiresAt(expTime);
          } else if (!isNaN(expTime) && expTime <= Date.now()) {
            localStorage.removeItem(CART_STORAGE_KEY);
            localStorage.removeItem(CART_EXPIRY_KEY);
            setItems([]);
            setExpiresAt(null);
            triggerExpired();
          }
        }
      }

      const storedExpiredAt = localStorage.getItem(CART_EXPIRED_AT_KEY);
      if (storedExpiredAt) {
        const expTime = parseInt(storedExpiredAt, 10);
        const elapsed = Date.now() - expTime;
        if (!isNaN(expTime) && elapsed < EXPIRED_NOTICE_DURATION_MS) {
          setIsExpired(true);
          setTimeout(() => {
            setIsExpired(false);
            try {
              localStorage.removeItem(CART_EXPIRED_AT_KEY);
            } catch {}
          }, EXPIRED_NOTICE_DURATION_MS - elapsed);
        } else {
          localStorage.removeItem(CART_EXPIRED_AT_KEY);
          setIsExpired(false);
        }
      }
    } catch {}
    setIsInitialized(true);
  }, [triggerExpired]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
      if (items.length === 0) {
        localStorage.removeItem(CART_EXPIRY_KEY);
        localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
        setExpiresAt(null);
        setIsTimerPaused(false);
        setPausedRemainingMs(0);
        setRemainingSeconds(0);
      }
    } catch {}
  }, [items, isInitialized]);

  const syncBackendLock = async (menuItemId: string, quantity: number) => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      const res = await fetch(`${API_BASE_URL}/api/v1/cart/lock`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          menu_item_id: menuItemId,
          quantity,
          session_id: sessionId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error?.message || 'Item lock failed' };
      }
      return { success: true, data: data.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error locking item' };
    }
  };

  const syncBackendUnlock = async (menuItemId: string) => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      await fetch(`${API_BASE_URL}/api/v1/cart/unlock`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          menu_item_id: menuItemId,
          session_id: sessionId || undefined,
        }),
      });
    } catch {}
  };

  const syncBackendReleaseAll = async () => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      await fetch(`${API_BASE_URL}/api/v1/cart/release-all`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session_id: sessionId || undefined,
        }),
      });
    } catch {}
  };

  const startInitialExpiry = useCallback((serverExpiresIso?: string | null): number => {
    let targetExpiry = Date.now() + LOCK_DURATION_SECONDS * 1000;
    if (serverExpiresIso) {
      const parsed = Date.parse(serverExpiresIso);
      if (!isNaN(parsed) && parsed > Date.now()) {
        targetExpiry = parsed;
      }
    }
    setExpiresAt(targetExpiry);
    setIsExpired(false);
    try {
      localStorage.setItem(CART_EXPIRY_KEY, targetExpiry.toString());
      localStorage.removeItem(CART_EXPIRED_AT_KEY);
      localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
    } catch {}
    return targetExpiry;
  }, []);

  const pauseTimer = useCallback(async () => {
    if (items.length === 0 || isTimerPaused) return;
    const now = Date.now();
    const fallbackMs = LOCK_DURATION_SECONDS * 1000;
    const activeExpiry = expiresAt && expiresAt > now ? expiresAt : now + fallbackMs;
    const remainingMs = Math.max(1000, activeExpiry - now);

    setIsTimerPaused(true);
    setPausedRemainingMs(remainingMs);
    setRemainingSeconds(Math.max(1, Math.ceil(remainingMs / 1000)));
    try {
      localStorage.setItem(CART_PAUSED_REMAINING_KEY, remainingMs.toString());
    } catch {}

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      await fetch(`${API_BASE_URL}/api/v1/cart/pause`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session_id: sessionId || undefined,
        }),
      });
    } catch {}
  }, [items.length, isTimerPaused, expiresAt, session?.access_token, sessionId]);

  const resumeTimer = useCallback(async () => {
    if (!isTimerPaused) return;
    let remainingMs = pausedRemainingMs;
    try {
      const stored = localStorage.getItem(CART_PAUSED_REMAINING_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed > 0) {
          remainingMs = parsed;
        }
      }
      localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
    } catch {}

    const safeRemainingMs = remainingMs > 0 ? remainingMs : LOCK_DURATION_SECONDS * 1000;
    const nextExpiry = Date.now() + safeRemainingMs;
    const remainingSecs = Math.max(1, Math.min(LOCK_DURATION_SECONDS, Math.ceil(safeRemainingMs / 1000)));

    setIsTimerPaused(false);
    setPausedRemainingMs(0);
    setExpiresAt(nextExpiry);
    setRemainingSeconds(remainingSecs);
    setItems((prev) => prev.map((it) => ({ ...it, expires_at: nextExpiry })));
    try {
      localStorage.setItem(CART_EXPIRY_KEY, nextExpiry.toString());
    } catch {}

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      await fetch(`${API_BASE_URL}/api/v1/cart/resume`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          session_id: sessionId || undefined,
          remaining_seconds: remainingSecs,
        }),
      });
    } catch {}
  }, [isTimerPaused, pausedRemainingMs, session?.access_token, sessionId]);

  const handleExpiryTimeout = useCallback(async () => {
    triggerExpired();
    setItems([]);
    setExpiresAt(null);
    setIsTimerPaused(false);
    setPausedRemainingMs(0);
    setRemainingSeconds(0);
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(CART_EXPIRY_KEY);
      localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
    } catch {}
    await syncBackendReleaseAll();
  }, [sessionId, session, triggerExpired]);

  useEffect(() => {
    if (items.length === 0) {
      setRemainingSeconds(0);
      setExpiresAt(null);
      return;
    }

    if (isTimerPaused) {
      const frozenSecs = Math.max(
        1,
        Math.ceil((pausedRemainingMs > 0 ? pausedRemainingMs : LOCK_DURATION_SECONDS * 1000) / 1000)
      );
      setRemainingSeconds(frozenSecs);
      return;
    }

    const checkAndTick = () => {
      const now = Date.now();
      const storedExp = (() => {
        try {
          const val = localStorage.getItem(CART_EXPIRY_KEY);
          return val ? parseInt(val, 10) : null;
        } catch {
          return null;
        }
      })();
      const activeExpiry =
        expiresAt && expiresAt > 0
          ? expiresAt
          : storedExp && !isNaN(storedExp)
            ? storedExp
            : null;

      if (activeExpiry) {
        const diff = Math.max(0, Math.floor((activeExpiry - now) / 1000));
        setRemainingSeconds(diff);
        if (diff <= 0) {
          handleExpiryTimeout();
        }
        return;
      }

      const activeExpiries = items.map((i) => i.expires_at).filter(Boolean) as number[];
      if (activeExpiries.length > 0) {
        const earliest = Math.min(...activeExpiries);
        setExpiresAt(earliest);
        try {
          localStorage.setItem(CART_EXPIRY_KEY, earliest.toString());
        } catch {}
        const diff = Math.max(0, Math.floor((earliest - now) / 1000));
        setRemainingSeconds(diff);
        if (diff <= 0) {
          handleExpiryTimeout();
        }
      }
    };

    checkAndTick();
    const interval = setInterval(checkAndTick, 1000);

    return () => clearInterval(interval);
  }, [items, expiresAt, isTimerPaused, pausedRemainingMs, handleExpiryTimeout]);

  useEffect(() => {
    if (!isExpired) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const storedTime = localStorage.getItem(CART_EXPIRED_AT_KEY);
      const expiredAt = storedTime ? parseInt(storedTime, 10) : Date.now();
      const elapsed = Date.now() - expiredAt;
      const remaining = Math.max(0, EXPIRED_NOTICE_DURATION_MS - elapsed);

      if (remaining <= 0) {
        setIsExpired(false);
        localStorage.removeItem(CART_EXPIRED_AT_KEY);
      } else {
        timer = setTimeout(() => {
          setIsExpired(false);
          try {
            localStorage.removeItem(CART_EXPIRED_AT_KEY);
          } catch {}
        }, remaining);
      }
    } catch {
      timer = setTimeout(() => {
        setIsExpired(false);
      }, EXPIRED_NOTICE_DURATION_MS);
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isExpired]);

  const addItem = useCallback(
    (newItem: Omit<CartItem, 'quantity'>): Promise<{ success: boolean; error?: string }> => {
      const baseQty = pendingQtyRef.current.has(newItem.id)
        ? (pendingQtyRef.current.get(newItem.id) as number)
        : (latestItemsRef.current.find((i) => i.id === newItem.id)?.quantity ?? 0);
      const targetQty = Math.min(50, baseQty + 1);
      const seq = (itemSeqRef.current.get(newItem.id) || 0) + 1;
      itemSeqRef.current.set(newItem.id, seq);
      pendingQtyRef.current.set(newItem.id, targetQty);

      return enqueueItemOp(newItem.id, async () => {
        const lockRes = await syncBackendLock(newItem.id, targetQty);
        if (!lockRes.success) {
          if (itemSeqRef.current.get(newItem.id) === seq) {
            pendingQtyRef.current.delete(newItem.id);
          }
          return { success: false, error: lockRes.error };
        }

        const currentExpiresAt = expiresAtRef.current;
        const currentPaused = isTimerPausedRef.current;
        const currentPausedMs = pausedRemainingMsRef.current;
        const hasValidTimer = Boolean(currentExpiresAt && currentExpiresAt > Date.now());
        const expiry = currentPaused
          ? Date.now() + Math.max(1000, currentPausedMs || LOCK_DURATION_SECONDS * 1000)
          : hasValidTimer
            ? (currentExpiresAt as number)
            : startInitialExpiry(lockRes.data?.expires_at);

        setItems((prev) => {
          const existingIndex = prev.findIndex((i) => i.id === newItem.id);
          const next =
            existingIndex > -1
              ? prev.map((item, idx) =>
                  idx === existingIndex ? { ...item, ...newItem, quantity: targetQty, expires_at: expiry } : item
                )
              : [...prev, { ...newItem, quantity: targetQty, expires_at: expiry }];
          latestItemsRef.current = next;
          return next;
        });

        if (itemSeqRef.current.get(newItem.id) === seq) {
          pendingQtyRef.current.delete(newItem.id);
        }
        return { success: true };
      });
    },
    [enqueueItemOp, sessionId, session, startInitialExpiry]
  );

  const removeItem = useCallback(
    (id: string): Promise<void> => {
      const seq = (itemSeqRef.current.get(id) || 0) + 1;
      itemSeqRef.current.set(id, seq);
      pendingQtyRef.current.set(id, 0);

      return enqueueItemOp(id, async () => {
        await syncBackendUnlock(id);
        setItems((prev) => {
          const remaining = prev.filter((item) => item.id !== id);
          latestItemsRef.current = remaining;
          if (remaining.length === 0) {
            setExpiresAt(null);
            setIsTimerPaused(false);
            setPausedRemainingMs(0);
            expiresAtRef.current = null;
            isTimerPausedRef.current = false;
            pausedRemainingMsRef.current = 0;
            try {
              localStorage.removeItem(CART_EXPIRY_KEY);
              localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
            } catch {}
          }
          return remaining;
        });
        if (itemSeqRef.current.get(id) === seq) {
          pendingQtyRef.current.delete(id);
        }
      });
    },
    [enqueueItemOp, sessionId, session]
  );

  const updateQuantity = useCallback(
    async (id: string, quantity: number): Promise<{ success: boolean; error?: string }> => {
      if (quantity <= 0) {
        await removeItem(id);
        return { success: true };
      }

      const cappedQty = Math.min(50, quantity);
      const seq = (itemSeqRef.current.get(id) || 0) + 1;
      itemSeqRef.current.set(id, seq);
      pendingQtyRef.current.set(id, cappedQty);

      return enqueueItemOp(id, async () => {
        const lockRes = await syncBackendLock(id, cappedQty);
        if (!lockRes.success) {
          if (itemSeqRef.current.get(id) === seq) {
            pendingQtyRef.current.delete(id);
          }
          return { success: false, error: lockRes.error };
        }

        const currentExpiresAt = expiresAtRef.current;
        const currentPaused = isTimerPausedRef.current;
        const currentPausedMs = pausedRemainingMsRef.current;
        const hasValidTimer = Boolean(currentExpiresAt && currentExpiresAt > Date.now());
        const expiry = currentPaused
          ? Date.now() + Math.max(1000, currentPausedMs || LOCK_DURATION_SECONDS * 1000)
          : hasValidTimer
            ? (currentExpiresAt as number)
            : startInitialExpiry(lockRes.data?.expires_at);

        setItems((prev) => {
          const next = prev.map((item) => (item.id === id ? { ...item, quantity: cappedQty, expires_at: expiry } : item));
          latestItemsRef.current = next;
          return next;
        });
        if (itemSeqRef.current.get(id) === seq) {
          pendingQtyRef.current.delete(id);
        }
        return { success: true };
      });
    },
    [enqueueItemOp, removeItem, sessionId, session, startInitialExpiry]
  );

  const clearCart = useCallback(async () => {
    const inFlight = Array.from(itemQueueRef.current.values());
    if (inFlight.length > 0) {
      await Promise.allSettled(inFlight);
    }
    pendingQtyRef.current.clear();
    itemSeqRef.current.clear();
    await syncBackendReleaseAll();
    latestItemsRef.current = [];
    setItems([]);
    setExpiresAt(null);
    setIsTimerPaused(false);
    setPausedRemainingMs(0);
    expiresAtRef.current = null;
    isTimerPausedRef.current = false;
    pausedRemainingMsRef.current = 0;
    setRemainingSeconds(0);
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(CART_EXPIRY_KEY);
      localStorage.removeItem(CART_PAUSED_REMAINING_KEY);
    } catch {}
  }, [sessionId, session]);

  const itemCount = useMemo(() => {
    return items.reduce((acc, item) => acc + item.quantity, 0);
  }, [items]);

  const subtotal = useMemo(() => {
    return items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        itemCount,
        subtotal,
        expiresAt,
        remainingSeconds,
        isExpired,
        isTimerPaused,
        pauseTimer,
        resumeTimer,
        sessionId,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextType {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
