'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import {
  ArrowLeft,
  ReceiptText,
  AlertCircle,
  Utensils,
} from 'lucide-react';

interface OrderItem {
  id: string;
  menu_item_id?: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface Order {
  id: string;
  order_number: string;
  order_status?: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED';
  payment_status: string;
  payment_method?: string;
  subtotal: number;
  total: number;
  created_at: string;
  items: OrderItem[];
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function resolveOrderStage(order: Order): 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED' {
  if (order.order_stage) return order.order_stage;
  if (order.order_status === 'cancelled' || order.order_status === 'CANCELLED') return 'CANCELLED';
  if (order.order_status === 'completed' || order.order_status === 'COLLECTED') return 'COLLECTED';
  return 'ORDER_PLACED';
}

function formatShortOrderDate(createdAt: string): string {
  const d = new Date(createdAt);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatPickupCode(orderNumber: string): string {
  const clean = String(orderNumber || '').trim();
  const parts = clean.split('-');
  if (parts.length >= 3) {
    return `No. ${parts[parts.length - 1]}`;
  }
  return clean;
}

export default function CustomerOrdersPage() {
  const router = useRouter();
  const { user, loading: authLoading, session } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [imageById, setImageById] = useState<Record<string, string>>({});
  const [imageByName, setImageByName] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login?redirect=/orders');
    }
  }, [user, authLoading, router]);

  const fetchOrders = useCallback(async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setError(null);

    try {
      const [ordersRes, menuRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/orders/me?t=${Date.now()}`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: 'no-store',
        }),
        fetch(`${API_BASE_URL}/api/v1/menu?t=${Date.now()}`, {
          cache: 'no-store',
        }).catch(() => null),
      ]);

      const data = await ordersRes.json();
      if (!ordersRes.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to load order history');
      }

      if (menuRes && menuRes.ok) {
        try {
          const menuJson = await menuRes.json();
          const list = Array.isArray(menuJson.data) ? menuJson.data : [];
          const byId: Record<string, string> = {};
          const byName: Record<string, string> = {};
          for (const item of list) {
            if (item?.image_url) {
              if (item.id) byId[item.id] = item.image_url;
              if (item.name) byName[String(item.name).trim().toLowerCase()] = item.image_url;
            }
          }
          setImageById(byId);
          setImageByName(byName);
        } catch { }
      }

      setOrders(data.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error retrieving orders';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    if (!authLoading) {
      if (session) {
        fetchOrders();
      } else {
        setLoading(false);
      }
    }
  }, [session, authLoading, fetchOrders]);

  useEffect(() => {
    if (!session?.access_token) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchOrders();
      }
    };
    window.addEventListener('focus', fetchOrders);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', fetchOrders);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [session?.access_token, fetchOrders]);

  const activeOrders = orders.filter((o) => resolveOrderStage(o) === 'ORDER_PLACED');
  const pastOrders = orders.filter((o) => resolveOrderStage(o) !== 'ORDER_PLACED');

  const headerSubtitle = loading
    ? 'Checking counter queue...'
    : activeOrders.length > 0
      ? `${activeOrders.length} waiting to be collected`
      : orders.length > 0
        ? 'All caught up'
        : 'Your pickup passes & history';

  const resolveThumbUrl = (order: Order): string | null => {
    for (const item of order.items || []) {
      const byId = item.menu_item_id ? imageById[item.menu_item_id] : undefined;
      if (byId) {
        return byId;
      }
      const key = String(item.item_name || '').trim().toLowerCase();
      const byName = key ? imageByName[key] : undefined;
      if (byName) {
        return byName;
      }
    }
    return null;
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/profile');
    }
  };

  return (
    <>
      <Header />

      <div className="md:hidden sticky top-0 z-30">
        <header className="rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-orange-500/15 flex items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition-all duration-200 active:scale-90"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              Orders
            </h1>
            <p className="text-[11px] font-medium text-orange-100">
              {headerSubtitle}
            </p>
          </div>
        </header>
      </div>

      <main className="flex-1 bg-[#fafaf9] dark:bg-[#0d0e12] pt-3.5 pb-32 md:py-5 md:pb-12 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
        <div className="mx-auto max-w-2xl flex flex-col gap-5 md:gap-6">
          <div className="hidden md:block">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-6 text-white shadow-xl shadow-orange-500/15 flex items-center gap-3.5">
              <button
                type="button"
                onClick={handleBack}
                aria-label="Back"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition-all duration-200 active:scale-90"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-2xl font-black tracking-tight text-white">
                  Orders
                </h1>
                <p className="mt-0.5 text-xs text-orange-100">
                  {headerSubtitle}
                </p>
              </div>
            </div>
          </div>

          {!user && !authLoading ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center space-y-4">
              <ReceiptText className="mx-auto h-10 w-10 text-stone-300 dark:text-stone-600" />
              <h2 className="text-base font-bold text-stone-900 dark:text-white">Sign in to view your orders</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                Authenticate with your account to view active pickup passes and receipts.
              </p>
              <Link
                href="/login?redirect=/orders"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition-all duration-200 active:scale-95"
              >
                Sign In
              </Link>
            </div>
          ) : loading ? (
            <div className="space-y-4">
              <div className="h-56 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-5 space-y-4 animate-pulse">
                <div className="flex justify-between">
                  <div className="h-5 w-24 rounded-full bg-stone-200 dark:bg-white/10" />
                  <div className="h-4 w-12 rounded bg-stone-200 dark:bg-white/10" />
                </div>
                <div className="h-8 w-28 rounded bg-stone-200 dark:bg-white/10" />
                <div className="h-4 w-full rounded bg-stone-100 dark:bg-white/5" />
                <div className="h-10 w-full rounded-full bg-stone-200 dark:bg-white/10" />
              </div>
              <div className="rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-4 space-y-3 animate-pulse">
                {[1, 2].map((n) => (
                  <div key={n} className="flex items-center gap-3">
                    <div className="h-14 w-14 rounded-2xl bg-stone-200 dark:bg-white/10" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/2 rounded bg-stone-200 dark:bg-white/10" />
                      <div className="h-3 w-1/4 rounded bg-stone-100 dark:bg-white/5" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : error ? (
            <div className="rounded-full border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center space-y-4">
              <ReceiptText className="mx-auto h-10 w-10 text-stone-300 dark:text-stone-600" />
              <h2 className="text-base font-bold text-stone-900 dark:text-white">No orders placed yet</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                When you order from the cafeteria, your counter token and history will appear here.
              </p>
              <Link
                href="/menu"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition-all duration-200 active:scale-95"
              >
                <Utensils className="h-4 w-4" />
                <span>Explore Today&apos;s Menu</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              {activeOrders.length > 0 && (
                <div className="space-y-4">
                  {activeOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs space-y-4 transition-all duration-200"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-full bg-[#fff1ea] dark:bg-orange-950/50 border border-orange-200/70 dark:border-orange-500/30 px-3 py-1 text-[11px] font-bold text-[#c2410c] dark:text-orange-300">
                          Order placed
                        </span>
                        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                          {formatShortOrderDate(order.created_at)}
                        </span>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                          Show this at the counter
                        </p>
                        <div className="mt-0.5 flex items-baseline gap-2.5 flex-wrap">
                          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-stone-900 dark:text-white">
                            {formatPickupCode(order.order_number)}
                          </h2>
                          {formatPickupCode(order.order_number) !== order.order_number && (
                            <span className="font-mono text-[11px] font-semibold text-stone-400 dark:text-stone-500">
                              {order.order_number}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-3 text-stone-600 dark:text-stone-300">
                            <span className="truncate">
                              {item.quantity} &times; {item.item_name}
                            </span>
                            <span className="font-semibold text-stone-800 dark:text-stone-100 tabular-nums flex-shrink-0">
                              ₹{(item.line_total / 100).toFixed(0)}
                            </span>
                          </div>
                        ))}
                        <div className="pt-2 border-t border-stone-100 dark:border-white/10 flex items-center justify-between text-sm font-black text-stone-900 dark:text-white">
                          <span>Total</span>
                          <span className="font-extrabold tabular-nums">₹{(order.total / 100).toFixed(0)}</span>
                        </div>
                      </div>

                      <Link
                        href={`/orders/track/?id=${order.id}`}
                        className="w-full inline-flex items-center justify-center rounded-full border border-stone-300/90 dark:border-white/15 bg-white dark:bg-[#202230] py-3 text-xs font-bold text-stone-900 dark:text-white hover:border-[#ff5e3a] hover:text-[#ff5e3a] transition-all duration-200 active:scale-[0.98]"
                      >
                        View details
                      </Link>
                    </div>
                  ))}
                </div>
              )}

              {pastOrders.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-black tracking-tight text-stone-900 dark:text-white px-1">
                    Past orders
                  </h2>

                  <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-xs divide-y divide-stone-100 dark:divide-white/10 overflow-hidden">
                    {pastOrders.map((order) => {
                      const stage = resolveOrderStage(order);
                      const thumbUrl = resolveThumbUrl(order);
                      const summaryText = order.items
                        .map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.item_name}` : i.item_name))
                        .join(', ');
                      const statusLabel =
                        stage === 'CANCELLED'
                          ? order.payment_status === 'refunded'
                            ? 'Cancelled, refunded'
                            : 'Cancelled'
                          : 'Collected';

                      return (
                        <Link
                          key={order.id}
                          href={`/orders/track/?id=${order.id}`}
                          className="flex items-center justify-between gap-3.5 p-4 hover:bg-stone-50/70 dark:hover:bg-white/[0.02] transition-all duration-200 active:scale-[0.99]"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-2xl bg-stone-100 dark:bg-white/5 flex items-center justify-center border border-stone-100 dark:border-white/5">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={summaryText}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <Utensils className="h-5 w-5 text-stone-300 dark:text-stone-600" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
                                {summaryText || order.order_number}
                              </h3>
                              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                                {statusLabel} &bull; {formatShortOrderDate(order.created_at)}
                              </p>
                            </div>
                          </div>

                          <span className="text-sm font-extrabold text-stone-900 dark:text-white tabular-nums flex-shrink-0">
                            ₹{(order.total / 100).toFixed(0)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
