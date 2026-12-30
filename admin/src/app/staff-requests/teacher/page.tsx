'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Footer } from '../../../components/Footer';
import { AdminSidebar } from '../../../components/AdminSidebar';
import { useAdminAuth, getAdminRoleHomePath } from '../../../context/AdminAuthContext';
import {
  ArrowLeft,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Receipt,
  CreditCard,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';

interface LedgerOrderItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface LedgerOrder {
  id: string;
  order_number: string;
  total: number;
  subtotal: number;
  payment_method: string;
  payment_status: string;
  order_stage: string;
  created_at: string;
  paid_at: string | null;
  collected_at: string | null;
  pay_later_settled_at: string | null;
  pay_later_settled_via: string | null;
  razorpay_payment_id: string | null;
  items: LedgerOrderItem[];
}

interface LedgerSettlementPayment {
  id: string;
  order_id: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  amount: number;
  currency: string;
  status: string;
  payment_method: string;
  captured_at: string | null;
  created_at: string;
}

interface TeacherLedgerData {
  teacher: {
    id: string;
    display_name: string;
    email: string | null;
    phone: string | null;
    account_type: string;
    created_at: string;
  };
  summary: {
    total_orders_count: number;
    pay_later_orders_count: number;
    pay_later_unpaid_paise: number;
    pay_later_settled_paise: number;
    pay_later_total_paise: number;
    online_paid_paise: number;
  };
  orders: LedgerOrder[];
  payments: LedgerSettlementPayment[];
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function TeacherLedgerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const teacherId = searchParams.get('id');
  const { adminUser, isUnauthorized, loading: authLoading, session, canAccessDashboard, canReviewStaff, role } = useAdminAuth();

  const [ledger, setLedger] = useState<TeacherLedgerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'pay_later' | 'settlements'>('all');

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canReviewStaff && !canAccessDashboard) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canReviewStaff, canAccessDashboard, role, authLoading, router]);

  const loadLedger = useCallback(async () => {
    if (!session?.access_token || !teacherId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/teachers/${teacherId}/ledger?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to fetch teacher expense logs');
      }
      setLedger(json.data);
    } catch (err: any) {
      setError(err.message || 'Error loading teacher logs');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, teacherId]);

  useEffect(() => {
    if (!authLoading && adminUser && !isUnauthorized && teacherId) {
      loadLedger();
    }
  }, [authLoading, adminUser, isUnauthorized, teacherId, loadLedger]);

  if (authLoading || loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#57534e]">
        <Loader2 className="h-8 w-8 animate-spin text-[#FF5200]" />
        <p className="text-xs font-semibold">Loading teacher expense &amp; payment history...</p>
      </div>
    );
  }

  if (!teacherId || error || !ledger) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-red-200 bg-white p-8 text-center space-y-4 my-12 shadow-sm">
        <AlertCircle className="mx-auto h-10 w-10 text-[#D94A43]" />
        <h2 className="text-base font-bold text-[#1c1917]">Teacher Ledger Unavailable</h2>
        <p className="text-xs text-[#57534e]">{error || 'Teacher identifier missing or record not found.'}</p>
        <Link
          href="/staff-requests?tab=expenses"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2.5 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Teachers</span>
        </Link>
      </div>
    );
  }

  const payLaterOrders = ledger.orders.filter((o) => o.payment_method === 'pay_later');
  const visibleOrders = activeTab === 'pay_later' ? payLaterOrders : ledger.orders;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#e7e5e4] pb-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <Link
              href="/staff-requests?tab=expenses"
              className="inline-flex items-center gap-1.5 text-[#57534e] hover:text-[#FF5200] transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Teacher Expense</span>
            </Link>
            <span className="text-[#CCCCCC]">/</span>
            <Link
              href="/financial?tab=pay_later"
              className="text-[#57534e] hover:text-[#FF5200] transition"
            >
              Financial Logs
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-[#fff1ea] border border-[#FF5200]/25 flex items-center justify-center text-[#FF5200] font-black text-lg">
              {((ledger.teacher.display_name || 'T')[0] || 'T').toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-[#1c1917] tracking-tight">
                  {ledger.teacher.display_name}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                  <ShieldCheck className="h-3 w-3" />
                  <span>Faculty Ledger</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534e] mt-0.5">
                {ledger.teacher.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3 w-3 text-[#78716c]" />
                    {ledger.teacher.email}
                  </span>
                )}
                {ledger.teacher.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3 text-[#78716c]" />
                    {ledger.teacher.phone}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={loadLedger}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition shadow-xs self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#FF5200]" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Unsettled Pay Later
          </span>
          <div className="mt-1 font-mono text-2xl font-black text-amber-900 tabular-nums">
            ₹{(ledger.summary.pay_later_unpaid_paise / 100).toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#269B62]">
            Settled Pay Later
          </span>
          <div className="mt-1 font-mono text-2xl font-black text-[#269B62] tabular-nums">
            ₹{(ledger.summary.pay_later_settled_paise / 100).toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-orange-200 bg-[#fff1ea] p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF5200]">
            Direct Online Paid
          </span>
          <div className="mt-1 font-mono text-2xl font-black text-[#FF5200] tabular-nums">
            ₹{(ledger.summary.online_paid_paise / 100).toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e7e5e4] bg-[#fafaf9] p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534e]">
            Total Orders
          </span>
          <div className="mt-1 font-mono text-2xl font-black text-[#1c1917] tabular-nums">
            {ledger.summary.total_orders_count}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#e7e5e4] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            activeTab === 'all'
              ? 'bg-[#FF5200] text-white shadow-sm'
              : 'bg-[#fafaf9] text-[#57534e] hover:bg-gray-100 hover:text-[#1c1917]'
          }`}
        >
          <Receipt className="h-3.5 w-3.5" />
          <span>All Orders ({ledger.orders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pay_later')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            activeTab === 'pay_later'
              ? 'bg-[#FF5200] text-white shadow-sm'
              : 'bg-[#fafaf9] text-[#57534e] hover:bg-gray-100 hover:text-[#1c1917]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Pay Later Orders ({payLaterOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settlements')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
            activeTab === 'settlements'
              ? 'bg-[#FF5200] text-white shadow-sm'
              : 'bg-[#fafaf9] text-[#57534e] hover:bg-gray-100 hover:text-[#1c1917]'
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          <span>Settlements &amp; Gateway Payments ({ledger.payments.length})</span>
        </button>
      </div>

      {activeTab === 'settlements' ? (
        ledger.payments.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center space-y-2">
            <CreditCard className="mx-auto h-8 w-8 text-[#78716c]" />
            <p className="text-xs font-semibold text-[#57534e]">
              No settlement or direct gateway payment transactions recorded for this teacher yet.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#e7e5e4] bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#1c1917]">
                <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                  <tr>
                    <th className="px-5 py-3 font-bold">Payment Ref</th>
                    <th className="px-4 py-3 font-bold">Gateway Order</th>
                    <th className="px-4 py-3 font-bold">Captured At</th>
                    <th className="px-4 py-3 font-bold">Method</th>
                    <th className="px-4 py-3 font-bold">Amount (₹)</th>
                    <th className="px-5 py-3 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e5e4]">
                  {ledger.payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-[#1c1917]">
                        {p.razorpay_payment_id || p.id.slice(0, 12)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-[#57534e]">
                        {p.razorpay_order_id || p.order_id || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-[#57534e]">
                        {new Date(p.captured_at || p.created_at).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-4 py-3.5 uppercase font-bold text-[10px] text-[#FF5200]">
                        {p.payment_method}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-black text-sm text-[#269B62] tabular-nums">
                        ₹{(p.amount / 100).toFixed(2)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#269B62]">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{p.status}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : visibleOrders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center space-y-2">
          <Receipt className="mx-auto h-8 w-8 text-[#78716c]" />
          <p className="text-xs font-semibold text-[#57534e]">No orders found in this view.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((ord) => {
            const isPayLater = ord.payment_method === 'pay_later';
            const isPaid = ord.payment_status === 'paid';
            return (
              <div
                key={ord.id}
                className="rounded-2xl border border-[#e7e5e4] bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7e5e4] pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-black text-[#FF5200]">
                        #{ord.order_number}
                      </span>
                      <span className="rounded-full bg-[#fff1ea] border border-[#FF5200]/25 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#FF5200]">
                        {isPayLater ? 'Pay Later' : ord.payment_method}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                          isPaid
                            ? 'bg-emerald-50 border-emerald-200 text-[#269B62]'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {isPaid ? (isPayLater ? 'Settled' : 'Paid') : 'Unpaid Due'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#57534e] mt-1">
                      Placed: {new Date(ord.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      {ord.pay_later_settled_at && (
                        <span>
                          {' '}• Settled: {new Date(ord.pay_later_settled_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </span>
                      )}
                      {ord.pay_later_settled_via && (
                        <span> ({ord.pay_later_settled_via})</span>
                      )}
                      {!ord.pay_later_settled_via && ord.razorpay_payment_id && (
                        <span> • Gateway Ref: {ord.razorpay_payment_id}</span>
                      )}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="font-mono text-lg font-black text-[#1c1917] tabular-nums">
                      ₹{(ord.total / 100).toFixed(2)}
                    </span>
                    <div className="text-[10px] font-bold uppercase text-[#78716c]">
                      Stage: {ord.order_stage}
                    </div>
                  </div>
                </div>

                {ord.items.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {ord.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between rounded-xl bg-[#fafaf9] border border-[#e7e5e4] px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-[#1c1917] truncate pr-2">
                          {it.quantity}× {it.item_name}
                        </span>
                        <span className="font-mono font-bold text-[#57534e] tabular-nums flex-shrink-0">
                          ₹{(it.line_total / 100).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function TeacherLedgerDetailPage() {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <Suspense
            fallback={
              <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#57534e]">
                <Loader2 className="h-8 w-8 animate-spin text-[#FF5200]" />
                <p className="text-xs font-semibold">Loading teacher ledger...</p>
              </div>
            }
          >
            <TeacherLedgerContent />
          </Suspense>
        </main>
        <Footer />
      </div>
    </div>
  );
}
