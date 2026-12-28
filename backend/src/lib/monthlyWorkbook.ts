import * as XLSX from 'xlsx';
import type { Env } from '../types/env';
import { sendEmail } from './mailer';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MONTHLY_ARCHIVE_STATUS_KEY = 'monthly_report_archive_status';

export type WorkbookRangeMode = 'day' | 'month' | 'week' | 'range' | 'all';

export interface MonthlyArchiveStatus {
  last_emailed_month: string | null;
  last_purged_month: string | null;
  emailed_to: string[];
  last_run_at: string | null;
  last_deleted_orders_count: number;
  last_preserved_pay_later_count: number;
  last_error: string | null;
}

async function fetchAllQueryRows(queryFactory: () => any): Promise<{ data: any[]; error: any }> {
  const probe = queryFactory();
  if (!probe || typeof probe.range !== 'function') {
    const res = await probe;
    return {
      data: Array.isArray(res?.data) ? res.data : [],
      error: res?.error || null,
    };
  }

  const rows: any[] = [];
  for (let offset = 0; offset < 50000; offset += 1000) {
    const { data, error } = await queryFactory().range(offset, offset + 999);
    if (error) {
      return { data: rows, error };
    }
    const chunk = Array.isArray(data) ? data : [];
    rows.push(...chunk);
    if (chunk.length < 1000) {
      break;
    }
  }
  return { data: rows, error: null };
}

