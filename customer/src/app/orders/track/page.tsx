'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../../components/Header';
import { Footer } from '../../../components/Footer';
import { useAuth } from '../../../context/AuthContext';
import { useStoreStatus } from '../../../context/StoreStatusContext';
import { QRCodeSvg } from '../../../components/QRCodeSvg';
import { isOrderQrExpired, formatCutoffTimeLabel, type QrExpiryConfig } from '../../../lib/orderExpiry';
import {
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  ShieldAlert,
  Printer,
  Clock,
  XCircle,
} from 'lucide-react';

interface OrderItem {
  id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface OrderDetail {
  id: string;
  order_number: string;
  order_status?: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED';
  qr_consumed_at?: string | null;
  collected_at?: string | null;
  collected_by?: string | null;
  payment_status: string;
  payment_method?: string;
  qr_verification_token?: string | null;
  subtotal: number;
  total: number;
  confirmed_at?: string | null;
  created_at: string;
  is_expired?: boolean;
  server_now?: string;
  qr_expiry_config?: QrExpiryConfig;
  items: OrderItem[];
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

function formatPickupCode(orderNumber?: string): string {
  const clean = String(orderNumber || '').trim();
  const parts = clean.split('-');
  if (parts.length >= 3) {
    return `No. ${parts[parts.length - 1]}`;
  }
  return clean;
}

function getPaymentLabel(method?: string): string {
  if (method === 'wallet') return 'Cafeteria Wallet';
  if (method === 'pay_later') return 'Pay Later';
  return 'Online Payment';
}

function OrderTrackSkeleton() {
  return (
    <div className="space-y-5">
      <div className="md:hidden rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-white/30 animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-5 w-32 rounded-full bg-white/30 animate-pulse" />
            <div className="h-3 w-24 rounded-full bg-white/20 animate-pulse" />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 sm:px-6 space-y-5">
        <div className="h-80 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-6 space-y-5 animate-pulse">
          <div className="flex justify-between">
            <div className="h-6 w-24 rounded-full bg-stone-200 dark:bg-white/10" />
            <div className="h-6 w-28 rounded-full bg-stone-200 dark:bg-white/10" />
          </div>
          <div className="mx-auto h-44 w-44 rounded-3xl bg-stone-200 dark:bg-white/10" />
          <div className="mx-auto h-7 w-36 rounded-full bg-stone-200 dark:bg-white/10" />
        </div>

        <div className="h-44 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-6 space-y-3 animate-pulse">
          <div className="h-4 w-28 rounded-full bg-stone-200 dark:bg-white/10" />
          <div className="h-4 w-full rounded-full bg-stone-100 dark:bg-white/5" />
          <div className="h-4 w-4/5 rounded-full bg-stone-100 dark:bg-white/5" />
        </div>
      </div>
    </div>
  );
}

function OrderTrackerContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('id');
  const { session, loading: authLoading } = useAuth();
  const { qrExpiryConfig } = useStoreStatus();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrder = useCallback(async (silent = false) => {
    if (!orderId || !session?.access_token) return;

    if (silent) {
      setRefreshing(true);
    } else {
      setError(null);
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/orders/${orderId}?t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to retrieve order details');
      }

      setOrder(data.data);
    } catch (err: unknown) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : 'Error loading order';
        setError(msg);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId, session?.access_token]);

  useEffect(() => {
    if (!authLoading) {
      if (session && orderId) {
        fetchOrder(false);
      } else {
        setLoading(false);
      }
    }
  }, [session, orderId, authLoading, fetchOrder]);

  const currentStage = order
    ? order.order_stage ||
      (order.order_status === 'cancelled' || order.order_status === 'CANCELLED'
        ? 'CANCELLED'
        : order.order_status === 'completed' || order.order_status === 'COLLECTED'
          ? 'COLLECTED'
          : 'ORDER_PLACED')
    : 'ORDER_PLACED';

