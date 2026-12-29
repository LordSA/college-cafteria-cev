'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import {
  ReceiptText,
  Clock,
  ArrowRight,
  ArrowLeft,
  QrCode,
  AlertCircle,
  Utensils,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

interface OrderItem {
  id: string;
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

export default function CustomerOrdersPage() {
  const router = useRouter();
  const { user, loading: authLoading, session } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPastOrders, setShowPastOrders] = useState(false);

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
      const res = await fetch(`${API_BASE_URL}/api/v1/orders/me?t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to load order history');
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

  const renderStatusBadge = (order: Order) => {
    const stage = order.order_stage || (
      order.order_status === 'cancelled' || order.order_status === 'CANCELLED' ? 'CANCELLED' :
      order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' :
        'ORDER_PLACED'
    );

    switch (stage) {
      case 'ORDER_PLACED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
            <Clock className="h-3 w-3" />
            <span>Order Placed</span>
          </span>
        );
      case 'COLLECTED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 dark:bg-white/10 border border-stone-200/80 dark:border-white/15 px-2.5 py-0.5 text-[11px] font-bold text-stone-700 dark:text-stone-200">
            <CheckCircle2 className="h-3 w-3" />
            <span>Collected</span>
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
            <XCircle className="h-3 w-3" />
            <span>{order.payment_status === 'refunded' ? 'Cancelled · Refunded' : 'Cancelled'}</span>
          </span>
        );
      default:
        return null;
    }
  };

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
                My Orders
              </h1>
              <p className="text-[11px] font-medium text-orange-100">
                Pickup passes &amp; receipts
              </p>
            </div>
          </div>
        </header>
      </div>

      <main className="flex-1 bg-[#fafaf9] dark:bg-[#0d0e12] py-5 px-4 sm:px-6 lg:px-8 pb-32 md:pb-12 transition-colors duration-200">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="hidden md:block">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-6 text-white shadow-xl shadow-orange-500/15">
              <h1 className="text-2xl font-black tracking-tight text-white">
                My Orders
              </h1>
              <p className="mt-0.5 text-xs text-orange-100">
                Pickup passes &amp; receipts
              </p>
            </div>
          </div>

          {!user && !authLoading ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center space-y-4">
              <ReceiptText className="mx-auto h-10 w-10 text-stone-300 dark:text-stone-600" />
              <h2 className="text-base font-bold text-stone-900 dark:text-white">Sign in to view your orders</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                Authenticate with your account to view active prep queues and receipts.
              </p>
              <Link
                href="/login?redirect=/orders"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition"
              >
                Sign In
              </Link>
            </div>
          ) : loading ? (
            <div className="space-y-3.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-5 space-y-3 animate-pulse"
                >
                  <div className="flex justify-between">
                    <div className="h-4 w-32 rounded bg-stone-200 dark:bg-white/10" />
                    <div className="h-5 w-20 rounded-full bg-stone-200 dark:bg-white/10" />
                  </div>
                  <div className="h-3 w-2/3 rounded bg-stone-100 dark:bg-white/5" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center space-y-4">
              <ReceiptText className="mx-auto h-10 w-10 text-stone-300 dark:text-stone-600" />
              <h2 className="text-base font-bold text-stone-900 dark:text-white">No orders placed yet</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                When you order from the cafeteria, your order status and tickets will show up here.
              </p>
              <Link
                href="/menu"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-6 py-3 text-xs font-bold text-white shadow-md shadow-orange-500/20 hover:opacity-95 transition"
              >
                <Utensils className="h-4 w-4" />
                <span>Explore Today&apos;s Menu</span>
              </Link>
            </div>
          ) : (
            (() => {
              const todayStr = new Date().toDateString();
              const todayOrders = orders.filter((o) => new Date(o.created_at).toDateString() === todayStr);
              const pastOrders = orders.filter((o) => new Date(o.created_at).toDateString() !== todayStr);
              const displayedOrders = showPastOrders ? pastOrders : todayOrders;

              const renderOrderCard = (order: Order) => {
                const stage = order.order_stage || (
                  order.order_status === 'cancelled' || order.order_status === 'CANCELLED' ? 'CANCELLED' :
                  order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' :
                    'ORDER_PLACED'
                );
                const formattedDate = new Date(order.created_at).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={order.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 shadow-xs hover:border-orange-300 dark:hover:border-orange-500/40 transition"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-black text-stone-900 dark:text-white">
                          {order.order_number}
                        </span>
                        {renderStatusBadge(order)}
                        {order.payment_method === 'wallet' && (
                          <span className="rounded-full bg-orange-50 dark:bg-orange-950/40 border border-orange-200/80 dark:border-orange-500/30 px-2 py-0.5 text-[10px] font-bold text-[#ff5e3a]">
                            Wallet
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        <span>{formattedDate}</span>
                      </p>

                      <div className="text-xs text-stone-700 dark:text-stone-300">
                        {order.items.map((i) => `${i.quantity}× ${i.item_name}`).join(', ')}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-3 sm:pt-0 border-t sm:border-t-0 border-stone-100 dark:border-white/10 flex-shrink-0">
                      <div className="text-left sm:text-right">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 block">
                          Total
                        </span>
                        <span className="font-mono text-base font-black text-[#ff5e3a] tabular-nums">
                          ₹{(order.total / 100).toFixed(0)}
                        </span>
                      </div>

                      <Link
                        href={`/orders/track/?id=${order.id}`}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 ${
                          stage === 'ORDER_PLACED'
                            ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm shadow-orange-500/20'
                            : 'border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#202230] text-stone-700 dark:text-stone-200 hover:border-[#ff5e3a]'
                        }`}
                      >
                        {stage === 'ORDER_PLACED' ? (
                          <>
                            <QrCode className="h-3.5 w-3.5" />
                            <span>QR Pass</span>
                          </>
                        ) : (
                          <>
                            <span>Details</span>
                            <ArrowRight className="h-3 w-3" />
                          </>
                        )}
                      </Link>
                    </div>
                  </div>
                );
              };

              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 rounded-full bg-white dark:bg-[#161822] border border-stone-200/80 dark:border-white/10 p-1 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setShowPastOrders(false)}
                      className={`rounded-full py-2 text-xs font-bold transition ${
                        !showPastOrders
                          ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-xs'
                          : 'text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      Today ({todayOrders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPastOrders(true)}
                      className={`rounded-full py-2 text-xs font-bold transition ${
                        showPastOrders
                          ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-xs'
                          : 'text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      Past ({pastOrders.length})
                    </button>
                  </div>

                  {displayedOrders.length === 0 ? (
                    <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-8 text-center text-xs text-stone-500 dark:text-stone-400">
                      {showPastOrders ? 'No past orders found.' : 'No orders placed today.'}
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {displayedOrders.map((order) => renderOrderCard(order))}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}