function getIstMidnightUtc(year: number, monthIdx: number, day: number): Date {
  return new Date(Date.UTC(year, monthIdx, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

export function getIstMonthWindow(year: number, month1To12: number): {
  monthKey: string;
  label: string;
  startDate: Date;
  endDate: Date;
} {
  const monthIdx = month1To12 - 1;
  const startDate = getIstMidnightUtc(year, monthIdx, 1);
  const nextMonthStart = getIstMidnightUtc(year, monthIdx + 1, 1);
  const endDate = new Date(nextMonthStart.getTime() - 1);
  const monthKey = `${year}-${String(month1To12).padStart(2, '0')}`;
  const label = new Date(Date.UTC(year, monthIdx, 1)).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
  return { monthKey, label, startDate, endDate };
}

export function shiftYearMonth(year: number, month1To12: number, deltaMonths: number): {
  year: number;
  month: number;
  monthKey: string;
} {
  const total = year * 12 + (month1To12 - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return {
    year: nextYear,
    month: nextMonth,
    monthKey: `${nextYear}-${String(nextMonth).padStart(2, '0')}`,
  };
}

export function resolveWorkbookTimeframe(params: {
  mode?: string | null;
  date?: string | null;
  month?: string | null;
  from?: string | null;
  to?: string | null;
}): {
  mode: WorkbookRangeMode;
  startDate: Date;
  endDate: Date;
  periodLabel: string;
  fileSlug: string;
} | null {
  const nowUtc = new Date();
  const nowIst = new Date(nowUtc.getTime() + IST_OFFSET_MS);
  const curY = nowIst.getUTCFullYear();
  const curM = nowIst.getUTCMonth();
  const curD = nowIst.getUTCDate();
  const mode = (params.mode || 'month') as WorkbookRangeMode;

  if (mode === 'all') {
    return {
      mode: 'all',
      startDate: new Date('2020-01-01T00:00:00.000Z'),
      endDate: nowUtc,
      periodLabel: 'All Available Records',
      fileSlug: 'all-time',
    };
  }

  if (mode === 'day') {
    const raw = (params.date || nowIst.toISOString().slice(0, 10)).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const startDate = getIstMidnightUtc(y, mo, d);
    const endDate = new Date(getIstMidnightUtc(y, mo, d + 1).getTime() - 1);
    return {
      mode: 'day',
      startDate,
      endDate,
      periodLabel: raw,
      fileSlug: raw,
    };
  }

  if (mode === 'week') {
    const raw = (params.date || nowIst.toISOString().slice(0, 10)).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const endNext = getIstMidnightUtc(y, mo, d + 1);
    const startDate = getIstMidnightUtc(y, mo, d - 6);
    const endDate = new Date(endNext.getTime() - 1);
    return {
      mode: 'week',
      startDate,
      endDate,
      periodLabel: `7 Days Ending ${raw}`,
      fileSlug: `week-ending-${raw}`,
    };
  }

  if (mode === 'range') {
    const rawFrom = (params.from || '').trim();
    const rawTo = (params.to || rawFrom).trim();
    const mf = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawFrom);
    const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawTo);
    if (!mf || !mt) return null;
    const startDate = getIstMidnightUtc(Number(mf[1]), Number(mf[2]) - 1, Number(mf[3]));
    const endDate = new Date(getIstMidnightUtc(Number(mt[1]), Number(mt[2]) - 1, Number(mt[3]) + 1).getTime() - 1);
    if (startDate > endDate) return null;
    return {
      mode: 'range',
      startDate,
      endDate,
      periodLabel: rawFrom === rawTo ? rawFrom : `${rawFrom} to ${rawTo}`,
      fileSlug: rawFrom === rawTo ? rawFrom : `${rawFrom}-to-${rawTo}`,
    };
  }

  const defaultMonth = `${curY}-${String(curM + 1).padStart(2, '0')}`;
  const rawMonth = (params.month || defaultMonth).trim();
  const mm = /^(\d{4})-(\d{2})$/.exec(rawMonth);
  if (!mm) return null;
  const yr = Number(mm[1]);
  const moNum = Number(mm[2]);
  if (moNum < 1 || moNum > 12) return null;
  const win = getIstMonthWindow(yr, moNum);
  const clampedEnd = curY === yr && curM + 1 === moNum ? new Date(Math.min(win.endDate.getTime(), getIstMidnightUtc(curY, curM, curD + 1).getTime() - 1)) : win.endDate;
  return {
    mode: 'month',
    startDate: win.startDate,
    endDate: clampedEnd,
    periodLabel: win.label,
    fileSlug: win.monthKey,
  };
}

function fmtIst(ts?: string | Date | null): string {
  if (!ts) return '—';
  try {
    const d = typeof ts === 'string' ? new Date(ts) : ts;
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return String(ts);
  }
}

export async function generateMultiSheetWorkbook(params: {
  adminClient: any;
  startDate: Date;
  endDate: Date;
  periodLabel: string;
  fileSlug: string;
}): Promise<{
  buffer: Uint8Array;
  filename: string;
  stats: {
    ordersCount: number;
    validOrdersCount: number;
    paymentsCount: number;
    walletTxCount: number;
    itemRowsCount: number;
    payLaterCount: number;
    realizedFoodSalesPaise: number;
  };
}> {
  const { adminClient, startDate, endDate, periodLabel, fileSlug } = params;
  const startIso = startDate.toISOString();
  const endIso = endDate.toISOString();

  const [ordersRes, paymentsRes, walletTxRes] = await Promise.all([
    fetchAllQueryRows(() =>
      adminClient
        .from('orders')
        .select('id, order_number, order_stage, order_status, payment_status, payment_method, subtotal, total, razorpay_order_id, razorpay_payment_id, created_at, paid_at, collected_at, cancelled_at, cancellation_reason, pay_later_settled_at, pay_later_settled_via, order_items(id, menu_item_id, item_name, unit_price, quantity, line_total)')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false })
    ),
    fetchAllQueryRows(() =>
      adminClient
        .from('payments')
        .select('id, order_id, razorpay_order_id, razorpay_payment_id, amount, currency, status, payment_method, purpose, fee, tax, error_code, error_description, created_at, captured_at')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false })
    ),
    fetchAllQueryRows(() =>
      adminClient
        .from('wallet_transactions')
        .select('id, entry_type, direction, amount_paise, balance_before_paise, balance_after_paise, source_channel, order_id, razorpay_order_id, razorpay_payment_id, reference_code, note, created_at')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false })
    ),
  ]);

  if (ordersRes.error) {
    throw new Error(`Failed to fetch orders: ${ordersRes.error.message}`);
  }
  if (paymentsRes.error) {
    throw new Error(`Failed to fetch payments: ${paymentsRes.error.message}`);
  }

  const allOrders = ordersRes.data || [];
  const allPayments = paymentsRes.data || [];
  const allWalletTx = walletTxRes.error ? [] : (walletTxRes.data || []);

  const orderNumberById = new Map<string, string>();
  for (const ord of allOrders) {
    if (ord?.id) {
      orderNumberById.set(ord.id, ord.order_number || ord.id);
    }
  }

  const operationalOrders = allOrders.filter(
    (o: any) =>
      o.payment_status === 'paid' ||
      o.payment_status === 'refunded' ||
      o.order_status === 'cancelled' ||
      o.order_stage === 'CANCELLED' ||
      o.payment_method === 'pay_later'
  );

  const validPaidOrCreditOrders = operationalOrders.filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded'
  );

  const directRazorpayPaise = validPaidOrCreditOrders
    .filter((o: any) => o.payment_method === 'razorpay' && o.payment_status === 'paid')
    .reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  const walletOrdersPaise = validPaidOrCreditOrders
    .filter((o: any) => o.payment_method === 'wallet' && o.payment_status === 'paid')
    .reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  const payLaterSettledPaise = validPaidOrCreditOrders
    .filter((o: any) => o.payment_method === 'pay_later' && o.payment_status === 'paid')
    .reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  const payLaterPendingPaise = validPaidOrCreditOrders
    .filter((o: any) => o.payment_method === 'pay_later' && o.payment_status !== 'paid')
    .reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  const walletStoreCashTopupPaise = allWalletTx
    .filter((t: any) => t.entry_type === 'topup_store_cash')
    .reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);

  const walletOnlineTopupPaise = allWalletTx
    .filter((t: any) => t.entry_type === 'topup_friend_razorpay' || t.entry_type === 'topup_self_razorpay')
    .reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);

  const walletRefundsPaise = allWalletTx
    .filter((t: any) => t.entry_type === 'order_refund')
    .reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);

  const realizedFoodSalesPaise = directRazorpayPaise + walletOrdersPaise + payLaterSettledPaise;

  const summaryRows = [
    { Metric: 'Report Period', Value: periodLabel },
    { Metric: 'Generated At (IST)', Value: fmtIst(new Date()) },
    { Metric: 'Total Operational Orders', Value: operationalOrders.length },
    { Metric: 'Active / Completed Food Orders', Value: validPaidOrCreditOrders.length },
    { Metric: 'Cancelled Orders', Value: operationalOrders.length - validPaidOrCreditOrders.length },
    { Metric: 'Direct Razorpay Food Sales (INR)', Value: Number((directRazorpayPaise / 100).toFixed(2)) },
    { Metric: 'Cafeteria Wallet Food Sales (INR)', Value: Number((walletOrdersPaise / 100).toFixed(2)) },
    { Metric: 'Faculty Pay Later Settled (INR)', Value: Number((payLaterSettledPaise / 100).toFixed(2)) },
    { Metric: 'Faculty Pay Later Unsettled Dues (INR)', Value: Number((payLaterPendingPaise / 100).toFixed(2)) },
    { Metric: 'Total Realized Food Sales (INR)', Value: Number((realizedFoodSalesPaise / 100).toFixed(2)) },
    { Metric: 'Wallet Store Cash Top-ups (INR)', Value: Number((walletStoreCashTopupPaise / 100).toFixed(2)) },
    { Metric: 'Wallet Online Razorpay Top-ups (INR)', Value: Number((walletOnlineTopupPaise / 100).toFixed(2)) },
    { Metric: 'Refunds Credited to Wallet (INR)', Value: Number((walletRefundsPaise / 100).toFixed(2)) },
    { Metric: 'Payment Gateway / DB Payment Logs', Value: allPayments.length },
    { Metric: 'Wallet Ledger Entries', Value: allWalletTx.length },
  ];

  const orderLogRows = operationalOrders.map((o: any) => {
    const items = Array.isArray(o.order_items) ? o.order_items : [];
    const itemsCount = items.reduce((sum: number, i: any) => sum + Number(i.quantity || 0), 0);
    const itemsDesc = items
      .map((i: any) => `${i.quantity || 1}x ${i.item_name || 'Item'}`)
      .join(', ');
    const stage =
      o.order_stage === 'CANCELLED' || o.order_status === 'cancelled'
        ? 'CANCELLED'
        : o.order_stage === 'COLLECTED' || o.order_status === 'completed' || o.order_status === 'COLLECTED'
          ? 'COLLECTED'
          : 'ORDER_PLACED';
    return {
      'Order No': o.order_number || o.id,
      'Created At (IST)': fmtIst(o.created_at),
      'Stage': stage,
      'Payment Method': o.payment_method || 'razorpay',
      'Payment Status': o.payment_status || 'unpaid',
      'Items Count': itemsCount,
      'Items': itemsDesc || '—',
      'Subtotal (INR)': Number((Number(o.subtotal || o.total || 0) / 100).toFixed(2)),
      'Total (INR)': Number((Number(o.total || 0) / 100).toFixed(2)),
      'Paid At (IST)': fmtIst(o.paid_at),
      'Collected At (IST)': fmtIst(o.collected_at),
      'Razorpay Order ID': o.razorpay_order_id || '—',
      'Razorpay Payment ID': o.razorpay_payment_id || '—',
      'Cancellation Note': o.cancellation_reason || '',
    };
  });

  const itemAggMap = new Map<string, { itemName: string; unitPricePaise: number; quantity: number; totalPaise: number }>();
  for (const ord of validPaidOrCreditOrders) {
    for (const item of ord.order_items || []) {
      const name = String(item.item_name || 'Item').trim();
      const unitPricePaise = Number(item.unit_price || 0);
      const qty = Number(item.quantity || 0);
      const lineTotal = Number(item.line_total ?? unitPricePaise * qty);
      const key = `${name}::${unitPricePaise}`;
      const existing = itemAggMap.get(key) || {
        itemName: name,
        unitPricePaise,
        quantity: 0,
        totalPaise: 0,
      };
      existing.quantity += qty;
      existing.totalPaise += lineTotal;
      itemAggMap.set(key, existing);
    }
  }
  const itemSaleRows = Array.from(itemAggMap.values())
    .sort((a, b) => b.totalPaise - a.totalPaise)
    .map((r) => ({
      'Item Name': r.itemName,
      'Unit Price (INR)': Number((r.unitPricePaise / 100).toFixed(2)),
      'Quantity Sold': r.quantity,
      'Total Sales (INR)': Number((r.totalPaise / 100).toFixed(2)),
    }));

  const paymentLogRows = allPayments.map((p: any) => ({
    'Order No': (p.order_id && orderNumberById.get(p.order_id)) || 'Standalone / Archived',
    'Purpose': p.purpose || (p.payment_method === 'wallet_recharge' ? 'wallet_topup' : 'order'),
    'Payment Method': p.payment_method || 'razorpay',
    'Status': p.status || '—',
    'Amount (INR)': Number((Number(p.amount || 0) / 100).toFixed(2)),
    'Currency': p.currency || 'INR',
    'Fee (INR)': Number((Number(p.fee || 0) / 100).toFixed(2)),
    'Tax (INR)': Number((Number(p.tax || 0) / 100).toFixed(2)),
    'Razorpay Payment ID': p.razorpay_payment_id || '—',
    'Razorpay Order ID': p.razorpay_order_id || '—',
    'Created At (IST)': fmtIst(p.created_at),
    'Captured At (IST)': fmtIst(p.captured_at),
    'Error Info': p.error_description || p.error_code || '',
  }));

  const walletLedgerRows = allWalletTx.map((t: any) => ({
    'Date & Time (IST)': fmtIst(t.created_at),
    'Entry Type': t.entry_type,
    'Direction': t.direction,
    'Channel': t.source_channel,
    'Amount (INR)': Number((Number(t.amount_paise || 0) / 100).toFixed(2)),
    'Balance Before (INR)': Number((Number(t.balance_before_paise || 0) / 100).toFixed(2)),
    'Balance After (INR)': Number((Number(t.balance_after_paise || 0) / 100).toFixed(2)),
    'Linked Order No': (t.order_id && orderNumberById.get(t.order_id)) || t.reference_code || '—',
    'Razorpay Payment ID': t.razorpay_payment_id || '—',
    'Note': t.note || '',
  }));

  const payLaterRows = validPaidOrCreditOrders
    .filter((o: any) => o.payment_method === 'pay_later')
    .map((o: any) => ({
      'Order No': o.order_number || o.id,
      'Created At (IST)': fmtIst(o.created_at),
      'Amount (INR)': Number((Number(o.total || 0) / 100).toFixed(2)),
      'Payment Status': o.payment_status || 'unpaid',
      'Settled At (IST)': fmtIst(o.pay_later_settled_at),
      'Settled Via': o.pay_later_settled_via || '—',
      'Razorpay Payment ID': o.razorpay_payment_id || '—',
    }));

  const ensureRows = <T extends Record<string, any>>(rows: T[], emptyRow: T): T[] =>
    rows.length > 0 ? rows : [emptyRow];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ensureRows(orderLogRows, {
        'Order No': 'No orders in range',
        'Created At (IST)': '—',
        'Stage': '—',
        'Payment Method': '—',
        'Payment Status': '—',
        'Items Count': 0,
        'Items': '—',
        'Subtotal (INR)': 0,
        'Total (INR)': 0,
        'Paid At (IST)': '—',
        'Collected At (IST)': '—',
        'Razorpay Order ID': '—',
        'Razorpay Payment ID': '—',
        'Cancellation Note': '',
      })
    ),
    'Order Logs'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ensureRows(itemSaleRows, {
        'Item Name': 'No item sales in range',
        'Unit Price (INR)': 0,
        'Quantity Sold': 0,
        'Total Sales (INR)': 0,
      })
    ),
    'Item Sales'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ensureRows(paymentLogRows, {
        'Order No': 'No payment logs in range',
        'Purpose': '—',
        'Payment Method': '—',
        'Status': '—',
        'Amount (INR)': 0,
        'Currency': 'INR',
        'Fee (INR)': 0,
        'Tax (INR)': 0,
        'Razorpay Payment ID': '—',
        'Razorpay Order ID': '—',
        'Created At (IST)': '—',
        'Captured At (IST)': '—',
        'Error Info': '',
      })
    ),
    'Payment Logs'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ensureRows(walletLedgerRows, {
        'Date & Time (IST)': 'No wallet entries in range',
        'Entry Type': '—',
        'Direction': '—',
        'Channel': '—',
        'Amount (INR)': 0,
        'Balance Before (INR)': 0,
        'Balance After (INR)': 0,
        'Linked Order No': '—',
        'Razorpay Payment ID': '—',
        'Note': '',
      })
    ),
    'Wallet Ledger'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      ensureRows(payLaterRows, {
        'Order No': 'No pay later orders in range',
        'Created At (IST)': '—',
        'Amount (INR)': 0,
        'Payment Status': '—',
        'Settled At (IST)': '—',
        'Settled Via': '—',
        'Razorpay Payment ID': '—',
      })
    ),
    'Pay Later'
  );

  const rawBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const buffer = rawBuf instanceof Uint8Array ? rawBuf : new Uint8Array(rawBuf);
  const filename = `cafeteria-cev-ledger-${fileSlug}.xlsx`;

  return {
    buffer,
    filename,
    stats: {
      ordersCount: operationalOrders.length,
      validOrdersCount: validPaidOrCreditOrders.length,
      paymentsCount: allPayments.length,
      walletTxCount: allWalletTx.length,
      itemRowsCount: itemSaleRows.length,
      payLaterCount: payLaterRows.length,
      realizedFoodSalesPaise,
    },
  };
}

