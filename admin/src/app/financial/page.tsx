'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import { fetchAndPrintTodaySalesSheet } from '../../lib/thermalReceipt';
import {
  Search,
  Download,
  Printer,
  RefreshCw,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Landmark,
  CheckCircle2,
  Eye,
  X,
  Calendar,
} from 'lucide-react';

interface PaymentOrderItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface PaymentRecord {
  id: string;
  customer_id?: string | null;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone?: string | null;
  account_type?: string | null;
  subtotal_paise?: number;
  subtotal_inr?: string;
  amount_paise: number;
  amount_inr: string;
  currency?: string;
  payment_method: string;
  payment_status: string;
  order_stage: string;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  gateway_status?: string | null;
  gateway_captured_at?: string | null;
  error_code?: string | null;
  error_description?: string | null;
  pay_later_settled_at?: string | null;
  pay_later_settled_via?: string | null;
  created_at: string;
  paid_at?: string | null;
  confirmed_at?: string | null;
  collected_at?: string | null;
  total_items_count?: number;
  items_summary?: string;
  items?: PaymentOrderItem[];
}

interface RevenueSummary {
  total_count: number;
  total_collected_paise: number;
  razorpay_paid_paise: number;
  razorpay_count: number;
  wallet_paid_paise?: number;
  wallet_count?: number;
  pay_later_settled_paise: number;
  pay_later_settled_count: number;
  pay_later_unpaid_paise: number;
  pay_later_unpaid_count: number;
  pay_later_total_paise: number;
}

interface WalletAccountingData {
  range: string;
  unspent_wallet_liability: {
    total_paise: number;
    active_wallets_count: number;
    total_wallets_count: number;
  };
  cash_intake: {
    total_paise: number;
    store_cash_paise: number;
    store_cash_count: number;
    online_razorpay_paise: number;
    online_friend_paise: number;
    online_self_paise: number;
    online_razorpay_count: number;
    estimated_gateway_fee_paise: number;
  };
  realized_food_sales: {
    total_paise: number;
    direct_razorpay_paise: number;
    direct_razorpay_count: number;
    wallet_orders_paise: number;
    wallet_orders_count: number;
    pay_later_settled_paise: number;
    pay_later_unpaid_paise: number;
  };
  refunded_to_wallet_paise: number;
  refunded_count: number;
  recent_transactions: Array<{
    id: string;
    wallet_user_id: string;
    wallet_user_name: string;
    actor_name: string | null;
    entry_type: string;
    direction: 'credit' | 'debit';
    amount_paise: number;
    balance_after_paise: number;
    source_channel: string;
    reference_code: string | null;
    note: string | null;
    created_at: string;
  }>;
}

interface WalletRechargeRow {
  id: string;
  wallet_user_id: string;
  student_name: string;
  student_email: string | null;
  entry_type: string;
  source_channel: string;
  amount_paise: number;
  balance_after_paise: number;
  actor_name: string | null;
  razorpay_payment_id: string | null;
  note: string | null;
  created_at: string;
}

interface WalletRechargeSummary {
  total_count: number;
  store_cash_paise: number;
  online_topup_paise: number;
  total_recharged_paise: number;
}

interface PayLaterFinancialLog {
  id: string;
  order_number: string;
  customer_id: string;
  teacher_name: string;
  teacher_email?: string;
  amount_paise: number;
  amount_inr: string;
  payment_status: string;
  is_settled: boolean;
  created_at: string;
  settled_at?: string | null;
}

interface RazorpayPaymentRecord {
  id: string;
  order_id: string | null;
  order_number: string | null;
  payment_purpose?: string;
  amount: number;
  amount_refunded?: number;
  net_captured_paise?: number;
  amount_inr: string;
  currency: string;
  status: string;
  method: string;
  vpa: string | null;
  bank: string | null;
  wallet: string | null;
  email: string | null;
  contact: string | null;
  customer_name: string;
  description: string | null;
  error_description?: string | null;
  fee: number;
  fee_inr: string;
  tax: number;
  created_at: string;
  captured: boolean;
}

