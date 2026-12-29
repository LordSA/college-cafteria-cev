'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  ArrowLeft,
  Utensils,
  LogIn,
  Clock,
  AlertCircle,
  ReceiptText,
} from 'lucide-react';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

export default function CartPage() {
  const router = useRouter();
  const { user, session, loading: authLoading } = useAuth();
  const { items, updateQuantity, clearCart, subtotal, itemCount, remainingSeconds, isExpired, isTimerPaused, sessionId } = useCart();
  const [stockBlockedIds, setStockBlockedIds] = useState<Set<string>>(new Set());
  const [stockMap, setStockMap] = useState<Record<string, { stock_quantity?: number; track_inventory?: boolean; is_available: boolean }>>({});

  useEffect(() => {
    async function fetchMenuStock() {
      let populated = false;
      try {
        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }
        if (sessionId) {
          headers['x-session-id'] = sessionId;
        }
        const res = await fetch(`${API_BASE_URL}/api/v1/menu?t=${Date.now()}`, {
          cache: 'no-store',
          headers,
        });
        const json = await res.json();
        if (res.ok && json.success) {
          const list = Array.isArray(json.data) ? json.data : (json.data?.items || []);
          const map: Record<string, { stock_quantity?: number; track_inventory?: boolean; is_available: boolean }> = {};
          for (const it of list) {
            const rawStock = it.stock_quantity;
            const otherLocked = Number(it.other_locked_quantity ?? 0);
            map[it.id] = {
              stock_quantity: rawStock !== undefined ? Math.max(0, Number(rawStock) - otherLocked) : undefined,
              track_inventory: it.track_inventory,
              is_available: it.is_available,
            };
          }
          if (Object.keys(map).length > 0) {
            setStockMap(map);
            populated = true;
          }
        }
      } catch {}

      if (!populated) {
        try {
          const supabase = getSupabaseBrowserClient();
          if (supabase) {
            const { data } = await supabase
              .from('menu_items')
              .select('id, stock_quantity, track_inventory, is_available')
              .eq('is_archived', false);
            if (data && Array.isArray(data)) {
              const map: Record<string, { stock_quantity?: number; track_inventory?: boolean; is_available: boolean }> = {};
              for (const it of data) {
                map[it.id] = {
                  stock_quantity: it.stock_quantity,
                  track_inventory: it.track_inventory,
                  is_available: it.is_available,
                };
              }
              setStockMap(map);
            }
          }
        } catch {}
      }
    }
    fetchMenuStock();
    const interval = setInterval(fetchMenuStock, 5000);
    return () => clearInterval(interval);
  }, [items, session?.access_token, sessionId]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login?redirect=/cart');
    }
  }, [user, authLoading, router]);

  const handleIncrease = async (id: string, qty: number) => {
    const res = await updateQuantity(id, qty);
    if (!res.success) {
      setStockBlockedIds((prev) => new Set(prev).add(id));
      setStockMap((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          stock_quantity: Math.max(0, qty - 1),
          track_inventory: true,
          is_available: (qty - 1) > 0,
        },
      }));
    }
  };

  const handleDecrease = async (id: string, qty: number) => {
    setStockBlockedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await updateQuantity(id, qty);
  };

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <>
      <Header />

      <div className="md:hidden sticky top-0 z-30">
        <header className="rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-orange-500/15">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                aria-label="Back to home"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition active:scale-90"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div>
                <h1 className="text-xl font-black tracking-tight text-white">
                  Cart
                </h1>
                <p className="text-[11px] font-medium text-orange-100">
                  {itemCount} {itemCount === 1 ? 'item' : 'items'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  aria-label="Clear cart"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition active:scale-90"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <Link
                href="/orders"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md hover:bg-white/30 transition"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                <span>Orders</span>
              </Link>
            </div>
          </div>
        </header>
      </div>

      <main className="flex-1 bg-[#fafaf9] dark:bg-[#0d0e12] py-5 px-4 sm:px-6 lg:px-8 pb-48 md:pb-16 transition-colors duration-200">
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="hidden md:block">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-6 text-white shadow-xl shadow-orange-500/15">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-orange-100">
                    Cafeteria CEV
                  </span>
                  <h1 className="text-2xl font-black tracking-tight text-white mt-0.5">
                    Your Cart
                  </h1>
                </div>

                <div className="flex items-center gap-2.5">
                  <Link
                    href="/orders"
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-4 py-2 text-xs font-bold text-white hover:bg-white/30 transition"
                  >
                    <ReceiptText className="h-4 w-4" />
                    <span>My Orders</span>
                  </Link>

                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={clearCart}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3.5 py-2 text-xs font-bold text-white transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isExpired && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 p-4 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Your cart reservation expired. Items have been released back to stock.</span>
            </div>
          )}

          {items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-10 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-orange-50 dark:bg-orange-950/40 text-[#ff5e3a]">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-white">Your cart is empty</h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                  Looks like you have no items in your cart. Check today&apos;s fresh canteen menu!
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link
                  href="/menu"
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition active:scale-95"
                >
                  <Utensils className="h-4 w-4" />
                  <span>Browse Menu</span>
                </Link>
                <Link
                  href="/orders"
                  className="inline-flex items-center gap-2 rounded-full border border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] px-5 py-3 text-xs font-bold text-stone-700 dark:text-stone-200 shadow-xs hover:border-orange-200 hover:text-[#ff5e3a] transition active:scale-95"
                >
                  <ReceiptText className="h-4 w-4 text-[#ff5e3a]" />
                  <span>My Orders</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-xs overflow-hidden">
                {remainingSeconds > 0 && (
                  <div className="flex items-center justify-between gap-3 bg-stone-50/80 dark:bg-white/[0.03] px-4 py-3 border-b border-stone-100 dark:border-white/10 text-xs">
                    <div className="flex items-center gap-2 text-stone-600 dark:text-stone-300 font-medium">
                      <Clock className="h-4 w-4 text-stone-500 dark:text-stone-400 flex-shrink-0" />
                      <span>
                        {isTimerPaused
                          ? 'Held while completing payment'
                          : 'Held for you, then released'}
                      </span>
                    </div>
                    <span className="font-mono font-black text-stone-900 dark:text-white tabular-nums">
                      {formatTimer(remainingSeconds)}
                    </span>
                  </div>
                )}

                <div className="divide-y divide-stone-100 dark:divide-white/10">
                  {items.map((item) => {
                    const itemStockInfo = stockMap[item.id];
                    const isTracked = itemStockInfo?.track_inventory !== undefined
                      ? Boolean(itemStockInfo.track_inventory)
                      : (item.track_inventory !== undefined ? Boolean(item.track_inventory) : true);

                    const isAvailable = itemStockInfo ? itemStockInfo.is_available : true;
                    const stockQty = itemStockInfo?.stock_quantity !== undefined
                      ? itemStockInfo.stock_quantity
                      : (item.stock_quantity !== undefined ? item.stock_quantity : null);

                    const remainingOther = stockQty !== null ? Math.max(0, stockQty - item.quantity) : null;
                    const isOutOfStock = !isAvailable || (isTracked && stockQty !== null && stockQty <= 0);
                    const isAtMaxStock =
                      isOutOfStock ||
                      stockBlockedIds.has(item.id) ||
                      (isTracked && stockQty !== null && item.quantity >= stockQty);

                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-2xl bg-stone-100 dark:bg-white/5 flex items-center justify-center border border-stone-100 dark:border-white/5">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Utensils className="h-5 w-5 text-stone-300 dark:text-stone-600" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                              {item.name}
                            </h3>
                            <p className="font-mono text-xs font-semibold text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                              <span>₹{(item.price / 100).toFixed(0)}</span>
                              {isOutOfStock ? (
                                <span className="text-rose-600 dark:text-rose-400 font-sans font-bold">
                                  &bull; Out of stock
                                </span>
                              ) : isTracked && remainingOther !== null && remainingOther <= 5 ? (
                                <span className="text-rose-600 dark:text-rose-400 font-sans font-bold">
                                  &bull; {remainingOther} left
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 rounded-full border border-orange-200/70 dark:border-orange-500/25 bg-[#fff1ea] dark:bg-orange-950/40 px-1.5 py-1 shadow-xs flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDecrease(item.id, item.quantity - 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white dark:bg-[#202230] text-stone-700 dark:text-white hover:bg-stone-100 dark:hover:bg-white/10 transition active:scale-90 shadow-xs"
                            title="Decrease"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[18px] text-center font-mono text-xs font-black text-stone-900 dark:text-orange-100 tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={isAtMaxStock}
                            onClick={() => {
                              if (!isAtMaxStock) {
                                handleIncrease(item.id, item.quantity + 1);
                              }
                            }}
                            className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-90 shadow-xs ${
                              isAtMaxStock
                                ? 'bg-stone-200 dark:bg-stone-800 text-stone-400 dark:text-stone-600 cursor-not-allowed opacity-60'
                                : 'bg-white dark:bg-[#202230] text-stone-900 dark:text-white hover:bg-stone-50'
                            }`}
                            title={isAtMaxStock ? 'Max available stock reached' : 'Increase'}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <Link
                href="/menu"
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] py-3.5 px-5 text-xs font-bold text-stone-800 dark:text-stone-100 shadow-xs hover:border-[#ff5e3a] hover:text-[#ff5e3a] transition active:scale-[0.99]"
              >
                <Plus className="h-4 w-4" />
                <span>Add more dishes</span>
              </Link>
            </div>
          )}
        </div>
      </main>

      {items.length > 0 && (
        <div className="fixed floating-cart-bottom left-3 right-3 z-40 max-w-md md:max-w-2xl mx-auto rounded-full border border-stone-200/90 dark:border-white/15 bg-white/95 dark:bg-[#161822]/95 p-2 pl-5 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Total
              </p>
              <p className="font-mono text-lg font-black text-stone-900 dark:text-white tabular-nums leading-tight">
                ₹{(subtotal / 100).toFixed(0)}
              </p>
            </div>

            {user ? (
              <Link
                href="/checkout"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-7 py-3.5 text-sm font-bold text-white shadow-md shadow-orange-500/25 hover:opacity-95 transition active:scale-95"
              >
                <span>Checkout</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                href="/login?redirect=/checkout"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-orange-500/25 hover:opacity-95 transition active:scale-95"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      )}

      <Footer />
    </>
  );
}