export async function collectDeveloperAndAdminEmails(
  adminClient: any,
  env: Env
): Promise<string[]> {
  const emailSet = new Set<string>();

  try {
    const { data: profiles } = await adminClient
      .from('profiles')
      .select('id, email, app_role')
      .in('app_role', ['developer', 'admin']);

    const missingAuthIds: string[] = [];
    for (const p of profiles || []) {
      const email = String(p?.email || '').trim().toLowerCase();
      if (email && email.includes('@')) {
        emailSet.add(email);
      } else if (p?.id) {
        missingAuthIds.push(p.id);
      }
    }

    if (missingAuthIds.length > 0 && adminClient.auth?.admin?.listUsers) {
      try {
        const { data: authUsers } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
        const missingSet = new Set(missingAuthIds);
        for (const u of authUsers?.users || []) {
          if (u?.id && missingSet.has(u.id) && u?.email) {
            emailSet.add(String(u.email).trim().toLowerCase());
          }
        }
      } catch {}
    }
  } catch {}

  if (env.DEVELOPER_EMAIL) {
    for (const entry of env.DEVELOPER_EMAIL.split(',')) {
      const clean = entry.trim().toLowerCase();
      if (clean && clean.includes('@')) {
        emailSet.add(clean);
      }
    }
  }

  return Array.from(emailSet);
}