  useEffect(() => {
    if (!session?.access_token || !orderId || currentStage !== 'ORDER_PLACED') return;

    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchOrder(true);
      }
    }, 15000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchOrder(true);
      }
    };
    const onFocus = () => fetchOrder(true);

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [session?.access_token, orderId, currentStage, fetchOrder]);

  if (loading || authLoading) {
    return <OrderTrackSkeleton />;
  }

  if (error || !order) {
    return (
      <div className="py-8 px-4 sm:px-6">
        <div className="mx-auto max-w-md rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-rose-900 dark:text-rose-200">Unable to load order</h2>
            <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error || 'Order not found or access denied'}</p>
          </div>
          <Link
            href="/orders"
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 dark:bg-white px-5 py-2.5 text-xs font-bold text-white dark:text-stone-900 hover:bg-stone-800 transition-all duration-200 active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Orders</span>
          </Link>
        </div>
      </div>
    );
  }

  const isCancelled = currentStage === 'CANCELLED' || order.order_status === 'cancelled';
  const isCollected = !isCancelled && (currentStage === 'COLLECTED' || Boolean(order.qr_consumed_at));
  const isPlaced = !isCancelled && !isCollected;
  const activeExpiryConfig = order.qr_expiry_config || qrExpiryConfig;
  const referenceNow = order.server_now ? new Date(order.server_now) : new Date();
  const isExpired =
    isPlaced &&
    (order.is_expired !== undefined
      ? Boolean(order.is_expired)
      : isOrderQrExpired(order.created_at, referenceNow, activeExpiryConfig));

  const placedTimestamp = new Date(order.created_at).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <>
      <div className="md:hidden sticky top-0 z-30">
        <header className="rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-orange-500/15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/orders"
              aria-label="Back to orders"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition-all duration-200 active:scale-90"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-xl font-black tracking-tight text-white truncate">
                {formatPickupCode(order.order_number)}
              </h1>
              <p className="text-[11px] font-medium text-orange-100 truncate">
                {placedTimestamp}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              href={`/orders/receipt/?id=${order.id}`}
              aria-label="Open receipt"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-all duration-200 active:scale-90"
            >
              <Printer className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => fetchOrder(true)}
              aria-label="Refresh order status"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-all duration-200 active:scale-90"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>
      </div>

      <div className="mx-auto max-w-2xl pt-3.5 pb-5 md:py-5 px-4 sm:px-6 lg:px-8 flex flex-col gap-5">
        <div className="hidden md:block">
          <div className="rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-6 text-white shadow-xl shadow-orange-500/15 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Link
                href="/orders"
                aria-label="Back to orders"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-xs hover:bg-white transition-all duration-200 active:scale-90"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-2xl font-black tracking-tight text-white truncate">
                  {formatPickupCode(order.order_number)}
                </h1>
                <p className="text-xs text-orange-100 mt-0.5 truncate">
                  Placed on {placedTimestamp}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                href={`/orders/receipt/?id=${order.id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 px-4 py-2 text-xs font-bold text-white transition-all duration-200 active:scale-95"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Receipt</span>
              </Link>
              <button
                type="button"
                onClick={() => fetchOrder(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 px-4 py-2 text-xs font-bold text-white transition-all duration-200 active:scale-95"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-5 sm:p-6 shadow-xs space-y-5 transition-all duration-200">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {isCancelled ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-500/30 px-3 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                <XCircle className="h-3.5 w-3.5" />
                <span>{order.payment_status === 'refunded' ? 'Cancelled · Refunded' : 'Cancelled'}</span>
              </span>
            ) : isCollected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Collected</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1ea] dark:bg-orange-950/50 border border-orange-200/70 dark:border-orange-500/30 px-3 py-1 text-[11px] font-bold text-[#c2410c] dark:text-orange-300">
                <Clock className="h-3.5 w-3.5" />
                <span>Order placed</span>
              </span>
            )}

            <span className="rounded-full bg-stone-100 dark:bg-white/10 px-3 py-1 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
              {getPaymentLabel(order.payment_method)}
            </span>
          </div>

          {!isCancelled && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center justify-center gap-2 rounded-full border border-orange-200 dark:border-orange-500/40 bg-orange-50/70 dark:bg-orange-950/25 py-2.5 px-3 text-xs font-bold text-[#ff5e3a] transition-all duration-200">
                <Clock className="h-3.5 w-3.5 flex-shrink-0" />
                <span>Order Placed</span>
              </div>
              <div
                className={`flex items-center justify-center gap-2 rounded-full border py-2.5 px-3 text-xs font-bold transition-all duration-200 ${
                  isCollected
                    ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-200/80 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] text-stone-400 dark:text-stone-500'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
                <span>Collected</span>
              </div>
            </div>
          )}

          {isCancelled ? (
            <div className="rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/25 p-5 text-center space-y-1.5">
              <XCircle className="h-7 w-7 mx-auto text-rose-600 dark:text-rose-400" />
              <p className="text-sm font-bold text-rose-900 dark:text-rose-200">Order Cancelled</p>
              <p className="text-xs text-rose-700 dark:text-rose-300">
                {order.payment_status === 'refunded'
                  ? 'Your payment was refunded to your Cafeteria Wallet.'
                  : 'This order was cancelled before collection.'}
              </p>
            </div>
          ) : isCollected ? (
            <div className="py-4 text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-base font-black text-stone-900 dark:text-white">Order Collected</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-xs mx-auto">
                Picked up from Cafeteria CEV. The QR token is now fulfilled.
              </p>
              {order.collected_at && (
                <p className="font-mono text-[11px] font-semibold text-stone-400">
                  Collected at {new Date(order.collected_at).toLocaleTimeString('en-IN')}
                </p>
              )}
            </div>
          ) : isExpired ? (
            <div className="py-5 text-center space-y-2.5">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-500">
                <Clock className="h-8 w-8" />
              </div>
              <h2 className="text-base font-black text-stone-900 dark:text-white">Pickup Pass Expired</h2>
              <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold max-w-xs mx-auto">
                {activeExpiryConfig.mode === 'duration_hours'
                  ? `Pickup pass expired after ${activeExpiryConfig.duration_hours} hours.`
                  : `Pickup pass expired at ${formatCutoffTimeLabel(activeExpiryConfig.cutoff_time)}. Uncollected orders cannot be scanned after closing.`}
              </p>
              <p className="font-mono text-xl font-black text-stone-400 line-through">
                {order.order_number}
              </p>
            </div>
          ) : (order.qr_verification_token || order.order_number) ? (
            <div className="pt-1 flex flex-col items-center text-center space-y-4">
              <div className="p-4 bg-white rounded-3xl border border-stone-200/90 shadow-sm">
                <QRCodeSvg value={order.order_number || order.qr_verification_token || order.id} size={200} />
              </div>
              <div>
                <p className="text-[11px] font-medium text-stone-400 uppercase tracking-wider">
                  Show this at the counter
                </p>
                <p className="font-mono text-2xl sm:text-3xl font-black text-[#ff5e3a] tracking-wide mt-0.5">
                  {order.order_number}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-100 dark:border-white/10 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Items
            </h2>
            <span className="font-mono text-xs font-semibold text-stone-400">
              {order.items.reduce((sum, it) => sum + (it.quantity || 0), 0)} qty
            </span>
          </div>

          <div className="divide-y divide-stone-100 dark:divide-white/10 px-5">
            {order.items.map((item) => (
              <div key={item.id} className="py-3.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-[#ff5e3a] tabular-nums flex-shrink-0">
                    {item.quantity} &times;
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {item.item_name}
                  </span>
                  <span className="text-stone-400 text-[11px] tabular-nums flex-shrink-0">
                    (₹{(item.unit_price / 100).toFixed(0)})
                  </span>
                </div>
                <span className="font-bold text-stone-900 dark:text-white tabular-nums flex-shrink-0">
                  ₹{(item.line_total / 100).toFixed(0)}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-stone-50/70 dark:bg-white/[0.03] border-t border-stone-100 dark:border-white/10 px-5 py-4 flex items-center justify-between">
            <span className="text-sm font-black text-stone-900 dark:text-white">Total Paid</span>
            <span className="font-display text-xl font-extrabold text-[#ff5e3a] tabular-nums">
              ₹{(order.total / 100).toFixed(0)}
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white/70 dark:bg-[#161822]/70 p-4 text-center">
          <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
            Prepared fresh on confirmation. Uncollected paid orders cancelled by staff are refunded to your Cafeteria Wallet.
          </p>
        </div>
      </div>
    </>
  );
}

export default function OrderTrackerPage() {
  return (
    <>
      <Header />
      <main className="flex-1 bg-[#fafaf9] dark:bg-[#0d0e12] pb-28 md:pb-12 transition-colors duration-200">
        <Suspense fallback={<OrderTrackSkeleton />}>
          <OrderTrackerContent />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
