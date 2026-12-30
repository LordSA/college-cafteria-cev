'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import {
  ReceiptText,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  QrCode,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Printer,
  Calendar,
} from 'lucide-react';

interface OrderItem {
  id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

interface AdminOrder {
  id: string;
  order_number: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED';
  order_status: string;
  payment_status: string;
  payment_method?: string;
  qr_verification_token?: string | null;
  collected_at?: string | null;
  collected_by?: string | null;
  ready_at?: string | null;
  subtotal: number;
  total: number;
  customer_name?: string;
  customer_account_type?: string;
  created_at: string;
  items: OrderItem[];
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstYmd(offsetDays = 0): string {
  const istNow = new Date(Date.now() + IST_OFFSET_MS + offsetDays * 24 * 60 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
}

function formatIstDateHeading(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function AdminOrdersPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canManageOrders, role } = useAdminAuth();

  const todayIstYmd = getIstYmd(0);
  const yesterdayIstYmd = getIstYmd(-1);

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [totalItemsCount, setTotalItemsCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateMode, setDateMode] = useState<'today' | 'custom'>('today');
  const [selectedDate, setSelectedDate] = useState<string>(yesterdayIstYmd);
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canManageOrders) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canManageOrders, role, authLoading, router]);

  const loadOrders = useCallback(async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setError(null);

    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/orders`);
      url.searchParams.set('all', 'true');
      url.searchParams.set('date', dateMode === 'today' ? 'today' : selectedDate);
      if (statusFilter !== 'all') {
        url.searchParams.set('stage', statusFilter);
      }
      if (searchQuery.trim()) {
        url.searchParams.set('search', searchQuery.trim());
      }

      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to fetch operations orders');
      }

      const fetchedOrders: AdminOrder[] = data.data || [];
      setOrders(fetchedOrders);
      const computedItems = fetchedOrders.reduce(
        (sum, order) => sum + (order.items || []).reduce((itemSum, item) => itemSum + Number(item.quantity || 0), 0),
        0
      );
      setTotalItemsCount(Number(data.pagination?.total_items_count ?? computedItems));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error fetching orders';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter, searchQuery, dateMode, selectedDate]);

  useEffect(() => {
    if (adminUser && !isUnauthorized) {
      loadOrders();
    }
  }, [adminUser, isUnauthorized, loadOrders]);

  const toggleExpand = (id: string) => {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getOrderStage = (order: AdminOrder): 'ORDER_PLACED' | 'COLLECTED' => {
    if (order.order_status === 'completed' || order.order_status === 'COLLECTED' || order.order_stage === 'COLLECTED') return 'COLLECTED';
    return 'ORDER_PLACED';
  };

  const renderStageBadge = (stage: 'ORDER_PLACED' | 'COLLECTED') => {
    switch (stage) {
      case 'ORDER_PLACED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
            <Clock className="h-3 w-3" />
            <span>Order Placed</span>
          </span>
        );
      case 'COLLECTED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-[11px] font-bold text-[#269B62]">
            <CheckCircle2 className="h-3 w-3" />
            <span>Collected</span>
          </span>
        );
    }
  };

  const stageTabs = [
    { key: 'all', label: 'All Orders' },
    { key: 'ORDER_PLACED', label: 'Order Placed' },
    { key: 'COLLECTED', label: 'Collected' },
  ];

  if (authLoading || !adminUser || isUnauthorized || !canManageOrders) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e7e5e4] pb-6">
              <div>
                <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1c1917] sm:text-3xl">
                  Orders
                </h1>
                <p className="mt-1 text-xs text-[#57534e]">
                  {dateMode === 'today'
                    ? `Today's orders (${formatIstDateHeading(todayIstYmd)})`
                    : `Past orders for ${formatIstDateHeading(selectedDate)}`}{' '}
                  &bull; <span className="font-bold text-[#1c1917]">{orders.length}</span> orders &bull;{' '}
                  <span className="font-bold text-[#FF5200]">{totalItemsCount}</span> items total
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <div className="inline-flex items-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] p-1">
                  <button
                    type="button"
                    onClick={() => setDateMode('today')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${dateMode === 'today'
                      ? 'bg-[#FF5200] text-white shadow-xs'
                      : 'text-[#57534e] hover:text-[#1c1917]'
                      }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateMode('custom')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${dateMode === 'custom'
                      ? 'bg-[#FF5200] text-white shadow-xs'
                      : 'text-[#57534e] hover:text-[#1c1917]'
                      }`}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Date Mode</span>
                  </button>
                </div>

                {dateMode === 'custom' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDate(yesterdayIstYmd)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${selectedDate === yesterdayIstYmd
                        ? 'border-[#FF5200] bg-[#fff1ea] text-[#FF5200]'
                        : 'border-[#e7e5e4] bg-white text-[#57534e] hover:text-[#1c1917]'
                        }`}
                    >
                      Yesterday
                    </button>
                    <input
                      type="date"
                      value={selectedDate}
                      max={todayIstYmd}
                      onChange={(e) => {
                        if (e.target.value) setSelectedDate(e.target.value);
                      }}
                      className="rounded-full border border-[#e7e5e4] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20"
                    />
                  </div>
                )}

                <button
                  onClick={loadOrders}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition shadow-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#FF5200]" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#D94A43] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43]" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {stageTabs.map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition ${statusFilter === tab.key
                      ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/20'
                      : 'bg-white text-[#57534e] border border-[#e7e5e4] hover:bg-gray-50 hover:text-[#1c1917]'
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="w-full sm:w-64">
                <div className="relative">
                  <Search className="absolute left-3.5 top-2.5 h-3.5 w-3.5 text-[#78716c]" />
                  <input
                    type="text"
                    placeholder="Search order #..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-full border border-[#e7e5e4] hover:border-gray-300 bg-white pl-9 pr-4 py-2 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="space-y-4">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="h-28 rounded-2xl border border-[#e7e5e4] admin-skeleton" />
                ))}
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center space-y-3">
                <ReceiptText className="mx-auto h-8 w-8 text-[#78716c]" />
                <h2 className="text-sm font-bold text-[#1c1917]">
                  {dateMode === 'today' ? 'No orders placed today' : `No orders on ${formatIstDateHeading(selectedDate)}`}
                </h2>
                <p className="text-xs text-[#57534e]">
                  {statusFilter !== 'all'
                    ? `No orders found in "${statusFilter}" status for this date.`
                    : dateMode === 'today'
                      ? 'Only today\'s orders are shown here. Switch to Date Mode to check past days.'
                      : 'Select another date or switch back to Today.'}
                </p>
                {dateMode === 'today' ? (
                  <button
                    type="button"
                    onClick={() => setDateMode('custom')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition"
                  >
                    <Calendar className="h-3.5 w-3.5 text-[#FF5200]" />
                    <span>View Past Orders</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDateMode('today')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-bold text-white transition"
                  >
                    <span>Back to Today</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => {
                  const isExpanded = expandedOrders.has(order.id);
                  const stage = getOrderStage(order);

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-4 hover:border-[#FF5200]/30 transition"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-mono text-base font-extrabold text-[#FF5200]">
                              {order.order_number}
                            </span>
                            {renderStageBadge(stage)}
                            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${order.payment_status === 'paid'
                              ? 'bg-green-50 text-[#269B62] border-green-200'
                              : order.payment_status === 'refunded'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}>
                              {order.payment_status}
                            </span>
                            <span className="rounded-full bg-[#fafaf9] px-2.5 py-0.5 text-[10px] font-semibold text-[#1c1917] border border-[#e7e5e4]">
                              {order.customer_name} ({order.customer_account_type})
                            </span>
                            {order.payment_method && (
                              <span className="text-[10px] text-[#57534e]">
                                via {order.payment_method === 'pay_later' ? 'Pay Later (Staff Credit)' : order.payment_method === 'wallet' ? 'Cafeteria Wallet' : 'UPI'}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-[#57534e]">
                            <span>
                              Placed: {new Date(order.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} •{' '}
                              {new Date(order.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 self-end sm:self-auto">
                          <Link
                            href={`/orders/receipt/?id=${order.id}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-3.5 py-1.5 text-[11px] font-bold text-[#1c1917] hover:text-[#FF5200] transition"
                            title="Print bill receipt"
                          >
                            <Printer className="h-3 w-3 text-[#FF5200]" />
                            <span>Receipt</span>
                          </Link>
                          <div className="text-right">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e] block">
                              Total
                            </span>
                            <span className="font-mono text-base font-extrabold text-[#1c1917] tabular-nums">
                              ₹{(order.total / 100).toFixed(2)}
                            </span>
                          </div>

                          <button
                            onClick={() => toggleExpand(order.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] text-[#57534e] hover:text-[#1c1917] hover:bg-gray-100 transition"
                            title="Toggle details"
                          >
                            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e7e5e4]">
                        {stage === 'ORDER_PLACED' && (
                          <Link
                            href={`/scan?token=${encodeURIComponent(order.order_number || order.qr_verification_token || '')}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>Scan QR</span>
                          </Link>
                        )}

                        {stage === 'COLLECTED' && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#57534e] font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#269B62]" />
                            <span>
                              Collected {order.collected_at ? `at ${new Date(order.collected_at).toLocaleTimeString()}` : ''}
                            </span>
                          </span>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="rounded-xl bg-[#fafaf9] p-4 border border-[#e7e5e4] space-y-3 pt-3">
                          <h4 className="text-[10px] font-bold uppercase tracking-wider text-[#FF5200]">
                            Items Checklist
                          </h4>
                          <div className="divide-y divide-[#e7e5e4] text-xs">
                            {order.items.map((item) => (
                              <div key={item.id} className="py-2 flex items-center justify-between text-[#1c1917]">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-[#FF5200] min-w-[20px]">
                                    {item.quantity}×
                                  </span>
                                  <span>{item.item_name}</span>
                                </div>
                                <span className="font-mono tabular-nums text-[#57534e]">
                                  ₹{(item.line_total / 100).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>

        <Footer />
      </div>
    </div>
  );
}