export async function readMonthlyArchiveStatus(adminClient: any): Promise<MonthlyArchiveStatus> {
  const fallback: MonthlyArchiveStatus = {
    last_emailed_month: null,
    last_purged_month: null,
    emailed_to: [],
    last_run_at: null,
    last_deleted_orders_count: 0,
    last_preserved_pay_later_count: 0,
    last_error: null,
  };
  try {
    const { data } = await adminClient
      .from('store_settings')
      .select('value')
      .eq('key', MONTHLY_ARCHIVE_STATUS_KEY)
      .maybeSingle();
    if (!data?.value) return fallback;
    return { ...fallback, ...(data.value as Record<string, any>) };
  } catch {
    return fallback;
  }
}

export async function runMonthEndArchiveAndPurge(params: {
  adminClient: any;
  env: Env;
  referenceNowUtc?: Date;
  force?: boolean;
}): Promise<{
  skipped: boolean;
  reason?: string;
  endedMonthKey?: string;
  purgedMonthKey?: string | null;
  emailedTo?: string[];
  deletedOrdersCount?: number;
  preservedPayLaterCount?: number;
  error?: string;
}> {
  const { adminClient, env, referenceNowUtc = new Date(), force = false } = params;
  const nowIst = new Date(referenceNowUtc.getTime() + IST_OFFSET_MS);
  const curYear = nowIst.getUTCFullYear();
  const curMonth = nowIst.getUTCMonth() + 1;

  const ended = shiftYearMonth(curYear, curMonth, -1);
  const previousOfEnded = shiftYearMonth(curYear, curMonth, -2);
  const currentStatus = await readMonthlyArchiveStatus(adminClient);

  if (!force && currentStatus.last_emailed_month === ended.monthKey) {
    return {
      skipped: true,
      reason: `Monthly report for ${ended.monthKey} already dispatched and processed`,
      endedMonthKey: ended.monthKey,
      purgedMonthKey: currentStatus.last_purged_month,
    };
  }

  const endedWindow = getIstMonthWindow(ended.year, ended.month);
  const prevWindow = getIstMonthWindow(previousOfEnded.year, previousOfEnded.month);

  let recipients: string[] = [];
  let generated: Awaited<ReturnType<typeof generateMultiSheetWorkbook>>;
  try {
    [recipients, generated] = await Promise.all([
      collectDeveloperAndAdminEmails(adminClient, env),
      generateMultiSheetWorkbook({
        adminClient,
        startDate: endedWindow.startDate,
        endDate: endedWindow.endDate,
        periodLabel: endedWindow.label,
        fileSlug: endedWindow.monthKey,
      }),
    ]);
  } catch (err: any) {
    const errMsg = err?.message || 'Failed to generate monthly report workbook';
    await adminClient
      .from('store_settings')
      .upsert(
        {
          key: MONTHLY_ARCHIVE_STATUS_KEY,
          value: { ...currentStatus, last_run_at: new Date().toISOString(), last_error: errMsg },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
      .catch(() => {});
    return { skipped: false, endedMonthKey: ended.monthKey, error: errMsg };
  }

  if (recipients.length === 0) {
    const errMsg = 'No developer or admin email recipients found';
    await adminClient
      .from('store_settings')
      .upsert(
        {
          key: MONTHLY_ARCHIVE_STATUS_KEY,
          value: { ...currentStatus, last_run_at: new Date().toISOString(), last_error: errMsg },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
      .catch(() => {});
    return { skipped: false, endedMonthKey: ended.monthKey, error: errMsg };
  }

  const totalInr = (generated.stats.realizedFoodSalesPaise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #eeeeee; border-radius: 16px; background-color: #ffffff;">
      <h2 style="color: #F47721; margin: 0 0 8px 0;">Cafeteria CEV — Monthly Report (${endedWindow.label})</h2>
      <p style="color: #252525; font-size: 14px; line-height: 1.6;">
        Attached is the multi-sheet spreadsheet workbook containing <strong>Summary</strong>, <strong>Order Logs</strong>, <strong>Item Sales</strong>, <strong>Payment Logs</strong>, <strong>Wallet Ledger</strong>, and <strong>Pay Later</strong> records for <strong>${endedWindow.label}</strong>.
      </p>
      <div style="background: #FFF7F0; border: 1px solid #F4772133; border-radius: 12px; padding: 14px; margin: 16px 0; font-size: 13px; color: #252525;">
        <div><strong>Orders Exported:</strong> ${generated.stats.ordersCount}</div>
        <div><strong>Payment Logs:</strong> ${generated.stats.paymentsCount}</div>
        <div><strong>Wallet Ledger Entries:</strong> ${generated.stats.walletTxCount}</div>
        <div><strong>Realized Food Sales:</strong> ₹${totalInr}</div>
      </div>
      <p style="color: #666666; font-size: 12px;">
        Upon successful delivery of this archive, settled orders from <strong>${prevWindow.label}</strong> (${prevWindow.monthKey}) are scheduled for cleanup while retaining Wallet &amp; Pay Later history.
      </p>
    </div>
  `;

  const text = `Cafeteria CEV Monthly Report - ${endedWindow.label}\r\nOrders: ${generated.stats.ordersCount}\r\nPayments: ${generated.stats.paymentsCount}\r\nWallet Entries: ${generated.stats.walletTxCount}\r\nRealized Food Sales: INR ${totalInr}\r\nAttached: ${generated.filename}`;

  const mailRes = await sendEmail(env, {
    to: recipients.join(', '),
    subject: `[Cafeteria CEV] Monthly Ledger Report — ${endedWindow.label}`,
    html,
    text,
    attachments: [
      {
        filename: generated.filename,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: generated.buffer,
      },
    ],
  });

  if (!mailRes.success) {
    const errMsg = mailRes.error || 'Failed to deliver monthly archive email';
    await adminClient
      .from('store_settings')
      .upsert(
        {
          key: MONTHLY_ARCHIVE_STATUS_KEY,
          value: { ...currentStatus, last_run_at: new Date().toISOString(), last_error: errMsg },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
      .catch(() => {});
    return {
      skipped: false,
      endedMonthKey: ended.monthKey,
      emailedTo: recipients,
      error: errMsg,
    };
  }

  let deletedOrdersCount = 0;
  let preservedPayLaterCount = 0;
  let purgedMonthKey = currentStatus.last_purged_month;

  if (force || currentStatus.last_purged_month !== prevWindow.monthKey) {
    if (typeof adminClient.rpc === 'function') {
      const { data: purgeRes, error: purgeErr } = await adminClient.rpc('purge_orders_in_window', {
        p_start_utc: prevWindow.startDate.toISOString(),
        p_end_utc: prevWindow.endDate.toISOString(),
      });
      if (!purgeErr && purgeRes) {
        deletedOrdersCount = Number(purgeRes.deleted_orders_count || 0);
        preservedPayLaterCount = Number(purgeRes.preserved_unpaid_pay_later_count || 0);
        purgedMonthKey = prevWindow.monthKey;
      }
    }
  }

  const nextStatus: MonthlyArchiveStatus = {
    last_emailed_month: ended.monthKey,
    last_purged_month: purgedMonthKey,
    emailed_to: recipients,
    last_run_at: new Date().toISOString(),
    last_deleted_orders_count: deletedOrdersCount,
    last_preserved_pay_later_count: preservedPayLaterCount,
    last_error: null,
  };

  try {
    await adminClient
      .from('store_settings')
      .upsert(
        {
          key: MONTHLY_ARCHIVE_STATUS_KEY,
          value: nextStatus,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
  } catch {}

  return {
    skipped: false,
    endedMonthKey: ended.monthKey,
    purgedMonthKey,
    emailedTo: recipients,
    deletedOrdersCount,
    preservedPayLaterCount,
  };
}