interface SettlementRecord {
  id: string;
  amount: number;
  amount_inr: string;
  status: string;
  fees: number;
  fees_inr: string;
  tax: number;
  tax_inr: string;
  utr?: string | null;
  created_at: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function AdminFinancialPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canAccessDashboard, role } = useAdminAuth();

  const [activeTab, setActiveTab] = useState<'razorpay' | 'database' | 'wallet' | 'settlement' | 'pay_later'>('razorpay');
  const [razorpayRange, setRazorpayRange] = useState<'today' | 'all'>('today');
  const [razorpayPayments, setRazorpayPayments] = useState<RazorpayPaymentRecord[]>([]);
  const [razorpayLoading, setRazorpayLoading] = useState(false);
  const [razorpayTotalCapturedPaise, setRazorpayTotalCapturedPaise] = useState<number>(0);

  const [walletAccounting, setWalletAccounting] = useState<WalletAccountingData | null>(null);
  const [walletAccountingLoading, setWalletAccountingLoading] = useState(false);
  const [walletRange, setWalletRange] = useState<'today' | '7d' | '30d' | 'all' | 'custom'>('all');
  const [walletFromDate, setWalletFromDate] = useState<string>('');
  const [walletToDate, setWalletToDate] = useState<string>('');
  const [rechargeDate, setRechargeDate] = useState<string>(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [rechargeSource, setRechargeSource] = useState<'all' | 'store_cash' | 'online'>('all');
  const [rechargeSearch, setRechargeSearch] = useState<string>('');
  const [rechargeRows, setRechargeRows] = useState<WalletRechargeRow[]>([]);
  const [rechargeSummary, setRechargeSummary] = useState<WalletRechargeSummary | null>(null);
  const [loadingRecharges, setLoadingRecharges] = useState(false);

  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [settlementsLoading, setSettlementsLoading] = useState(false);
  const [settlementsTotalPaise, setSettlementsTotalPaise] = useState<number>(0);

  const [payLaterLogs, setPayLaterLogs] = useState<PayLaterFinancialLog[]>([]);
  const [payLaterLoading, setPayLaterLoading] = useState(false);

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [dbSummary, setDbSummary] = useState<RevenueSummary | null>(null);
  const [dbRange, setDbRange] = useState<'today' | '7d' | '30d' | 'all' | 'custom'>('all');
  const [dbFromDate, setDbFromDate] = useState<string>('');
  const [dbToDate, setDbToDate] = useState<string>('');
  const [dbMethodFilter, setDbMethodFilter] = useState<'all' | 'razorpay' | 'wallet' | 'pay_later'>('all');
  const [dbStatusFilter, setDbStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [dbHasMore, setDbHasMore] = useState(false);
  const [dbTotalCount, setDbTotalCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [inspectingRecord, setInspectingRecord] = useState<PaymentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedDbSearch, setDebouncedDbSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [printingSheet, setPrintingSheet] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const dbOffsetRef = useRef(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'database') {
        setActiveTab('database');
      } else if (tabParam === 'wallet') {
        setActiveTab('wallet');
      } else if (tabParam === 'settlement') {
        setActiveTab('settlement');
      } else if (tabParam === 'pay_later') {
        setActiveTab('pay_later');
      } else {
        setActiveTab('razorpay');
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canAccessDashboard) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canAccessDashboard, role, authLoading, router]);

  const loadRazorpayPayments = async (range: 'today' | 'all' = razorpayRange) => {
    if (!session?.access_token) return;

    setRazorpayLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/razorpay-payments?range=${range}&t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to fetch Razorpay gateway payments');
      }

      setRazorpayPayments(body.data?.items || []);
      setRazorpayTotalCapturedPaise(body.data?.total_captured_paise || 0);
    } catch (err: any) {
      setError(err.message || 'Error loading live Razorpay logs');
    } finally {
      setRazorpayLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedDbSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadDatabasePayments = useCallback(
    async (reset = true) => {
      if (!session?.access_token) return;
      if (dbRange === 'custom' && !dbFromDate) return;

      if (reset) {
        setLoading(true);
        dbOffsetRef.current = 0;
      } else {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }
      setError(null);

      try {
        const nextOffset = reset ? 0 : dbOffsetRef.current;
        const params = new URLSearchParams({
          limit: '20',
          offset: String(nextOffset),
          range: dbRange,
          method: dbMethodFilter,
          status: dbStatusFilter,
          t: String(Date.now()),
        });
        if (dbRange === 'custom' && dbFromDate) {
          params.set('from', dbFromDate);
          params.set('to', dbToDate || dbFromDate);
        }
        if (debouncedDbSearch) {
          params.set('search', debouncedDbSearch);
        }

        const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/payments?${params.toString()}`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: 'no-store',
        });

        const body = await res.json();
        if (!res.ok || !body.success) {
          throw new Error(body.error?.message || 'Failed to fetch financial payments ledger');
        }

        const payload = body.data || {};
        const incoming: PaymentRecord[] = Array.isArray(payload.items) ? payload.items : [];
        const pagination = payload.pagination || {};
        if (payload.summary) {
          setDbSummary(payload.summary);
        }
        setDbTotalCount(Number(pagination.total_count ?? incoming.length));
        setDbHasMore(Boolean(pagination.has_more));

        if (reset) {
          setPayments(incoming);
          dbOffsetRef.current = incoming.length;
        } else {
          setPayments((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            const merged = [...prev, ...incoming.filter((r) => !seen.has(r.id))];
            dbOffsetRef.current = merged.length;
            return merged;
          });
        }
      } catch (err: any) {
        setError(err.message || 'Error loading payments');
      } finally {
        if (reset) {
          setLoading(false);
        } else {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [session?.access_token, dbRange, dbFromDate, dbToDate, dbMethodFilter, dbStatusFilter, debouncedDbSearch]
  );

  const loadSettlements = async () => {
    if (!session?.access_token) return;

    setSettlementsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/razorpay-settlements?count=50&t=${Date.now()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to fetch settlements from Razorpay');
      }

      setSettlements(body.data?.items || []);
      setSettlementsTotalPaise(body.data?.total_settled_paise || 0);
    } catch (err: any) {
      setError(err.message || 'Error loading settlements');
    } finally {
      setSettlementsLoading(false);
    }
  };

  const loadPayLaterFinancialLogs = async () => {
    if (!session?.access_token) return;
    setPayLaterLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/pay-later-logs?limit=200&t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to fetch teachers pay later logs');
      }
      setPayLaterLogs(body.data?.items || []);
    } catch (err: any) {
      setError(err.message || 'Error loading teachers pay later logs');
    } finally {
      setPayLaterLoading(false);
    }
  };

  const loadWalletAccounting = useCallback(async () => {
    if (!session?.access_token) return;
    if (walletRange === 'custom' && !walletFromDate) return;

    setWalletAccountingLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        range: walletRange,
        t: String(Date.now()),
      });
      if (walletRange === 'custom' && walletFromDate) {
        params.set('from', walletFromDate);
        params.set('to', walletToDate || walletFromDate);
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/wallet-accounting?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to load wallet accounting');
      }
      setWalletAccounting(body.data || null);
    } catch (err: any) {
      setError(err.message || 'Error loading wallet accounting');
    } finally {
      setWalletAccountingLoading(false);
    }
  }, [session?.access_token, walletRange, walletFromDate, walletToDate]);

  const loadWalletRecharges = useCallback(async () => {
    if (!session?.access_token) return;
    setLoadingRecharges(true);
    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/wallet/recharges`);
      url.searchParams.set('date', rechargeDate || 'all');
      if (rechargeSource !== 'all') url.searchParams.set('source', rechargeSource);
      if (rechargeSearch.trim()) url.searchParams.set('search', rechargeSearch.trim());
      url.searchParams.set('limit', '150');

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setRechargeRows(Array.isArray(json.data.items) ? json.data.items : []);
        setRechargeSummary({
          total_count: Number(json.data.count || 0),
          store_cash_paise: Number(json.data.store_cash_total_paise || 0),
          online_topup_paise: Number(json.data.online_topup_total_paise || 0),
          total_recharged_paise: Number(json.data.total_intake_paise || 0),
        });
      }
    } catch {
    } finally {
      setLoadingRecharges(false);
    }
  }, [session?.access_token, rechargeDate, rechargeSource, rechargeSearch]);

  useEffect(() => {
    if (adminUser && !isUnauthorized) {
      if (activeTab === 'razorpay') {
        loadRazorpayPayments(razorpayRange);
      } else if (activeTab === 'wallet') {
        loadWalletAccounting();
        loadWalletRecharges();
      } else if (activeTab === 'settlement') {
        loadSettlements();
      } else if (activeTab === 'pay_later') {
        loadPayLaterFinancialLogs();
      } else {
        loadDatabasePayments(true);
      }
    }
  }, [adminUser, isUnauthorized, session?.access_token, activeTab, razorpayRange, loadDatabasePayments, loadWalletAccounting, loadWalletRecharges]);

  useEffect(() => {
    if (activeTab !== 'database' || !dbHasMore || loading) return;
    const target = loadMoreSentinelRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMoreRef.current) {
          loadDatabasePayments(false);
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab, dbHasMore, loading, payments.length, loadDatabasePayments]);

  const handleExportExcel = async () => {
    if (!session?.access_token) return;
    setExporting(true);
    try {
      const exportParams = new URLSearchParams();
      if (dbRange === 'today') exportParams.set('range', 'daily');
      else if (dbRange === '7d') exportParams.set('range', 'weekly');
      else if (dbRange === '30d') exportParams.set('range', 'monthly');
      else if (dbRange === 'custom' && dbFromDate) {
        exportParams.set('range', 'custom');
        exportParams.set('from', dbFromDate);
        exportParams.set('to', dbToDate || dbFromDate);
      } else {
        exportParams.set('range', 'all');
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/admin/reports/export?${exportParams.toString()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `financial_ledger_${dbRange}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'Failed to download Excel report');
    } finally {
      setExporting(false);
    }
  };

  const handlePrintTodaySheet = async () => {
    if (!session?.access_token) return;
    setPrintingSheet(true);
    try {
      await fetchAndPrintTodaySalesSheet(API_BASE_URL || '', session.access_token);
    } catch (err: any) {
      alert(err?.message || "Failed to print today's sales sheet");
    } finally {
      setPrintingSheet(false);
    }
  };

  const filteredRazorpay = razorpayPayments.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.id.toLowerCase().includes(q) ||
      (p.order_number && p.order_number.toLowerCase().includes(q)) ||
      (p.order_id && p.order_id.toLowerCase().includes(q)) ||
      (p.vpa && p.vpa.toLowerCase().includes(q)) ||
      p.customer_name.toLowerCase().includes(q) ||
      (p.email && p.email.toLowerCase().includes(q)) ||
      (p.contact && p.contact.toLowerCase().includes(q)) ||
      (p.status && p.status.toLowerCase().includes(q))
    );
  });

  const filteredRazorpayCapturedPaise = filteredRazorpay.reduce((acc, p) => {
    if (p.net_captured_paise !== undefined) return acc + p.net_captured_paise;
    if (p.status === 'captured') return acc + Math.max(0, p.amount - (p.amount_refunded || 0));
    return acc;
  }, 0);

  const totalCollectedPaise = dbSummary?.total_collected_paise ?? payments.reduce((acc, p) => acc + (p.payment_status === 'paid' ? p.amount_paise : 0), 0);
  const razorpayPaidPaise = dbSummary?.razorpay_paid_paise ?? payments.reduce((acc, p) => acc + (p.payment_method === 'razorpay' && p.payment_status === 'paid' ? p.amount_paise : 0), 0);
  const walletPaidPaise = dbSummary?.wallet_paid_paise ?? payments.reduce((acc, p) => acc + (p.payment_method === 'wallet' && p.payment_status === 'paid' ? p.amount_paise : 0), 0);
  const payLaterSettledPaise = dbSummary?.pay_later_settled_paise ?? payments.reduce((acc, p) => acc + (p.payment_method === 'pay_later' && p.payment_status === 'paid' ? p.amount_paise : 0), 0);
  const payLaterUnpaidPaise = dbSummary?.pay_later_unpaid_paise ?? payments.reduce((acc, p) => acc + (p.payment_method === 'pay_later' && p.payment_status !== 'paid' ? p.amount_paise : 0), 0);

  if (authLoading || !adminUser || isUnauthorized) {
    return <AdminPageSkeleton variant="table" />;
  }

  return (
    <div className="min-h-screen bg-white text-[#252525] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-24 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#EEEEEE] pb-6">
              <div>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F47721] hover:underline mb-2"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Dashboard</span>
                </Link>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-black tracking-tight text-[#252525] sm:text-3xl">
                    Financial Overview
                  </h1>
                </div>
                <p className="mt-1 text-xs text-[#666666]">
                  Transaction logs from payment logs
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    if (activeTab === 'razorpay') {
                      loadRazorpayPayments(razorpayRange);
                    } else if (activeTab === 'wallet') {
                      loadWalletAccounting();
                      loadWalletRecharges();
                    } else if (activeTab === 'settlement') {
                      loadSettlements();
                    } else if (activeTab === 'pay_later') {
                      loadPayLaterFinancialLogs();
                    } else {
                      loadDatabasePayments(true);
                    }
                  }}
                  disabled={loading || razorpayLoading || walletAccountingLoading || loadingRecharges || settlementsLoading || payLaterLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-4 py-2 text-xs font-bold text-[#252525] hover:text-[#F47721] disabled:opacity-50 transition shadow-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#F47721] ${(loading || razorpayLoading || walletAccountingLoading || loadingRecharges || settlementsLoading || payLaterLoading) ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>

                {activeTab === 'database' && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrintTodaySheet}
                      disabled={printingSheet}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-4 py-2 text-xs font-bold text-[#252525] hover:text-[#F47721] disabled:opacity-50 transition shadow-xs"
                    >
                      {printingSheet ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F47721]" />
                      ) : (
                        <Printer className="h-3.5 w-3.5 text-[#F47721]" />
                      )}
                      <span>Print Sheet</span>
                    </button>
                    <button
                      onClick={handleExportExcel}
                      disabled={exporting}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-4 py-2 text-xs font-black text-white shadow-md shadow-[#F47721]/20 disabled:opacity-50 transition"
                    >
                      {exporting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Export (.xlsx)</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 border-b border-[#EEEEEE] pb-3 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('razorpay')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${activeTab === 'razorpay'
                  ? 'bg-[#F47721] text-white shadow-[#F47721]/25'
                  : 'bg-[#FAFAFA] text-[#666666] hover:bg-stone-100 hover:text-[#252525]'
                  }`}
              >
                <span>Razorpay Logs</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${activeTab === 'razorpay' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'}`}>
                  {razorpayPayments.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('database')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${activeTab === 'database'
                  ? 'bg-[#F47721] text-white shadow-[#F47721]/25'
                  : 'bg-[#FAFAFA] text-[#666666] hover:bg-stone-100 hover:text-[#252525]'
                  }`}
              >
                <span>Total Revenue</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${activeTab === 'database' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'}`}>
                  {dbTotalCount || payments.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${activeTab === 'wallet'
                  ? 'bg-[#F47721] text-white shadow-[#F47721]/25'
                  : 'bg-[#FAFAFA] text-[#666666] hover:bg-stone-100 hover:text-[#252525]'
                  }`}
              >
                <span>Wallet Accounting</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settlement')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${activeTab === 'settlement'
                  ? 'bg-[#F47721] text-white shadow-[#F47721]/25'
                  : 'bg-[#FAFAFA] text-[#666666] hover:bg-stone-100 hover:text-[#252525]'
                  }`}
              >
                <span>Bank Settlements</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${activeTab === 'settlement' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'}`}>
                  {settlements.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('pay_later')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition shadow-xs whitespace-nowrap ${activeTab === 'pay_later'
                  ? 'bg-[#F47721] text-white shadow-[#F47721]/25'
                  : 'bg-[#FAFAFA] text-[#666666] hover:bg-stone-100 hover:text-[#252525]'
                  }`}
              >
                <span>Teachers Pay Later</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${activeTab === 'pay_later' ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'}`}>
                  {payLaterLogs.length}
                </span>
              </button>
            </div>

            {activeTab === 'razorpay' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAFAFA] border border-[#EEEEEE] p-3.5 rounded-2xl sm:rounded-full">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#666666]">Filter Range:</span>
                    <button
                      type="button"
                      onClick={() => setRazorpayRange('today')}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${razorpayRange === 'today'
                        ? 'bg-[#F47721] text-white shadow-xs'
                        : 'bg-white border border-[#EEEEEE] text-[#666666] hover:text-[#252525]'
                        }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setRazorpayRange('all')}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${razorpayRange === 'all'
                        ? 'bg-[#F47721] text-white shadow-xs'
                        : 'bg-white border border-[#EEEEEE] text-[#666666] hover:text-[#252525]'
                        }`}
                    >
                      All
                    </button>

                  </div>
                  <div className="relative flex-1 max-w-md">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by Payment ID"
                      className="w-full rounded-full bg-white border border-[#EEEEEE] hover:border-gray-300 pl-4 pr-9 py-2.5 text-xs font-medium text-[#252525] placeholder:text-[#888888] focus:outline-none focus:border-[#F47721] focus:ring-2 focus:ring-[#F47721]/20 transition-all"
                    />
                    <Search className="absolute right-3.5 top-3 h-3.5 w-3.5 text-[#888888]" />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-emerald-800 tracking-wide uppercase">
                      Total Received (Net Captured)
                    </span>
                    <div className="mt-2 text-2xl font-black text-emerald-800 font-mono">
                      ₹{((searchQuery.trim() ? filteredRazorpayCapturedPaise : razorpayTotalCapturedPaise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-[#FAFAFA] border border-[#EEEEEE] p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-[#666666] tracking-wide uppercase">
                      Successful Transactions
                    </span>
                    <div className="mt-2 text-2xl font-black text-[#252525] font-mono">
                      {filteredRazorpay.filter((p) => p.status === 'captured').length}
                    </div>
                  </div>

                </div>

                <div className="flex items-center gap-3">

                </div>

                {razorpayLoading ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#666666]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                    <p className="text-xs font-semibold">Loading...</p>
                  </div>
                ) : filteredRazorpay.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-12 text-center">
                    <h3 className="mt-3 text-sm font-bold text-[#252525]">No Payments Found</h3>
                    <p className="mt-1 text-xs text-[#666666]">
                      {searchQuery ? 'Try matching another query or clear the filter.' : 'Live payments completed via Razorpay will appear here instantly.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#252525]">
                        <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                          <tr>
                            <th className="px-6 py-3.5 font-bold">Razorpay Payment ID</th>
                            <th className="px-6 py-3.5 font-bold">Payer / Contact</th>
                            <th className="px-6 py-3.5 font-bold">Date & Time (IST)</th>
                            <th className="px-6 py-3.5 font-bold">Method</th>
                            <th className="px-6 py-3.5 font-bold">Gross Amount (₹)</th>
                            <th className="px-6 py-3.5 font-bold">Gateway Fee (₹)</th>
                            <th className="px-6 py-3.5 font-bold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEEEEE] font-medium">
                          {filteredRazorpay.map((p) => {
                            const d = new Date(p.created_at);
                            const dateFormatted = d.toLocaleDateString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            });
                            const timeFormatted = d.toLocaleTimeString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            });

                            return (
                              <tr key={p.id} className="hover:bg-[#FFF7F0]/30 transition-colors">
                                <td className="px-6 py-4 font-mono font-bold text-[#252525]">
                                  <div>{p.id}</div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    {p.order_number && (
                                      <span className="text-[10px] font-mono text-[#888888]">#{p.order_number}</span>
                                    )}
                                    {p.payment_purpose === 'pay_later_settlement' && (
                                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 border border-indigo-200">
                                        Pay Later Settlement
                                      </span>
                                    )}
                                    {p.payment_purpose === 'wallet_recharge' && (
                                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-[#269B62] border border-emerald-200">
                                        Wallet Recharge
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-6 py-4">
                                  <div className="font-bold text-[#252525]">{p.customer_name}</div>
                                  {p.contact && (
                                    <div className="text-[10px] text-[#666666] font-mono">{p.contact}</div>
                                  )}
                                  {p.email && (
                                    <div className="text-[10px] text-[#888888]">{p.email}</div>
                                  )}
                                </td>
                                <td className="px-6 py-4 text-[#666666]">
                                  <div className="font-semibold text-[#252525]">{dateFormatted}</div>
                                  <div className="text-[10px]">{timeFormatted}</div>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="inline-block uppercase text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                    {p.vpa ? `UPI: ${p.vpa}` : (p.method || 'Razorpay').toUpperCase()}
                                  </span>
                                </td>
                                <td className="px-6 py-4 font-mono text-sm font-extrabold text-[#269B62] tabular-nums">
                                  <div>₹{p.amount_inr}</div>
                                  {Boolean(p.amount_refunded && p.amount_refunded > 0) && (
                                    <div className="text-[10px] font-semibold text-purple-700">
                                      Refunded ₹{((p.amount_refunded || 0) / 100).toFixed(2)}
                                    </div>
                                  )}
                                </td>
                                <td className="px-6 py-4 font-mono text-xs text-[#888888] tabular-nums">
                                  ₹{p.fee_inr}
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${p.status === 'captured'
                                      ? 'bg-green-50 text-[#269B62] border border-green-200'
                                      : p.status === 'authorized'
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                      }`}
                                  >
                                    {p.status}
                                  </span>
                                  {p.status === 'failed' && p.error_description && (
                                    <div className="mt-1 text-[10px] text-rose-600 max-w-[180px] ml-auto truncate" title={p.error_description}>
                                      {p.error_description}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'database' && (
              <div className="space-y-6">
                <div className="rounded-2xl bg-[#FAFAFA] border border-[#EEEEEE] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#666666] mr-1">
                        <Calendar className="h-3.5 w-3.5 text-[#F47721]" />
                        <span>Date Filter:</span>
                      </span>
                      {(
                        [
                          { key: 'today', label: 'Today' },
                          { key: '7d', label: '7 Days' },
                          { key: '30d', label: '30 Days' },
                          { key: 'all', label: 'All Time' },
                          { key: 'custom', label: 'Custom Date' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setDbRange(opt.key);
                            if (opt.key === 'custom' && !dbFromDate) {
                              const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
                              setDbFromDate(todayIst);
                              setDbToDate(todayIst);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                            dbRange === opt.key
                              ? 'bg-[#F47721] text-white shadow-xs'
                              : 'bg-white border border-[#EEEEEE] text-[#666666] hover:text-[#252525]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={dbMethodFilter}
                        onChange={(e) => setDbMethodFilter(e.target.value as 'all' | 'razorpay' | 'wallet' | 'pay_later')}
                        className="rounded-xl bg-white border border-[#EEEEEE] px-3 py-2 text-xs font-semibold text-[#252525] focus:outline-none focus:border-[#F47721]"
                      >
                        <option value="all">All Methods</option>
                        <option value="razorpay">Razorpay / UPI</option>
                        <option value="wallet">Cafeteria Wallet</option>
                        <option value="pay_later">Faculty Pay Later</option>
                      </select>

                      <select
                        value={dbStatusFilter}
                        onChange={(e) => setDbStatusFilter(e.target.value as 'all' | 'paid' | 'unpaid')}
                        className="rounded-xl bg-white border border-[#EEEEEE] px-3 py-2 text-xs font-semibold text-[#252525] focus:outline-none focus:border-[#F47721]"
                      >
                        <option value="all">All Statuses</option>
                        <option value="paid">Paid</option>
                        <option value="unpaid">Unpaid Due</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {dbRange === 'custom' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5 bg-white border border-[#EEEEEE] rounded-xl px-3 py-1.5">
                          <span className="text-[10px] font-bold uppercase text-[#888888]">From</span>
                          <input
                            type="date"
                            value={dbFromDate}
                            onChange={(e) => {
                              setDbFromDate(e.target.value);
                              if (!dbToDate || e.target.value > dbToDate) {
                                setDbToDate(e.target.value);
                              }
                            }}
                            className="text-xs font-semibold text-[#252525] bg-transparent focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 bg-white border border-[#EEEEEE] rounded-xl px-3 py-1.5">
                          <span className="text-[10px] font-bold uppercase text-[#888888]">To</span>
                          <input
                            type="date"
                            value={dbToDate || dbFromDate}
                            min={dbFromDate || undefined}
                            onChange={(e) => setDbToDate(e.target.value)}
                            className="text-xs font-semibold text-[#252525] bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-[#666666]">
                        Showing <span className="font-bold text-[#252525]">{payments.length}</span> of{' '}
                        <span className="font-bold text-[#F47721]">{dbTotalCount}</span> matching records (20 per batch)
                      </div>
                    )}

                    <div className="relative flex-1 max-w-md">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search Order #, Customer, Email, Items, or Razorpay ID..."
                        className="w-full rounded-xl bg-white border border-[#EEEEEE] hover:border-gray-300 pl-4 pr-9 py-2.5 text-xs font-medium text-[#252525] placeholder:text-[#888888] focus:outline-none focus:border-[#F47721] focus:ring-2 focus:ring-[#F47721]/20 transition-all"
                      />
                      <Search className="absolute right-3.5 top-3 h-3.5 w-3.5 text-[#888888]" />
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl bg-[#FAFAFA] border border-[#EEEEEE] p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-[#666666] tracking-wide uppercase">
                      Realized Food Sales (Paid)
                    </span>
                    <div className="mt-2 text-2xl font-black text-[#252525] font-mono">
                      ₹{(totalCollectedPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-[#666666]">
                      {(dbSummary?.razorpay_count || 0) + (dbSummary?.wallet_count || 0) + (dbSummary?.pay_later_settled_count || 0)} paid food orders
                    </p>
                  </div>

                  <div className="rounded-2xl bg-orange-50/50 border border-orange-200/80 p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-[#F47721] tracking-wide uppercase">
                      Direct Razorpay Sales
                    </span>
                    <div className="mt-2 text-2xl font-black text-[#F47721] font-mono">
                      ₹{(razorpayPaidPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-[#F47721]/80">
                      {dbSummary?.razorpay_count || 0} direct food orders
                    </p>
                  </div>

                  <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-[#269B62] tracking-wide uppercase">
                      Wallet Food Sales
                    </span>
                    <div className="mt-2 text-2xl font-black text-[#269B62] font-mono">
                      ₹{(walletPaidPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-[#269B62]/80">
                      {dbSummary?.wallet_count || 0} wallet food orders
                    </p>
                  </div>

                  <div className="rounded-2xl bg-amber-50/50 border border-amber-200/80 p-5 shadow-xs">
                    <span className="text-[11px] font-bold text-amber-800 tracking-wide uppercase">
                      Faculty Pay Later
                    </span>
                    <div className="mt-2 text-2xl font-black text-amber-900 font-mono">
                      ₹{((payLaterSettledPaise + payLaterUnpaidPaise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <p className="mt-1 text-[11px] font-semibold text-amber-800/80">
                      Settled: ₹{(payLaterSettledPaise / 100).toFixed(2)} &bull; Due: ₹{(payLaterUnpaidPaise / 100).toFixed(2)}
                    </p>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#D94A43]">
                    <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {loading ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#666666]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                    <p className="text-xs font-semibold">Fetching payment records from database...</p>
                  </div>
                ) : payments.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-12 text-center">
                    <h3 className="mt-3 text-sm font-bold text-[#252525]">No Database Orders Found</h3>
                    <p className="mt-1 text-xs text-[#666666]">
                      {searchQuery || dbRange !== 'all'
                        ? 'Try widening the date range or clearing the search filter.'
                        : 'Completed orders will be recorded here.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#252525]">
                        <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                          <tr>
                            <th className="px-5 py-3.5 font-bold">Order &amp; Items</th>
                            <th className="px-5 py-3.5 font-bold">Customer</th>
                            <th className="px-5 py-3.5 font-bold">Date &amp; Time (IST)</th>
                            <th className="px-5 py-3.5 font-bold">Method &amp; Stage</th>
                            <th className="px-5 py-3.5 font-bold">Gateway Refs</th>
                            <th className="px-5 py-3.5 font-bold">Amount (₹)</th>
                            <th className="px-5 py-3.5 font-bold">Status</th>
                            <th className="px-5 py-3.5 font-bold text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEEEEE] font-medium">
                          {payments.map((p) => {
                            const d = new Date(p.paid_at || p.created_at);
                            const dateFormatted = d.toLocaleDateString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            });
                            const timeFormatted = d.toLocaleTimeString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            });

                            const canRedirectTeacher = Boolean(
                              p.customer_id && (p.payment_method === 'pay_later' || p.account_type === 'staff_t')
                            );

                            return (
                              <tr
                                key={p.id}
                                onClick={() => {
                                  if (canRedirectTeacher && p.customer_id) {
                                    router.push(`/staff-requests/teacher/?id=${p.customer_id}`);
                                  }
                                }}
                                className={`hover:bg-[#FFF7F0]/30 transition-colors align-top ${
                                  canRedirectTeacher ? 'cursor-pointer' : ''
                                }`}
                              >
                                <td className="px-5 py-4">
                                  <div className="font-mono font-bold text-[#252525]">#{p.order_number}</div>
                                  {p.items_summary ? (
                                    <div className="text-[10px] text-[#666666] mt-0.5 max-w-[210px] line-clamp-2">
                                      {p.items_summary}
                                    </div>
                                  ) : (
                                    <div className="text-[10px] text-[#888888] mt-0.5">
                                      {p.total_items_count || 0} items
                                    </div>
                                  )}
                                </td>
                                <td className="px-5 py-4">
                                  <div className="font-bold text-[#252525] flex items-center gap-1.5">
                                    <span>{p.customer_name}</span>
                                    {p.account_type === 'staff_t' && (
                                      <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                                        Faculty
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-[#666666]">{p.customer_email}</div>
                                  {p.customer_phone && (
                                    <div className="text-[10px] text-[#888888] font-mono">{p.customer_phone}</div>
                                  )}
                                </td>
                                <td className="px-5 py-4 text-[#666666] whitespace-nowrap">
                                  <div className="font-semibold text-[#252525]">{dateFormatted}</div>
                                  <div className="text-[10px]">{timeFormatted}</div>
                                  {p.pay_later_settled_at && (
                                    <div className="text-[10px] text-[#269B62] mt-0.5">
                                      Settled:{' '}
                                      {new Date(p.pay_later_settled_at).toLocaleDateString('en-IN', {
                                        timeZone: 'Asia/Kolkata',
                                        day: 'numeric',
                                        month: 'short',
                                      })}
                                    </div>
                                  )}
                                </td>
                                <td className="px-5 py-4">
                                  <span className="inline-block uppercase text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF7F0] text-[#F47721] border border-[#F47721]/30">
                                    {p.payment_method === 'razorpay'
                                      ? 'Razorpay / UPI'
                                      : p.payment_method === 'wallet'
                                        ? 'Wallet'
                                        : p.payment_method === 'pay_later'
                                          ? 'Pay Later'
                                          : p.payment_method}
                                  </span>
                                  <div className="text-[10px] text-[#888888] mt-1 font-semibold">
                                    {p.order_stage === 'COLLECTED' ? 'Collected' : 'Order Placed'}
                                  </div>
                                </td>
                                <td className="px-5 py-4 font-mono text-[10px] text-[#666666]">
                                  <div>{p.razorpay_payment_id || '—'}</div>
                                  {p.razorpay_order_id && (
                                    <div className="text-[#888888] mt-0.5">{p.razorpay_order_id}</div>
                                  )}
                                  {p.pay_later_settled_via && (
                                    <div className="text-indigo-700 mt-0.5 truncate max-w-[150px]">
                                      via {p.pay_later_settled_via}
                                    </div>
                                  )}
                                </td>
                                <td className="px-5 py-4 font-mono text-sm font-extrabold text-[#269B62] tabular-nums whitespace-nowrap">
                                  ₹{p.amount_inr}
                                </td>
                                <td className="px-5 py-4">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                      p.payment_status === 'paid'
                                        ? 'bg-green-50 text-[#269B62] border border-green-200'
                                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {p.payment_status}
                                  </span>
                                </td>
                                <td className="px-5 py-4 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectingRecord(p);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#EEEEEE] bg-[#FAFAFA] px-2.5 py-1.5 text-[11px] font-bold text-[#F47721] hover:bg-[#FFF7F0] transition"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>View</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div
                      ref={loadMoreSentinelRef}
                      className="border-t border-[#EEEEEE] bg-[#FAFAFA] px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#666666]"
                    >
                      <span className="font-semibold">
                        Loaded <span className="font-bold text-[#252525]">{payments.length}</span> of{' '}
                        <span className="font-bold text-[#252525]">{dbTotalCount}</span> payment records
                      </span>

                      {loadingMore ? (
                        <div className="inline-flex items-center gap-2 font-bold text-[#F47721]">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Loading more payments...</span>
                        </div>
                      ) : dbHasMore ? (
                        <button
                          type="button"
                          onClick={() => loadDatabasePayments(false)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-4 py-1.5 text-xs font-bold text-[#F47721] transition shadow-2xs"
                        >
                          <span>Load Next 20</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-[#269B62]">
                          All {dbTotalCount} records loaded
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {inspectingRecord && (
                  <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
                    onClick={() => setInspectingRecord(null)}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-full max-w-xl rounded-3xl bg-white border border-[#EEEEEE] shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
                    >
                      <div className="flex items-center justify-between border-b border-[#EEEEEE] px-6 py-4 bg-[#FAFAFA]">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#F47721]">
                            Full Payment Details
                          </span>
                          <h3 className="text-base font-black text-[#252525] font-mono">
                            #{inspectingRecord.order_number}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectingRecord(null)}
                          className="rounded-full p-1.5 text-[#666666] hover:bg-gray-200/70 transition"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="p-6 space-y-5 overflow-y-auto text-xs">
                        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-4">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#888888]">Customer</span>
                            <p className="font-bold text-[#252525] mt-0.5">{inspectingRecord.customer_name}</p>
                            <p className="text-[11px] text-[#666666]">{inspectingRecord.customer_email}</p>
                            {inspectingRecord.customer_phone && (
                              <p className="text-[11px] font-mono text-[#666666]">{inspectingRecord.customer_phone}</p>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-bold uppercase text-[#888888]">Total Amount</span>
                            <p className="text-xl font-black font-mono text-[#269B62] mt-0.5">
                              ₹{inspectingRecord.amount_inr}
                            </p>
                            <p className="text-[11px] font-bold uppercase text-[#F47721]">
                              {inspectingRecord.payment_method} &bull; {inspectingRecord.payment_status}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 rounded-2xl border border-[#EEEEEE] p-4">
                          <h4 className="text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                            Gateway &amp; Audit References
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                            <div>
                              <span className="text-[#888888] block">Razorpay Payment ID</span>
                              <span className="font-mono font-bold text-[#252525]">
                                {inspectingRecord.razorpay_payment_id || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#888888] block">Razorpay Order ID</span>
                              <span className="font-mono font-bold text-[#252525]">
                                {inspectingRecord.razorpay_order_id || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#888888] block">Gateway Status</span>
                              <span className="font-bold uppercase text-[#252525]">
                                {inspectingRecord.gateway_status || inspectingRecord.payment_status}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#888888] block">Order Stage</span>
                              <span className="font-bold text-[#252525]">
                                {inspectingRecord.order_stage}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#888888] block">Created (IST)</span>
                              <span className="font-semibold text-[#252525]">
                                {new Date(inspectingRecord.created_at).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#888888] block">Paid / Captured (IST)</span>
                              <span className="font-semibold text-[#252525]">
                                {inspectingRecord.paid_at || inspectingRecord.gateway_captured_at
                                  ? new Date(
                                      inspectingRecord.paid_at || inspectingRecord.gateway_captured_at || ''
                                    ).toLocaleString('en-IN', {
                                      timeZone: 'Asia/Kolkata',
                                      dateStyle: 'medium',
                                      timeStyle: 'short',
                                    })
                                  : 'Pending'}
                              </span>
                            </div>
                            {inspectingRecord.pay_later_settled_via && (
                              <div className="sm:col-span-2">
                                <span className="text-[#888888] block">Settlement Reference</span>
                                <span className="font-mono font-bold text-indigo-700">
                                  {inspectingRecord.pay_later_settled_via}
                                </span>
                              </div>
                            )}
                            {inspectingRecord.error_description && (
                              <div className="sm:col-span-2">
                                <span className="text-[#888888] block">Gateway Error</span>
                                <span className="font-semibold text-[#D94A43]">
                                  {inspectingRecord.error_description}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {inspectingRecord.items && inspectingRecord.items.length > 0 && (
                          <div className="space-y-2 rounded-2xl border border-[#EEEEEE] p-4">
                            <h4 className="text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                              Ordered Items ({inspectingRecord.total_items_count || inspectingRecord.items.length})
                            </h4>
                            <div className="divide-y divide-[#EEEEEE]">
                              {inspectingRecord.items.map((item) => (
                                <div key={item.id} className="py-2 flex items-center justify-between">
                                  <div>
                                    <span className="font-bold text-[#252525]">{item.quantity}x </span>
                                    <span className="text-[#252525]">{item.item_name}</span>
                                    <span className="text-[10px] text-[#888888] ml-1.5">
                                      (@ ₹{(item.unit_price / 100).toFixed(2)})
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-[#252525]">
                                    ₹{(item.line_total / 100).toFixed(2)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-[#EEEEEE] px-6 py-4 bg-[#FAFAFA] flex items-center justify-between">
                        <Link
                          href={`/orders/receipt/?id=${inspectingRecord.id}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#F47721] hover:bg-[#E06310] px-4 py-2 text-xs font-bold text-white transition"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Open Receipt</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setInspectingRecord(null)}
                          className="rounded-full border border-[#EEEEEE] bg-white px-4 py-2 text-xs font-bold text-[#666666] hover:text-[#252525] transition"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'wallet' && (
              <div className="space-y-6">
                <div className="rounded-2xl bg-[#FAFAFA] border border-[#EEEEEE] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#666666] mr-1">
                      <Calendar className="h-3.5 w-3.5 text-[#F47721]" />
                      <span>Accounting Period:</span>
                    </span>
                    {(
                      [
                        { key: 'today', label: 'Today' },
                        { key: '7d', label: '7 Days' },
                        { key: '30d', label: '30 Days' },
                        { key: 'all', label: 'All Time' },
                        { key: 'custom', label: 'Custom Date' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setWalletRange(opt.key);
                          if (opt.key === 'custom' && !walletFromDate) {
                            const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
                            setWalletFromDate(todayIst);
                            setWalletToDate(todayIst);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                          walletRange === opt.key
                            ? 'bg-[#F47721] text-white shadow-xs'
                            : 'bg-white border border-[#EEEEEE] text-[#666666] hover:text-[#252525]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {walletRange === 'custom' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={walletFromDate}
                        onChange={(e) => {
                          setWalletFromDate(e.target.value);
                          if (!walletToDate || e.target.value > walletToDate) {
                            setWalletToDate(e.target.value);
                          }
                        }}
                        className="rounded-xl border border-[#EEEEEE] bg-white px-3 py-1.5 text-xs font-semibold text-[#252525]"
                      />
                      <span className="text-xs text-[#888888]">to</span>
                      <input
                        type="date"
                        value={walletToDate || walletFromDate}
                        min={walletFromDate || undefined}
                        onChange={(e) => setWalletToDate(e.target.value)}
                        className="rounded-xl border border-[#EEEEEE] bg-white px-3 py-1.5 text-xs font-semibold text-[#252525]"
                      />
                    </div>
                  )}
                </div>

                {walletAccountingLoading ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#666666]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                    <p className="text-xs font-semibold">Reconciling closed-loop wallet ledger...</p>
                  </div>
                ) : walletAccounting ? (
                  <>
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                          1. Unspent Wallet Liability
                        </span>
                        <div className="text-2xl font-black font-mono text-amber-900">
                          ₹{(walletAccounting.unspent_wallet_liability.total_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <p className="text-[11px] text-amber-800/90 font-semibold">
                          Current sum across {walletAccounting.unspent_wallet_liability.active_wallets_count} funded wallet(s) (non-withdrawable prepaid credit)
                        </p>
                      </div>

                      <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5 shadow-xs space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                          2. Cash Intake (Top-ups)
                        </span>
                        <div className="text-2xl font-black font-mono text-blue-900">
                          ₹{(walletAccounting.cash_intake.total_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[11px] text-blue-800 font-semibold space-y-0.5">
                          <p>
                            Offline Store Cash: ₹{(walletAccounting.cash_intake.store_cash_paise / 100).toFixed(2)} ({walletAccounting.cash_intake.store_cash_count})
                          </p>
                          <p>
                            Online Razorpay Top-ups: ₹{(walletAccounting.cash_intake.online_razorpay_paise / 100).toFixed(2)} ({walletAccounting.cash_intake.online_razorpay_count})
                          </p>
                          <p className="text-[10px] text-blue-700/80">
                            Est. gateway fee (~2%+GST): ₹{(walletAccounting.cash_intake.estimated_gateway_fee_paise / 100).toFixed(2)}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#269B62]">
                          3. Realized Food Sales
                        </span>
                        <div className="text-2xl font-black font-mono text-[#269B62]">
                          ₹{(walletAccounting.realized_food_sales.total_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                        <div className="text-[11px] text-emerald-900 font-semibold space-y-0.5">
                          <p>
                            Direct Razorpay Orders: ₹{(walletAccounting.realized_food_sales.direct_razorpay_paise / 100).toFixed(2)} ({walletAccounting.realized_food_sales.direct_razorpay_count})
                          </p>
                          <p>
                            Wallet Orders: ₹{(walletAccounting.realized_food_sales.wallet_orders_paise / 100).toFixed(2)} ({walletAccounting.realized_food_sales.wallet_orders_count})
                          </p>
                          <p className="text-[10px] text-emerald-800/80">
                            Order Refunds to Wallet: ₹{(walletAccounting.refunded_to_wallet_paise / 100).toFixed(2)} ({walletAccounting.refunded_count})
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-3xl border border-[#EEEEEE] bg-white p-5 sm:p-6 shadow-xs space-y-5">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#EEEEEE] pb-4">
                        <div>
                          <h3 className="text-base font-black text-[#252525]">Wallet Recharge Ledger</h3>
                          <p className="text-xs text-[#666666]">
                            Filter store cash counter credits and online top-ups by IST date
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            value={rechargeDate === 'all' ? '' : rechargeDate}
                            onChange={(e) => setRechargeDate(e.target.value || 'all')}
                            className="rounded-full border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setRechargeDate(rechargeDate === 'all' ? new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10) : 'all')}
                            className={`rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                              rechargeDate === 'all'
                                ? 'border-[#F47721] bg-[#FFF7F0] text-[#F47721]'
                                : 'border-[#EEEEEE] bg-[#FAFAFA] text-[#666666] hover:text-[#252525]'
                            }`}
                          >
                            All Dates
                          </button>
                          <select
                            value={rechargeSource}
                            onChange={(e) => setRechargeSource(e.target.value as 'all' | 'store_cash' | 'online')}
                            className="rounded-full border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-[#252525] focus:border-[#F47721] focus:outline-none"
                          >
                            <option value="all">All Sources</option>
                            <option value="store_cash">Store Cash</option>
                            <option value="online">Online Top-ups</option>
                          </select>
                          <div className="relative flex-1 min-w-[180px]">
                            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#888888]" />
                            <input
                              type="text"
                              value={rechargeSearch}
                              onChange={(e) => setRechargeSearch(e.target.value)}
                              placeholder="Student, operator or payment ID..."
                              className="w-full rounded-full border border-[#EEEEEE] bg-[#FAFAFA] pl-8 pr-3.5 py-1.5 text-xs text-[#252525] focus:border-[#F47721] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      {rechargeSummary && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                            <span className="text-[10px] font-bold uppercase text-[#666666]">Recharges</span>
                            <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                              {rechargeSummary.total_count}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                            <span className="text-[10px] font-bold uppercase text-[#666666]">Store Cash</span>
                            <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                              ₹{(rechargeSummary.store_cash_paise / 100).toFixed(2)}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5">
                            <span className="text-[10px] font-bold uppercase text-[#666666]">Online Top-ups</span>
                            <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                              ₹{(rechargeSummary.online_topup_paise / 100).toFixed(2)}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-[#F47721]/25 bg-[#FFF7F0] p-3.5">
                            <span className="text-[10px] font-bold uppercase text-[#F47721]">Total Credited</span>
                            <p className="mt-1 font-mono text-lg font-black text-[#252525] tabular-nums">
                              ₹{(rechargeSummary.total_recharged_paise / 100).toFixed(2)}
                            </p>
                          </div>
                        </div>
                      )}

                      {loadingRecharges ? (
                        <div className="py-10 flex justify-center">
                          <Loader2 className="h-6 w-6 animate-spin text-[#F47721]" />
                        </div>
                      ) : rechargeRows.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[#666666]">
                          No wallet recharges matched the selected filters.
                        </p>
                      ) : (
                        <>
                          <div className="hidden sm:block overflow-x-auto">
                            <table className="w-full text-left text-xs text-[#252525]">
                              <thead>
                                <tr className="border-b border-[#EEEEEE] bg-[#FAFAFA] text-[10px] font-bold uppercase tracking-wider text-[#666666]">
                                  <th className="px-4 py-3">Date &amp; Time (IST)</th>
                                  <th className="px-4 py-3">Student</th>
                                  <th className="px-4 py-3">Channel</th>
                                  <th className="px-4 py-3">Operator / Ref</th>
                                  <th className="px-4 py-3 text-right">Amount</th>
                                  <th className="px-4 py-3 text-right">New Balance</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#EEEEEE]">
                                {rechargeRows.map((row) => (
                                  <tr key={row.id} className="hover:bg-[#FFF7F0]/30">
                                    <td className="px-4 py-3 font-mono text-[11px] text-[#666666] whitespace-nowrap">
                                      {new Date(row.created_at).toLocaleString('en-IN', {
                                        timeZone: 'Asia/Kolkata',
                                        dateStyle: 'medium',
                                        timeStyle: 'short',
                                      })}
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="font-bold text-[#252525]">{row.student_name}</div>
                                      {row.student_email && (
                                        <div className="text-[11px] text-[#888888]">{row.student_email}</div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3">
                                      <span
                                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                                          row.source_channel === 'store_cash'
                                            ? 'bg-green-50 text-[#269B62] border-green-200'
                                            : 'bg-orange-50 text-[#F47721] border-orange-200'
                                        }`}
                                      >
                                        {row.source_channel === 'store_cash'
                                          ? 'Store Cash'
                                          : row.source_channel === 'razorpay_friend'
                                            ? 'Friend Online'
                                            : 'Online'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-[11px] text-[#666666]">
                                      {row.razorpay_payment_id ? (
                                        <span className="font-mono">{row.razorpay_payment_id}</span>
                                      ) : (
                                        <span>
                                          {row.actor_name || 'Counter'}
                                          {row.note ? ` · ${row.note}` : ''}
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-[#269B62] tabular-nums">
                                      +₹{(row.amount_paise / 100).toFixed(2)}
                                    </td>
                                    <td className="px-4 py-3 text-right font-mono font-bold text-[#252525] tabular-nums">
                                      ₹{(row.balance_after_paise / 100).toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="sm:hidden space-y-2.5">
                            {rechargeRows.map((row) => (
                              <div key={row.id} className="rounded-2xl border border-[#EEEEEE] bg-[#FAFAFA] p-3.5 text-xs space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-bold text-[#252525] truncate">{row.student_name}</p>
                                    <p className="text-[10px] text-[#666666]">
                                      {new Date(row.created_at).toLocaleString('en-IN', {
                                        timeZone: 'Asia/Kolkata',
                                        dateStyle: 'medium',
                                        timeStyle: 'short',
                                      })}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="font-mono font-black text-[#269B62]">
                                      +₹{(row.amount_paise / 100).toFixed(2)}
                                    </p>
                                    <p className="font-mono text-[10px] text-[#666666]">
                                      Bal ₹{(row.balance_after_paise / 100).toFixed(2)}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEEEEE] text-[10px]">
                                  <span className="font-bold text-[#F47721] uppercase">
                                    {row.source_channel === 'store_cash' ? 'Store Cash' : 'Online Top-up'}
                                  </span>
                                  <span className="text-[#666666] truncate">
                                    {row.razorpay_payment_id || row.actor_name || 'Counter'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white shadow-xs">
                      <div className="border-b border-[#EEEEEE] bg-[#FAFAFA] px-6 py-3.5 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-[#252525]">
                          Immutable Wallet Ledger Entries
                        </h3>
                        <span className="text-[11px] font-semibold text-[#666666]">
                          Latest {walletAccounting.recent_transactions.length} entries
                        </span>
                      </div>
                      {walletAccounting.recent_transactions.length === 0 ? (
                        <div className="p-10 text-center text-xs text-[#666666]">
                          No wallet transactions recorded in this period.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs text-[#252525]">
                            <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                              <tr>
                                <th className="px-5 py-3 font-bold">Student Wallet</th>
                                <th className="px-5 py-3 font-bold">Type &amp; Channel</th>
                                <th className="px-5 py-3 font-bold">Actor / Ref</th>
                                <th className="px-5 py-3 font-bold">Date &amp; Time (IST)</th>
                                <th className="px-5 py-3 font-bold text-right">Amount</th>
                                <th className="px-5 py-3 font-bold text-right">Balance After</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EEEEEE] font-medium">
                              {walletAccounting.recent_transactions.map((tx) => (
                                <tr key={tx.id} className="hover:bg-[#FFF7F0]/30 transition-colors">
                                  <td className="px-5 py-3.5 font-bold text-[#252525]">
                                    {tx.wallet_user_name}
                                  </td>
                                  <td className="px-5 py-3.5">
                                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                                      tx.entry_type === 'topup_store_cash'
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : tx.entry_type === 'order_refund'
                                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                                          : tx.direction === 'debit'
                                            ? 'bg-orange-50 text-[#F47721] border-orange-200'
                                            : 'bg-emerald-50 text-[#269B62] border-emerald-200'
                                    }`}>
                                      {tx.entry_type === 'topup_store_cash'
                                        ? 'Store Cash Top-up'
                                        : tx.entry_type === 'topup_friend_razorpay'
                                          ? 'Friend Razorpay Top-up'
                                          : tx.entry_type === 'topup_self_razorpay'
                                            ? 'Online Self Top-up'
                                            : tx.entry_type === 'order_refund'
                                              ? 'Order Refund'
                                              : 'Order Payment'}
                                    </span>
                                  </td>
                                  <td className="px-5 py-3.5 text-[11px] text-[#666666]">
                                    <div>{tx.actor_name || 'System'}</div>
                                    {tx.reference_code && (
                                      <div className="font-mono text-[10px] text-[#888888]">{tx.reference_code}</div>
                                    )}
                                  </td>
                                  <td className="px-5 py-3.5 text-[11px] text-[#666666]">
                                    {new Date(tx.created_at).toLocaleString('en-IN', {
                                      timeZone: 'Asia/Kolkata',
                                      dateStyle: 'medium',
                                      timeStyle: 'short',
                                    })}
                                  </td>
                                  <td className={`px-5 py-3.5 text-right font-mono font-extrabold tabular-nums ${
                                    tx.direction === 'credit' ? 'text-[#269B62]' : 'text-[#F47721]'
                                  }`}>
                                    {tx.direction === 'credit' ? '+' : '-'}₹{(tx.amount_paise / 100).toFixed(2)}
                                  </td>
                                  <td className="px-5 py-3.5 text-right font-mono font-bold text-[#252525] tabular-nums">
                                    ₹{(tx.balance_after_paise / 100).toFixed(2)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            )}

            {activeTab === 'settlement' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-[#EEEEEE] bg-white p-5 shadow-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#888888]">
                      Total Bank Payouts
                    </span>
                    <div className="mt-1 font-mono text-2xl font-black text-[#252525] tabular-nums">
                      ₹{(settlementsTotalPaise / 100).toFixed(2)}
                    </div>
                  </div>
                </div>

                {settlementsLoading ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#666666]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                    <p className="text-xs font-semibold">Connecting to Razorpay Settlements API...</p>
                  </div>
                ) : settlements.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-12 text-center space-y-2">
                    <Landmark className="mx-auto h-8 w-8 text-[#888888]" />
                    <h3 className="text-sm font-bold text-[#252525]">No Bank Settlements Found</h3>
                    <p className="text-xs text-[#666666] max-w-md mx-auto">
                      Settlement logs stream directly from Razorpay once the daily settlement cycle completes and funds are dispatched to your verified bank account.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#252525]">
                        <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                          <tr>
                            <th className="px-6 py-3.5 font-bold">Settlement ID</th>
                            <th className="px-6 py-3.5 font-bold">Transfer Amount (₹)</th>
                            <th className="px-6 py-3.5 font-bold">Fees & Taxes</th>
                            <th className="px-6 py-3.5 font-bold">Bank UTR Reference</th>
                            <th className="px-6 py-3.5 font-bold">Status</th>
                            <th className="px-6 py-3.5 font-bold text-right">Settled Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEEEEE] font-medium">
                          {settlements.map((s) => (
                            <tr key={s.id} className="hover:bg-[#FFF7F0]/30 transition-colors">
                              <td className="px-6 py-4 font-mono font-bold text-[#252525]">
                                {s.id}
                              </td>
                              <td className="px-6 py-4 font-mono text-sm font-black text-[#269B62] tabular-nums">
                                ₹{s.amount_inr}
                              </td>
                              <td className="px-6 py-4 text-[11px] text-[#666666]">
                                <div>Fee: ₹{s.fees_inr}</div>
                                <div className="text-[10px] text-[#888888]">Tax: ₹{s.tax_inr}</div>
                              </td>
                              <td className="px-6 py-4 font-mono text-xs font-semibold text-[#252525]">
                                {s.utr || <span className="text-[#888888]">Pending</span>}
                              </td>
                              <td className="px-6 py-4">
                                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${s.status === 'processed'
                                  ? 'bg-emerald-50 text-[#269B62] border border-emerald-200'
                                  : s.status === 'created'
                                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                    : 'bg-red-50 text-[#D94A43] border border-red-200'
                                  }`}>
                                  {s.status === 'processed' && <CheckCircle2 className="h-3 w-3" />}
                                  <span>{s.status}</span>
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right text-[11px] text-[#666666]">
                                {new Date(s.created_at).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'pay_later' && (
              <div className="space-y-6">
                {payLaterLoading ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#666666]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                    <p className="text-xs font-semibold">Loading teachers pay later logs...</p>
                  </div>
                ) : payLaterLogs.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-12 text-center">
                    <h3 className="text-sm font-bold text-[#252525]">No Teacher Pay Later Logs</h3>
                    <p className="mt-1 text-xs text-[#666666]">
                      Click any teacher pay later log once recorded to view full ledger history.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-[#EEEEEE] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#252525]">
                        <thead className="bg-[#FAFAFA] uppercase text-[10px] tracking-wider text-[#666666] border-b border-[#EEEEEE]">
                          <tr>
                            <th className="px-6 py-3.5 font-bold">Teacher</th>
                            <th className="px-4 py-3.5 font-bold">Order #</th>
                            <th className="px-4 py-3.5 font-bold">Date &amp; Time</th>
                            <th className="px-4 py-3.5 font-bold">Amount (₹)</th>
                            <th className="px-6 py-3.5 font-bold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EEEEEE] font-medium">
                          {payLaterLogs.map((log) => (
                            <tr
                              key={log.id}
                              onClick={() => router.push(`/staff-requests/teacher/?id=${log.customer_id}`)}
                              className="hover:bg-[#FFF7F0]/50 cursor-pointer transition-colors"
                            >
                              <td className="px-6 py-4">
                                <div className="font-bold text-[#252525]">{log.teacher_name}</div>
                                {log.teacher_email && (
                                  <div className="text-[10px] text-[#888888]">{log.teacher_email}</div>
                                )}
                              </td>
                              <td className="px-4 py-4 font-mono font-bold text-[#252525]">
                                #{log.order_number}
                              </td>
                              <td className="px-4 py-4 text-[11px] text-[#666666]">
                                {new Date(log.created_at).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </td>
                              <td className="px-4 py-4 font-mono text-sm font-black text-[#252525] tabular-nums">
                                ₹{(log.amount_paise / 100).toFixed(2)}
                              </td>
                              <td className="px-6 py-4 text-right">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                    log.is_settled
                                      ? 'bg-emerald-50 text-[#269B62] border border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {log.is_settled ? 'Settled' : 'Unpaid Due'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
        <Footer />
      </div>
    </div>
  );
}
