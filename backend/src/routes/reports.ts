import { Hono } from 'hono';
import * as XLSX from 'xlsx';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import {
  fetchAllRazorpayPayments,
  fetchRazorpayPayments,
  fetchRazorpaySettlements,
} from '../lib/razorpay';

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
  for (let offset = 0; offset < 20000; offset += 1000) {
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

export const adminReportsRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

adminReportsRouter.use('*', requireAuth);
adminReportsRouter.use('*', requireRole(['developer', 'admin']));

function formatKolkataDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return '—';
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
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
    return String(dateInput);
  }
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function toIstParts(dateInput: Date | string) {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth(),
    day: ist.getUTCDate(),
    dayOfWeek: ist.getUTCDay(),
    hour: ist.getUTCHours(),
    dateKey: ist.toISOString().slice(0, 10),
  };
}

function getIstMidnightUtc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day, 0, 0, 0) - IST_OFFSET_MS);
}

function parseIstBoundary(value: string, isEndOfDay: boolean): Date {
  const trimmed = value.trim();
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const monthIdx = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    const midnight = getIstMidnightUtc(year, monthIdx, day);
    return isEndOfDay ? new Date(midnight.getTime() + 24 * 60 * 60 * 1000 - 1) : midnight;
  }
  return new Date(trimmed);
}

function getDateRangeBounds(range: string, from?: string, to?: string): { startDate: Date; endDate: Date } {
  const now = new Date();
  const istNow = toIstParts(now);
  const endDate = to ? parseIstBoundary(to, true) : new Date(now);

  let startDate: Date;
  if (range === 'daily' || range === 'today') {
    startDate = getIstMidnightUtc(istNow.year, istNow.month, istNow.day);
  } else if (range === 'weekly' || range === '7d') {
    const todayMidnight = getIstMidnightUtc(istNow.year, istNow.month, istNow.day);
    startDate = new Date(todayMidnight.getTime() - 6 * 24 * 60 * 60 * 1000);
  } else if (range === 'monthly' || range === '30d') {
    const todayMidnight = getIstMidnightUtc(istNow.year, istNow.month, istNow.day);
    startDate = new Date(todayMidnight.getTime() - 29 * 24 * 60 * 60 * 1000);
  } else if (range === 'yearly') {
    startDate = getIstMidnightUtc(istNow.year, 0, 1);
  } else if (range === 'all') {
    startDate = new Date('2020-01-01T00:00:00.000Z');
  } else if (range === 'custom' && from) {
    startDate = parseIstBoundary(from, false);
  } else {
    const todayMidnight = getIstMidnightUtc(istNow.year, istNow.month, istNow.day);
    startDate = new Date(todayMidnight.getTime() - 29 * 24 * 60 * 60 * 1000);
  }

  return { startDate, endDate };
}

adminReportsRouter.get('/stats', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const range = c.req.query('range') || 'monthly';
  const from = c.req.query('from');
  const to = c.req.query('to');
  const { startDate, endDate } = getDateRangeBounds(range, from, to);

  const now = new Date();
  const istNow = toIstParts(now);
  const rollingMonthChartStart = new Date(
    getIstMidnightUtc(istNow.year, istNow.month, istNow.day).getTime() - 27 * 24 * 60 * 60 * 1000
  );
  const queryStart =
    range === 'monthly'
      ? new Date(Math.min(startDate.getTime(), rollingMonthChartStart.getTime()))
      : startDate;

  const [ordersRes, teachersRes] = await Promise.all([
    fetchAllQueryRows(() =>
      adminClient
        .from('orders')
        .select('id, order_number, total, payment_status, payment_method, order_stage, order_status, created_at, paid_at, customer_id')
        .gte('created_at', queryStart.toISOString())
        .lte('created_at', endDate.toISOString())
    ),
    adminClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('account_type', 'staff_t'),
  ]);

  if (ordersRes.error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: ordersRes.error.message } },
      500
    );
  }

  const allFetchedOrders = (ordersRes.data || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );
  const startMs = startDate.getTime();
  const orderList = allFetchedOrders.filter((o: any) => new Date(o.created_at).getTime() >= startMs);
  const allPaidOrders = allFetchedOrders.filter((o: any) => o.payment_status === 'paid');
  const paidOrders = orderList.filter((o: any) => o.payment_status === 'paid');
  const totalRevenuePaise = paidOrders.reduce((sum, o: any) => sum + (o.total || 0), 0);
  const totalOrders = orderList.length;
  const collectedOrders = orderList.filter((o: any) => o.order_stage === 'COLLECTED' || o.order_status === 'completed').length;
  const placedOrders = orderList.filter((o: any) => o.order_stage !== 'COLLECTED' && o.order_status !== 'completed').length;

  const uniqueCustomers = new Set(orderList.map((o: any) => o.customer_id).filter(Boolean)).size;
  const avgOrderValuePaise = paidOrders.length > 0 ? Math.round(totalRevenuePaise / paidOrders.length) : 0;

  const razorpayPaise = paidOrders
    .filter((o: any) => o.payment_method === 'razorpay')
    .reduce((sum, o: any) => sum + (o.total || 0), 0);
  const walletPaise = paidOrders
    .filter((o: any) => o.payment_method === 'wallet')
    .reduce((sum, o: any) => sum + (o.total || 0), 0);
  const payLaterPaise = orderList
    .filter((o: any) => o.payment_method === 'pay_later')
    .reduce((sum, o: any) => sum + (o.total || 0), 0);

  const paymentBreakdown = {
    razorpay: orderList.filter((o: any) => o.payment_method === 'razorpay').length,
    wallet: orderList.filter((o: any) => o.payment_method === 'wallet').length,
    pay_later: orderList.filter((o: any) => o.payment_method === 'pay_later').length,
    counter_cash: orderList.filter((o: any) => o.payment_method === 'counter_cash').length,
    razorpayPaise,
    walletPaise,
    payLaterPaise,
  };

  const chartData: Array<{ label: string; date: string; totalRevenue: number; razorpayRevenue: number; orderCount: number }> = [];

  if (range === 'daily') {
    const slots = [
      { start: 0, end: 6, label: '12am' },
      { start: 6, end: 9, label: '6am' },
      { start: 9, end: 12, label: '9am' },
      { start: 12, end: 15, label: '12pm' },
      { start: 15, end: 18, label: '3pm' },
      { start: 18, end: 20, label: '6pm' },
      { start: 20, end: 22, label: '8pm' },
      { start: 22, end: 24, label: '10pm' },
    ];
    for (const slot of slots) {
      const bOrders = paidOrders.filter((o: any) => {
        const kolkataHour = toIstParts(o.created_at).hour;
        return kolkataHour >= slot.start && kolkataHour < slot.end;
      });
      const bTotal = bOrders.reduce((sum, o: any) => sum + (o.total || 0), 0);
      const bRazor = bOrders.filter((o: any) => o.payment_method === 'razorpay').reduce((sum, o: any) => sum + (o.total || 0), 0);
      chartData.push({
        label: slot.label,
        date: `${slot.start}:00-${slot.end}:00 IST`,
        totalRevenue: Math.round(bTotal / 100),
        razorpayRevenue: Math.round(bRazor / 100),
        orderCount: bOrders.length,
      });
    }
  } else if (range === 'weekly') {
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const todayIstMidnight = getIstMidnightUtc(istNow.year, istNow.month, istNow.day);
    for (let i = 6; i >= 0; i--) {
      const dayUtc = new Date(todayIstMidnight.getTime() - i * 24 * 60 * 60 * 1000);
      const dayParts = toIstParts(dayUtc);
      const bOrders = paidOrders.filter((o: any) => toIstParts(o.created_at).dateKey === dayParts.dateKey);
      const bTotal = bOrders.reduce((sum, o: any) => sum + (o.total || 0), 0);
      const bRazor = bOrders.filter((o: any) => o.payment_method === 'razorpay').reduce((sum, o: any) => sum + (o.total || 0), 0);
      chartData.push({
        label: dayNames[dayParts.dayOfWeek] || 'Day',
        date: dayParts.dateKey.slice(5),
        totalRevenue: Math.round(bTotal / 100),
        razorpayRevenue: Math.round(bRazor / 100),
        orderCount: bOrders.length,
      });
    }
  } else {
    const todayIstEndMs = getIstMidnightUtc(istNow.year, istNow.month, istNow.day + 1).getTime() - 1;
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    for (let w = 4; w >= 1; w--) {
      const wEndMs = todayIstEndMs - (w - 1) * weekMs;
      const wStartMs = wEndMs - weekMs + 1;
      const bOrders = allPaidOrders.filter((o: any) => {
        const t = new Date(o.created_at).getTime();
        return t >= wStartMs && t <= wEndMs;
      });
      const bTotal = bOrders.reduce((sum, o: any) => sum + (o.total || 0), 0);
      const bRazor = bOrders.filter((o: any) => o.payment_method === 'razorpay').reduce((sum, o: any) => sum + (o.total || 0), 0);
      const startParts = toIstParts(new Date(wStartMs));
      chartData.push({
        label: `Wk ${5 - w}`,
        date: startParts.dateKey.slice(5),
        totalRevenue: Math.round(bTotal / 100),
        razorpayRevenue: Math.round(bRazor / 100),
        orderCount: bOrders.length,
      });
    }
  }

  const isRazorpayConfigured = Boolean(c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET);
  let todayRazorpayItems: any[] = [];
  let todayRazorpayTotalPaise = 0;

  if (isRazorpayConfigured) {
    try {
      const istOffsetMs = 5.5 * 60 * 60 * 1000;
      const istNow = new Date(now.getTime() + istOffsetMs);
      const istTodayStart = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 0, 0, 0));
      const todayStartUtcSeconds = Math.floor((istTodayStart.getTime() - istOffsetMs) / 1000);

      const rzpData = await fetchAllRazorpayPayments(c.env, { from: todayStartUtcSeconds, maxRecords: 500 });
      todayRazorpayItems = (rzpData.items || []).map((p) => {
        const refundedPaise = Number(p.amount_refunded || 0);
        const netPaise = p.status === 'captured' ? Math.max(0, Number(p.amount || 0) - refundedPaise) : 0;
        return {
          id: p.id,
          order_number: p.notes?.order_number || (p.order_id ? p.order_id.replace(/^order_/, '') : p.id),
          customer_name: p.notes?.customer_name || (p.email ? p.email.split('@')[0] : null) || p.contact || 'Razorpay Payer',
          customer_email: p.email || null,
          customer_contact: p.contact || null,
          amount: p.amount,
          amount_refunded: refundedPaise,
          net_captured_paise: netPaise,
          payment_method: 'razorpay',
          method_detail: p.vpa ? `UPI (${p.vpa})` : (p.method || 'Razorpay').toUpperCase(),
          payment_status: p.status,
          created_at: new Date(p.created_at * 1000).toISOString(),
          paid_at: p.status === 'captured' ? new Date(p.created_at * 1000).toISOString() : undefined,
          source: 'razorpay_gateway',
        };
      });

      todayRazorpayTotalPaise = todayRazorpayItems.reduce((sum, p) => sum + p.net_captured_paise, 0);
    } catch {}
  }

  return c.json({
    success: true,
    data: {
      range,
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      total_revenue_inr: (totalRevenuePaise / 100).toFixed(2),
      total_revenue_paise: totalRevenuePaise,
      total_orders: totalOrders,
      paid_orders: paidOrders.length,
      collected_orders: collectedOrders,
      placed_orders: placedOrders,
      unique_customers: uniqueCustomers,
      average_order_value_inr: (avgOrderValuePaise / 100).toFixed(2),
      payment_breakdown: paymentBreakdown,
      chart_data: chartData,
      today_payments: todayRazorpayItems,
      today_razorpay_total_paise: todayRazorpayTotalPaise,
      today_razorpay_total_inr: (todayRazorpayTotalPaise / 100).toFixed(2),
      razorpay_configured: isRazorpayConfigured,
      teachers_count: teachersRes.count || 0,
    },
  });
});

adminReportsRouter.get('/razorpay-payments', async (c) => {
  const isConfigured = Boolean(c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET);
  if (!isConfigured) {
    return c.json({
      success: true,
      data: {
        configured: false,
        message: 'Razorpay credentials not configured in backend environment',
        count: 0,
        total_captured_paise: 0,
        total_captured_inr: '0.00',
        items: [],
      },
    });
  }

  const adminClient = getSupabaseAdminClient(c.env);
  const range = c.req.query('range') || 'today';
  const countParam = c.req.query('count');
  const skip = Math.max(0, parseInt(c.req.query('skip') || '0', 10));

  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const istTodayStart = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 0, 0, 0));
  const todayStartUtcSeconds = Math.floor((istTodayStart.getTime() - istOffsetMs) / 1000);

  try {
    const rzpRes = skip > 0 && countParam
      ? await fetchRazorpayPayments(c.env, {
          from: range === 'today' ? todayStartUtcSeconds : undefined,
          count: Math.min(100, Math.max(1, parseInt(countParam, 10) || 100)),
          skip,
        })
      : await fetchAllRazorpayPayments(c.env, {
          from: range === 'today' ? todayStartUtcSeconds : undefined,
          maxRecords: Math.min(2000, Math.max(200, parseInt(countParam || '1000', 10) || 1000)),
        });

    const rawItems = rzpRes.items || [];
    const orderMapByRzpOrderId = new Map<string, { order_number: string | null; customer_name: string | null; payment_purpose: string }>();

    if (adminClient && rawItems.length > 0) {
      const rzpOrderIds = Array.from(new Set(rawItems.map((p) => p.order_id).filter(Boolean) as string[]));
      if (rzpOrderIds.length > 0) {
        try {
          const { data: matchedOrders } = await adminClient
            .from('orders')
            .select('razorpay_order_id, order_number, profiles(display_name)')
            .in('razorpay_order_id', rzpOrderIds.slice(0, 500));

          for (const row of matchedOrders || []) {
            if (!row.razorpay_order_id) continue;
            const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
            orderMapByRzpOrderId.set(row.razorpay_order_id, {
              order_number: row.order_number || null,
              customer_name: prof?.display_name || null,
              payment_purpose: 'order',
            });
          }

          const { data: matchedPayments } = await adminClient
            .from('payments')
            .select('razorpay_order_id, payment_method, purpose, orders(order_number)')
            .in('razorpay_order_id', rzpOrderIds.slice(0, 500));

          for (const pay of matchedPayments || []) {
            if (!pay.razorpay_order_id) continue;
            const ordRef = Array.isArray(pay.orders) ? pay.orders[0] : pay.orders;
            const existing = orderMapByRzpOrderId.get(pay.razorpay_order_id);
            const isWalletTopup =
              pay.payment_method === 'wallet_recharge' ||
              String(pay.purpose || '').startsWith('wallet_topup');
            const purpose = isWalletTopup
              ? 'wallet_recharge'
              : pay.payment_method === 'pay_later_settlement'
                ? 'pay_later_settlement'
                : existing?.payment_purpose || 'order';
            orderMapByRzpOrderId.set(pay.razorpay_order_id, {
              order_number: existing?.order_number || ordRef?.order_number || null,
              customer_name: existing?.customer_name || null,
              payment_purpose: purpose,
            });
          }
        } catch {}
      }
    }

    const items = rawItems.map((p) => {
      const dbMatch = p.order_id ? orderMapByRzpOrderId.get(p.order_id) : undefined;
      const resolvedOrderNo = p.notes?.order_number || dbMatch?.order_number || null;
      const purpose =
        p.notes?.type === 'wallet_recharge' ||
        String(p.notes?.purpose || '').startsWith('wallet_topup') ||
        dbMatch?.payment_purpose === 'wallet_recharge'
          ? 'wallet_recharge'
          : p.notes?.type === 'pay_later_settlement' || dbMatch?.payment_purpose === 'pay_later_settlement'
            ? 'pay_later_settlement'
            : 'order';
      const refundedPaise = Number(p.amount_refunded || 0);
      const isCaptured = p.status === 'captured' || Boolean(p.captured);
      const netCapturedPaise = isCaptured ? Math.max(0, Number(p.amount || 0) - refundedPaise) : 0;

      return {
        id: p.id,
        order_id: p.order_id || null,
        order_number: resolvedOrderNo,
        payment_purpose: purpose,
        amount: p.amount,
        amount_refunded: refundedPaise,
        net_captured_paise: netCapturedPaise,
        amount_inr: (p.amount / 100).toFixed(2),
        currency: p.currency,
        status: p.status,
        method: p.method,
        vpa: p.vpa || null,
        bank: p.bank || null,
        wallet: p.wallet || null,
        email: p.email || null,
        contact: p.contact || null,
        customer_name: p.notes?.customer_name || dbMatch?.customer_name || (p.email ? p.email.split('@')[0] : null) || p.contact || 'Razorpay Payer',
        description: p.description || null,
        error_description: p.error_description || null,
        fee: p.fee || 0,
        fee_inr: ((p.fee || 0) / 100).toFixed(2),
        tax: p.tax || 0,
        created_at: new Date(p.created_at * 1000).toISOString(),
        captured: isCaptured,
      };
    });

    const totalCapturedPaise = items.reduce((sum, p) => sum + p.net_captured_paise, 0);

    return c.json({
      success: true,
      data: {
        configured: true,
        range,
        count: items.length,
        total_captured_paise: totalCapturedPaise,
        total_captured_inr: (totalCapturedPaise / 100).toFixed(2),
        items,
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: {
          code: 'RAZORPAY_API_ERROR',
          message: err.message || 'Failed to fetch payments from Razorpay',
        },
      },
      502
    );
  }
});

adminReportsRouter.get('/razorpay-settlements', async (c) => {
  const isConfigured = Boolean(c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET);
  if (!isConfigured) {
    return c.json({
      success: true,
      data: {
        configured: false,
        message: 'Razorpay credentials not configured in backend environment',
        count: 0,
        total_settled_paise: 0,
        total_settled_inr: '0.00',
        items: [],
      },
    });
  }

  const count = Math.min(100, Math.max(1, parseInt(c.req.query('count') || '50', 10)));
  const skip = Math.max(0, parseInt(c.req.query('skip') || '0', 10));

  try {
    const rzpRes = await fetchRazorpaySettlements(c.env, { count, skip });
    const items = rzpRes.items.map((s) => ({
      id: s.id,
      amount: s.amount,
      amount_inr: (s.amount / 100).toFixed(2),
      status: s.status,
      fees: s.fees || 0,
      fees_inr: ((s.fees || 0) / 100).toFixed(2),
      tax: s.tax || 0,
      tax_inr: ((s.tax || 0) / 100).toFixed(2),
      utr: s.utr || null,
      created_at: new Date(s.created_at * 1000).toISOString(),
    }));

    const totalSettledPaise = items
      .filter((s) => s.status === 'processed')
      .reduce((sum, s) => sum + s.amount, 0);

    return c.json({
      success: true,
      data: {
        configured: true,
        count: items.length,
        total_settled_paise: totalSettledPaise,
        total_settled_inr: (totalSettledPaise / 100).toFixed(2),
        items,
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: {
          code: 'RAZORPAY_SETTLEMENTS_ERROR',
          message: err.message || 'Failed to fetch settlements from Razorpay',
        },
      },
      502
    );
  }
});

adminReportsRouter.get('/pay-later-logs', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const limit = Math.min(1000, Math.max(1, parseInt(c.req.query('limit') || '200', 10)));
  const statusFilter = c.req.query('status') || 'all';

  let query = adminClient
    .from('orders')
    .select('id, order_number, total, payment_status, payment_method, order_stage, order_status, created_at, paid_at, pay_later_settled_at, pay_later_settled_via, customer_id')
    .eq('payment_method', 'pay_later')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (statusFilter === 'unpaid') {
    query = query.in('payment_status', ['unpaid', 'pending']);
  } else if (statusFilter === 'paid') {
    query = query.eq('payment_status', 'paid');
  }

  const { data: orders, error } = await query;
  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const customerIds = Array.from(new Set((orders || []).map((o: any) => o.customer_id).filter(Boolean)));
  let profileMap = new Map<string, any>();
  if (customerIds.length > 0) {
    try {
      const { data: profs } = await adminClient
        .from('profiles')
        .select('id, display_name, email, phone, account_type')
        .in('id', customerIds);
      if (profs) {
        profileMap = new Map(profs.map((p: any) => [p.id, p]));
      }
    } catch {}
  }

  const items = (orders || []).map((o: any) => {
    const prof = profileMap.get(o.customer_id) || {};
    return {
      id: o.id,
      order_number: o.order_number,
      customer_id: o.customer_id,
      teacher_name: prof.display_name || (prof.email ? prof.email.split('@')[0] : 'Faculty Member'),
      teacher_email: prof.email || '',
      teacher_phone: prof.phone || '',
      account_type: prof.account_type || 'staff_t',
      amount_paise: o.total,
      amount_inr: (o.total / 100).toFixed(2),
      payment_status: o.payment_status,
      is_settled: o.payment_status === 'paid',
      order_stage: o.order_stage || o.order_status,
      created_at: o.created_at,
      settled_at: o.pay_later_settled_at || o.paid_at || null,
      settled_via: o.pay_later_settled_via || (o.payment_status === 'paid' ? 'settled' : null),
    };
  });

  const totalUnpaidPaise = items
    .filter((o) => !o.is_settled)
    .reduce((sum, o) => sum + o.amount_paise, 0);

  const totalSettledPaise = items
    .filter((o) => o.is_settled)
    .reduce((sum, o) => sum + o.amount_paise, 0);

  return c.json({
    success: true,
    data: {
      count: items.length,
      total_unpaid_paise: totalUnpaidPaise,
      total_unpaid_inr: (totalUnpaidPaise / 100).toFixed(2),
      total_settled_paise: totalSettledPaise,
      total_settled_inr: (totalSettledPaise / 100).toFixed(2),
      items,
    },
  });
});

adminReportsRouter.get('/payments', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const range = c.req.query('range') || 'all';
  const from = c.req.query('from');
  const to = c.req.query('to');
  const methodFilter = c.req.query('method') || 'all';
  const statusFilter = c.req.query('status') || 'all';
  const search = c.req.query('search')?.trim().toLowerCase() || '';
  const limit = Math.min(100, Math.max(1, parseInt(c.req.query('limit') || '20', 10) || 20));
  const offset = Math.max(0, parseInt(c.req.query('offset') || '0', 10) || 0);

  const effectiveRange = range === 'custom' && !from ? 'all' : range;
  const { startDate, endDate } = getDateRangeBounds(effectiveRange, from, to);

  const { data: rawOrders, error } = await fetchAllQueryRows(() => {
    let q = adminClient
      .from('orders')
      .select('id, order_number, customer_id, subtotal, total, payment_status, payment_method, order_stage, order_status, razorpay_payment_id, razorpay_order_id, pay_later_settled_at, pay_later_settled_via, created_at, paid_at, confirmed_at, collected_at, order_items(id, item_name, quantity, unit_price, line_total)')
      .order('created_at', { ascending: false });

    if (effectiveRange !== 'all' || from || to) {
      q = q.gte('created_at', startDate.toISOString()).lte('created_at', endDate.toISOString());
    }
    return q;
  });

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  let validOrders = (rawOrders || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );

  if (methodFilter !== 'all') {
    validOrders = validOrders.filter((o: any) => o.payment_method === methodFilter);
  }

  if (statusFilter === 'paid') {
    validOrders = validOrders.filter((o: any) => o.payment_status === 'paid');
  } else if (statusFilter === 'unpaid') {
    validOrders = validOrders.filter((o: any) => o.payment_status !== 'paid');
  }

  const customerIds = Array.from(
    new Set(validOrders.map((o: any) => o.customer_id).filter(Boolean) as string[])
  );
  const profileMap = new Map<string, any>();

  for (let i = 0; i < customerIds.length; i += 200) {
    const batch = customerIds.slice(i, i + 200);
    try {
      const { data: profs } = await adminClient
        .from('profiles')
        .select('id, display_name, email, phone, account_type')
        .in('id', batch);
      for (const prof of profs || []) {
        profileMap.set(prof.id, prof);
      }
    } catch {}
  }

  const enrichedOrders = validOrders.filter((o: any) => {
    if (!search) return true;
    const prof = profileMap.get(o.customer_id) || {};
    const itemsText = Array.isArray(o.order_items)
      ? o.order_items.map((it: any) => it.item_name).filter(Boolean).join(' ')
      : '';
    return [
      o.order_number,
      o.razorpay_payment_id,
      o.razorpay_order_id,
      o.payment_method,
      o.payment_status,
      prof.display_name,
      prof.email,
      prof.phone,
      itemsText,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(search));
  });

  const totalCollectedPaise = enrichedOrders
    .filter((o: any) => o.payment_status === 'paid')
    .reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);
  const razorpayPaidOrders = enrichedOrders.filter(
    (o: any) => o.payment_method === 'razorpay' && o.payment_status === 'paid'
  );
  const razorpayPaidPaise = razorpayPaidOrders.reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);
  const walletPaidOrders = enrichedOrders.filter(
    (o: any) => o.payment_method === 'wallet' && o.payment_status === 'paid'
  );
  const walletPaidPaise = walletPaidOrders.reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);
  const payLaterSettledOrders = enrichedOrders.filter(
    (o: any) => o.payment_method === 'pay_later' && o.payment_status === 'paid'
  );
  const payLaterSettledPaise = payLaterSettledOrders.reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);
  const payLaterUnpaidOrders = enrichedOrders.filter(
    (o: any) => o.payment_method === 'pay_later' && o.payment_status !== 'paid'
  );
  const payLaterUnpaidPaise = payLaterUnpaidOrders.reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);

  const pageSlice = enrichedOrders.slice(offset, offset + limit);

  const paymentRowByOrderId = new Map<string, any>();
  const paymentRowByRzpOrderId = new Map<string, any>();
  if (pageSlice.length > 0) {
    const pageOrderIds = pageSlice.map((o: any) => o.id).filter(Boolean);
    const pageRzpOrderIds = pageSlice.map((o: any) => o.razorpay_order_id).filter(Boolean);
    try {
      if (pageOrderIds.length > 0) {
        const { data: pByOrder } = await adminClient
          .from('payments')
          .select('id, order_id, razorpay_order_id, razorpay_payment_id, amount, currency, status, payment_method, error_code, error_description, captured_at, created_at')
          .in('order_id', pageOrderIds);
        for (const p of pByOrder || []) {
          if (p.order_id) paymentRowByOrderId.set(p.order_id, p);
          if (p.razorpay_order_id) paymentRowByRzpOrderId.set(p.razorpay_order_id, p);
        }
      }
      if (pageRzpOrderIds.length > 0) {
        const { data: pByRzp } = await adminClient
          .from('payments')
          .select('id, order_id, razorpay_order_id, razorpay_payment_id, amount, currency, status, payment_method, error_code, error_description, captured_at, created_at')
          .in('razorpay_order_id', pageRzpOrderIds);
        for (const p of pByRzp || []) {
          if (p.razorpay_order_id && !paymentRowByRzpOrderId.has(p.razorpay_order_id)) {
            paymentRowByRzpOrderId.set(p.razorpay_order_id, p);
          }
          if (p.order_id && !paymentRowByOrderId.has(p.order_id)) {
            paymentRowByOrderId.set(p.order_id, p);
          }
        }
      }
    } catch {}
  }

  const formattedItems = pageSlice.map((o: any) => {
    const prof = profileMap.get(o.customer_id) || {};
    const pRow = paymentRowByOrderId.get(o.id) || (o.razorpay_order_id ? paymentRowByRzpOrderId.get(o.razorpay_order_id) : null) || null;
    const rawItems = Array.isArray(o.order_items) ? o.order_items : [];
    const totalItemsCount = rawItems.reduce((sum: number, it: any) => sum + Number(it.quantity || 0), 0);
    const itemsSummary = rawItems.map((it: any) => `${it.quantity}x ${it.item_name}`).join(', ');
    const stage =
      o.order_stage === 'COLLECTED' || o.order_status === 'COLLECTED' || o.order_status === 'completed'
        ? 'COLLECTED'
        : 'ORDER_PLACED';

    return {
      id: o.id,
      customer_id: o.customer_id || null,
      order_number: o.order_number,
      customer_name: prof.display_name || (prof.email ? prof.email.split('@')[0] : 'Customer'),
      customer_email: prof.email || '—',
      customer_phone: prof.phone || null,
      account_type: prof.account_type || null,
      subtotal_paise: Number(o.subtotal ?? o.total ?? 0),
      subtotal_inr: (Number(o.subtotal ?? o.total ?? 0) / 100).toFixed(2),
      amount_paise: Number(o.total || 0),
      amount_inr: (Number(o.total || 0) / 100).toFixed(2),
      currency: pRow?.currency || 'INR',
      payment_method: o.payment_method,
      payment_status: o.payment_status,
      order_stage: stage,
      razorpay_order_id: o.razorpay_order_id || pRow?.razorpay_order_id || null,
      razorpay_payment_id: o.razorpay_payment_id || pRow?.razorpay_payment_id || null,
      gateway_status: pRow?.status || (o.payment_status === 'paid' ? 'captured' : o.payment_status),
      gateway_captured_at: pRow?.captured_at || o.paid_at || null,
      error_code: pRow?.error_code || null,
      error_description: pRow?.error_description || null,
      pay_later_settled_at: o.pay_later_settled_at || null,
      pay_later_settled_via: o.pay_later_settled_via || null,
      created_at: o.created_at,
      paid_at: o.paid_at || null,
      confirmed_at: o.confirmed_at || null,
      collected_at: o.collected_at || null,
      total_items_count: totalItemsCount,
      items_summary: itemsSummary,
      items: rawItems.map((it: any) => ({
        id: it.id,
        item_name: it.item_name,
        quantity: Number(it.quantity || 0),
        unit_price: Number(it.unit_price || 0),
        line_total: Number(it.line_total || 0),
      })),
    };
  });

  const hasMore = offset + formattedItems.length < enrichedOrders.length;

  return c.json({
    success: true,
    data: {
      range: effectiveRange,
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      items: formattedItems,
      summary: {
        total_count: enrichedOrders.length,
        total_collected_paise: totalCollectedPaise,
        razorpay_paid_paise: razorpayPaidPaise,
        razorpay_count: razorpayPaidOrders.length,
        wallet_paid_paise: walletPaidPaise,
        wallet_count: walletPaidOrders.length,
        pay_later_settled_paise: payLaterSettledPaise,
        pay_later_settled_count: payLaterSettledOrders.length,
        pay_later_unpaid_paise: payLaterUnpaidPaise,
        pay_later_unpaid_count: payLaterUnpaidOrders.length,
        pay_later_total_paise: payLaterSettledPaise + payLaterUnpaidPaise,
      },
      pagination: {
        limit,
        offset,
        count: formattedItems.length,
        total_count: enrichedOrders.length,
        has_more: hasMore,
      },
    },
  });
});

adminReportsRouter.get('/teachers/:id/ledger', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const teacherId = c.req.param('id');

  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, display_name, email, phone, account_type, created_at')
    .eq('id', teacherId)
    .maybeSingle();

  if (profErr) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: profErr.message } },
      500
    );
  }

  if (!profile) {
    return c.json(
      { success: false, error: { code: 'TEACHER_NOT_FOUND', message: 'Teacher profile not found' } },
      404
    );
  }

  const { data: orders, error: ordersErr } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('customer_id', teacherId)
    .order('created_at', { ascending: false });

  if (ordersErr) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: ordersErr.message } },
      500
    );
  }

  let settlementPayments: any[] = [];
  try {
    const { data: payRows } = await adminClient
      .from('payments')
      .select('id, order_id, razorpay_order_id, razorpay_payment_id, amount, currency, status, payment_method, captured_at, created_at')
      .eq('customer_id', teacherId)
      .order('created_at', { ascending: false });
    settlementPayments = payRows || [];
  } catch {}

  const orderList = (orders || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );
  const payLaterOrders = orderList.filter((o: any) => o.payment_method === 'pay_later');
  const payLaterUnpaidPaise = payLaterOrders
    .filter((o: any) => o.payment_status !== 'paid')
    .reduce((sum: number, o: any) => sum + (o.total || 0), 0);
  const payLaterSettledPaise = payLaterOrders
    .filter((o: any) => o.payment_status === 'paid')
    .reduce((sum: number, o: any) => sum + (o.total || 0), 0);
  const onlinePaidPaise = orderList
    .filter((o: any) => o.payment_method !== 'pay_later' && o.payment_status === 'paid')
    .reduce((sum: number, o: any) => sum + (o.total || 0), 0);

  return c.json({
    success: true,
    data: {
      teacher: {
        id: profile.id,
        display_name: profile.display_name || (profile.email ? profile.email.split('@')[0] : 'Faculty Member'),
        email: profile.email || null,
        phone: profile.phone || null,
        account_type: profile.account_type || 'staff_t',
        created_at: profile.created_at,
      },
      summary: {
        total_orders_count: orderList.length,
        pay_later_orders_count: payLaterOrders.length,
        pay_later_unpaid_paise: payLaterUnpaidPaise,
        pay_later_settled_paise: payLaterSettledPaise,
        pay_later_total_paise: payLaterUnpaidPaise + payLaterSettledPaise,
        online_paid_paise: onlinePaidPaise,
      },
      orders: orderList.map((o: any) => ({
        id: o.id,
        order_number: o.order_number,
        total: o.total || 0,
        subtotal: o.subtotal || 0,
        payment_method: o.payment_method,
        payment_status: o.payment_status,
        order_stage: o.order_stage || o.order_status,
        created_at: o.created_at,
        paid_at: o.paid_at || null,
        collected_at: o.collected_at || null,
        pay_later_settled_at: o.pay_later_settled_at || null,
        pay_later_settled_via: o.pay_later_settled_via || null,
        razorpay_payment_id: o.razorpay_payment_id || null,
        items: (o.order_items || []).map((i: any) => ({
          id: i.id,
          item_name: i.item_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
          line_total: i.line_total,
        })),
      })),
      payments: settlementPayments,
    },
  });
});

adminReportsRouter.get('/funds', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: onlinePayments } = await adminClient
    .from('payments')
    .select('amount, status, payment_method, purpose')
    .eq('status', 'captured');

  const directOnlineOrderPayments = (onlinePayments || []).filter(
    (p: any) => p.payment_method !== 'wallet_recharge' && !String(p.purpose || '').startsWith('wallet_topup')
  );
  const totalOnlineCollectedPaise = directOnlineOrderPayments.reduce((acc, p: any) => acc + (p.amount || 0), 0);

  const { data: walletPaidOrders } = await adminClient
    .from('orders')
    .select('total')
    .eq('payment_method', 'wallet')
    .eq('payment_status', 'paid');

  const totalWalletPaidPaise = (walletPaidOrders || []).reduce((acc, o: any) => acc + Number(o.total || 0), 0);

  const { data: payLaterPending } = await adminClient
    .from('orders')
    .select('total')
    .eq('payment_method', 'pay_later')
    .in('payment_status', ['unpaid', 'pending']);

  const totalPendingPayLaterPaise = (payLaterPending || []).reduce((acc, o: any) => acc + (o.total || 0), 0);

  const { data: payLaterSettled } = await adminClient
    .from('orders')
    .select('total')
    .eq('payment_method', 'pay_later')
    .eq('payment_status', 'paid');

  const totalSettledPayLaterPaise = (payLaterSettled || []).reduce((acc, o: any) => acc + (o.total || 0), 0);

  return c.json({
    success: true,
    data: {
      online_collected_inr: (totalOnlineCollectedPaise / 100).toFixed(2),
      wallet_credits_used_inr: (totalWalletPaidPaise / 100).toFixed(2),
      pay_later_pending_inr: (totalPendingPayLaterPaise / 100).toFixed(2),
      pay_later_settled_inr: (totalSettledPayLaterPaise / 100).toFixed(2),
      currency: 'INR',
    },
  });
});

adminReportsRouter.get('/export', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const range = c.req.query('range') || 'monthly';
  const from = c.req.query('from');
  const to = c.req.query('to');
  const { startDate, endDate } = getDateRangeBounds(range, from, to);

  const { data: orders, error: ordersErr } = await fetchAllQueryRows(() =>
    adminClient
      .from('orders')
      .select('*, order_items(*)')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: false })
  );

  if (ordersErr) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: ordersErr.message } },
      500
    );
  }

  const orderList = (orders || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );
  const customerIds = Array.from(new Set(orderList.map((o: any) => o.customer_id).filter(Boolean)));
  const customerMap = new Map<string, any>();

  if (customerIds.length > 0) {
    const { data: profiles } = await adminClient
      .from('profiles')
      .select('id, display_name, account_type')
      .in('id', customerIds);

    const emailMap = new Map<string, string>();
    if (adminClient.auth?.admin?.listUsers) {
      try {
        const { data: userList } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
        if (userList?.users) {
          for (const u of userList.users) {
            if (u.id && u.email) {
              emailMap.set(u.id, u.email);
            }
          }
        }
      } catch {}
    }

    (profiles || []).forEach((p: any) => {
      customerMap.set(p.id, {
        ...p,
        email: emailMap.get(p.id) || p.email || null,
      });
    });
  }

  const exportData = (orderList || []).map((o: any) => {
    const prof = customerMap.get(o.customer_id);
    const itemsSummary = Array.isArray(o.order_items) && o.order_items.length > 0
      ? o.order_items.map((it: any) => `${it.quantity || 1}x ${it.item_name || 'Item'}`).join(', ')
      : '—';
    const paymentStatusLabel = o.payment_method === 'pay_later'
      ? 'paylater'
      : (o.payment_status === 'paid' ? 'paid' : (o.payment_status || 'unpaid'));

    return {
      'Order No': o.order_number || o.id,
      'Payment Date': formatKolkataDate(o.paid_at || o.created_at),
      'Customer Name': prof?.display_name || 'Customer',
      'Order Items': itemsSummary,
      'Total Bill Amount': Number(((o.total || 0) / 100).toFixed(2)),
      'Payment Status': paymentStatusLabel,
    };
  });

  const totalPaise = (orderList || []).reduce((sum: number, o: any) => sum + (o.total || 0), 0);
  const rowsWithTotal =
    exportData.length > 0
      ? [
          ...exportData,
          {
            'Order No': 'Total Amount',
            'Payment Date': '',
            'Customer Name': '',
            'Order Items': '',
            'Total Bill Amount': Number((totalPaise / 100).toFixed(2)),
            'Payment Status': '',
          },
        ]
      : [
          {
            'Order No': 'No orders in range',
            'Payment Date': '—',
            'Customer Name': '—',
            'Order Items': '—',
            'Total Bill Amount': 0,
            'Payment Status': '—',
          },
        ];

  const workbook = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rowsWithTotal);
  XLSX.utils.book_append_sheet(workbook, ws, 'Orders');

  const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
  const filename = `cafteria-orders-export-${range}-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new Response(excelBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
});

function getIstDateBoundsFromStrings(startStr: string, endStr: string): { startDate: Date; endDate: Date } | null {
  const sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startStr.trim());
  const eMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endStr.trim());
  if (!sMatch || !eMatch) return null;

  const sy = Number(sMatch[1]);
  const sm = Number(sMatch[2]) - 1;
  const sd = Number(sMatch[3]);
  const ey = Number(eMatch[1]);
  const em = Number(eMatch[2]) - 1;
  const ed = Number(eMatch[3]);

  const startDate = getIstMidnightUtc(sy, sm, sd);
  const endNextMidnight = getIstMidnightUtc(ey, em, ed + 1);
  const endDate = new Date(endNextMidnight.getTime() - 1);
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || startDate > endDate) {
    return null;
  }
  return { startDate, endDate };
}

function formatShortIstDate(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return dateStr;
  const utc = getIstMidnightUtc(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
  return utc.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function aggregateSalesSheet(orders: any[]) {
  const validOrders = (orders || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );

  const razorpayFoodPaise = validOrders
    .filter((o: any) => o.payment_method === 'razorpay' && o.payment_status === 'paid')
    .reduce((sum, o: any) => sum + Number(o.total || 0), 0);

  const walletSpentPaise = validOrders
    .filter((o: any) => o.payment_method === 'wallet' && o.payment_status === 'paid')
    .reduce((sum, o: any) => sum + Number(o.total || 0), 0);

  const grouped = new Map<
    string,
    {
      item_name: string;
      count: number;
      unit_price: number;
      total_rate: number;
    }
  >();

  for (const order of validOrders) {
    const orderItems = Array.isArray((order as any).order_items) ? (order as any).order_items : [];
    for (const line of orderItems) {
      const name = String(line?.item_name || 'Item').trim() || 'Item';
      const qty = Math.max(0, Number(line?.quantity || 0));
      if (qty <= 0) continue;
      const lineTotal = Number(line?.line_total || 0);
      const unitPrice = Number(line?.unit_price || (qty > 0 ? Math.round(lineTotal / qty) : 0));
      const key = `${name.toLowerCase()}::${unitPrice}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += qty;
        existing.total_rate = existing.unit_price * existing.count;
      } else {
        grouped.set(key, {
          item_name: name,
          count: qty,
          unit_price: unitPrice,
          total_rate: unitPrice * qty,
        });
      }
    }
  }

  const items = Array.from(grouped.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.item_name.localeCompare(b.item_name);
  });

  const totalIncomePaise = items.reduce((sum, item) => sum + item.total_rate, 0);

  return {
    ordersCount: validOrders.length,
    items,
    totalIncomePaise,
    razorpayFoodPaise,
    walletSpentPaise,
  };
}

adminReportsRouter.get('/today-sales-sheet', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { startDate, endDate } = getDateRangeBounds('daily');

  const { data: orders, error: ordersErr } = await fetchAllQueryRows(() =>
    adminClient
      .from('orders')
      .select('id, total, payment_status, payment_method, created_at, order_items(menu_item_id, item_name, unit_price, quantity, line_total)')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: true })
  );

  if (ordersErr) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: ordersErr.message } },
      500
    );
  }

  const summary = aggregateSalesSheet(orders || []);
  const now = new Date();
  const dateLabel = now.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return c.json({
    success: true,
    data: {
      date_label: dateLabel,
      generated_at_label: timeLabel,
      orders_count: summary.ordersCount,
      items: summary.items,
      total_income_paise: summary.totalIncomePaise,
      razorpay_food_paise: summary.razorpayFoodPaise,
      wallet_spent_paise: summary.walletSpentPaise,
    },
  });
});

adminReportsRouter.get('/sales-sheet', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const mode = (c.req.query('mode') || 'day').toLowerCase();
  const nowIst = toIstParts(new Date());
  const todayStr = nowIst.dateKey;

  let startDate: Date;
  let endDate: Date;
  let periodLabel = '';
  let selectedDateSet: Set<string> | null = null;

  if (mode === 'day') {
    const d = c.req.query('date') || todayStr;
    const bounds = getIstDateBoundsFromStrings(d, d);
    if (!bounds) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Invalid date selected' } },
        400
      );
    }
    startDate = bounds.startDate;
    endDate = bounds.endDate;
    periodLabel = formatShortIstDate(d);
  } else if (mode === 'hour') {
    const d = c.req.query('date') || todayStr;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.trim());
    if (!m) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Invalid date for hour range' } },
        400
      );
    }
    const startHr = Math.min(23, Math.max(0, parseInt(c.req.query('start_hour') ?? '0', 10) || 0));
    const endHr = Math.min(23, Math.max(startHr, parseInt(c.req.query('end_hour') ?? String(startHr), 10) || startHr));
    const dayMidnight = getIstMidnightUtc(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    startDate = new Date(dayMidnight.getTime() + startHr * 60 * 60 * 1000);
    endDate = new Date(dayMidnight.getTime() + (endHr + 1) * 60 * 60 * 1000 - 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    periodLabel = `${formatShortIstDate(d)} (${pad(startHr)}:00-${pad(endHr)}:59)`;
  } else if (mode === 'week' || mode === 'range') {
    const s = c.req.query('start_date') || todayStr;
    const e = c.req.query('end_date') || s;
    const bounds = getIstDateBoundsFromStrings(s, e);
    if (!bounds) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Invalid start or end date' } },
        400
      );
    }
    startDate = bounds.startDate;
    endDate = bounds.endDate;
    periodLabel = s === e ? formatShortIstDate(s) : `${formatShortIstDate(s)} - ${formatShortIstDate(e)}`;
  } else if (mode === 'month') {
    const monthStr = c.req.query('month') || todayStr.slice(0, 7);
    const m = /^(\d{4})-(\d{2})$/.exec(monthStr.trim());
    if (!m) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Invalid month (expected YYYY-MM)' } },
        400
      );
    }
    const year = Number(m[1]);
    const monthIdx = Number(m[2]) - 1;
    startDate = getIstMidnightUtc(year, monthIdx, 1);
    endDate = new Date(getIstMidnightUtc(year, monthIdx + 1, 1).getTime() - 1);
    const midMonth = new Date(Date.UTC(year, monthIdx, 15));
    periodLabel = midMonth.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'long',
      year: 'numeric',
    });
  } else if (mode === 'dates') {
    const rawDates = (c.req.query('dates') || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
    const uniqueSorted = Array.from(new Set(rawDates)).sort();
    if (uniqueSorted.length === 0) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Select at least one valid date' } },
        400
      );
    }
    selectedDateSet = new Set(uniqueSorted);
    const bounds = getIstDateBoundsFromStrings(uniqueSorted[0]!, uniqueSorted[uniqueSorted.length - 1]!);
    if (!bounds) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Invalid date selection' } },
        400
      );
    }
    startDate = bounds.startDate;
    endDate = bounds.endDate;
    const formatted = uniqueSorted.map((d) => {
      const part = formatShortIstDate(d).split(' ').slice(0, 2).join(' ');
      return part;
    });
    periodLabel = formatted.length <= 4 ? formatted.join(', ') : `${formatted.slice(0, 3).join(', ')} +${formatted.length - 3} more`;
  } else {
    return c.json(
      { success: false, error: { code: 'INVALID_DATE_FILTER', message: 'Unsupported sales sheet mode' } },
      400
    );
  }

  const { data: orders, error: ordersErr } = await fetchAllQueryRows(() =>
    adminClient
      .from('orders')
      .select('id, total, payment_status, payment_method, created_at, order_items(menu_item_id, item_name, unit_price, quantity, line_total)')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: true })
  );

  if (ordersErr) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: ordersErr.message } },
      500
    );
  }

  let filteredOrders = orders || [];
  if (selectedDateSet) {
    filteredOrders = filteredOrders.filter((o: any) => {
      const dateKey = toIstParts(o.created_at).dateKey;
      return selectedDateSet!.has(dateKey);
    });
  }

  const summary = aggregateSalesSheet(filteredOrders);
  const now = new Date();
  const timeLabel = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return c.json({
    success: true,
    data: {
      title: 'SALES DATASHEET',
      mode,
      date_label: periodLabel,
      generated_at_label: timeLabel,
      orders_count: summary.ordersCount,
      items: summary.items,
      total_income_paise: summary.totalIncomePaise,
      razorpay_food_paise: summary.razorpayFoodPaise,
      wallet_spent_paise: summary.walletSpentPaise,
    },
  });
});

adminReportsRouter.get('/wallet-accounting', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const range = c.req.query('range') || 'all';
  const from = c.req.query('from');
  const to = c.req.query('to');
  const effectiveRange = range === 'custom' && !from ? 'all' : range;
  const { startDate, endDate } = getDateRangeBounds(effectiveRange, from, to);

  const [walletsRes, txRes, ordersRes] = await Promise.all([
    fetchAllQueryRows(() =>
      adminClient
        .from('wallets')
        .select('user_id, balance_paise, total_topped_up_paise, total_spent_paise, total_refunded_paise, updated_at')
    ),
    fetchAllQueryRows(() => {
      let q = adminClient
        .from('wallet_transactions')
        .select('*')
        .order('created_at', { ascending: false });
      if (effectiveRange !== 'all' || from || to) {
        q = q.gte('created_at', startDate.toISOString()).lte('created_at', endDate.toISOString());
      }
      return q;
    }),
    fetchAllQueryRows(() => {
      let q = adminClient
        .from('orders')
        .select('id, total, payment_method, payment_status, order_status, order_stage, created_at');
      if (effectiveRange !== 'all' || from || to) {
        q = q.gte('created_at', startDate.toISOString()).lte('created_at', endDate.toISOString());
      }
      return q;
    }),
  ]);

  if (walletsRes.error || txRes.error || ordersRes.error) {
    return c.json(
      {
        success: false,
        error: {
          code: 'QUERY_FAILED',
          message: walletsRes.error?.message || txRes.error?.message || ordersRes.error?.message || 'Query failed',
        },
      },
      500
    );
  }

  const walletRows = walletsRes.data || [];
  const unspentLiabilityPaise = walletRows.reduce((sum: number, w: any) => sum + Number(w.balance_paise || 0), 0);
  const activeWalletsCount = walletRows.filter((w: any) => Number(w.balance_paise || 0) > 0).length;

  const txRows = txRes.data || [];
  const storeCashTopups = txRows.filter((t: any) => t.entry_type === 'topup_store_cash');
  const onlineFriendTopups = txRows.filter((t: any) => t.entry_type === 'topup_friend_razorpay');
  const onlineSelfTopups = txRows.filter((t: any) => t.entry_type === 'topup_self_razorpay');
  const refundEntries = txRows.filter((t: any) => t.entry_type === 'order_refund');

  const storeCashPaise = storeCashTopups.reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);
  const onlineFriendPaise = onlineFriendTopups.reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);
  const onlineSelfPaise = onlineSelfTopups.reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);
  const onlineTopupPaise = onlineFriendPaise + onlineSelfPaise;
  const totalCashIntakePaise = storeCashPaise + onlineTopupPaise;
  const estimatedGatewayFeePaise = Math.round(onlineTopupPaise * 0.0236);
  const refundedToWalletPaise = refundEntries.reduce((s: number, t: any) => s + Number(t.amount_paise || 0), 0);

  const validOrders = (ordersRes.data || []).filter(
    (o: any) =>
      o.order_status !== 'cancelled' &&
      o.order_stage !== 'CANCELLED' &&
      o.payment_status !== 'refunded' &&
      (o.payment_status === 'paid' || o.payment_method === 'pay_later')
  );
  const directRazorpaySales = validOrders.filter(
    (o: any) => o.payment_method === 'razorpay' && o.payment_status === 'paid'
  );
  const walletSales = validOrders.filter(
    (o: any) => o.payment_method === 'wallet' && o.payment_status === 'paid'
  );
  const payLaterSettled = validOrders.filter(
    (o: any) => o.payment_method === 'pay_later' && o.payment_status === 'paid'
  );
  const payLaterPending = validOrders.filter(
    (o: any) => o.payment_method === 'pay_later' && o.payment_status !== 'paid'
  );

  const directRazorpayPaise = directRazorpaySales.reduce((s: number, o: any) => s + Number(o.total || 0), 0);
  const walletOrderPaise = walletSales.reduce((s: number, o: any) => s + Number(o.total || 0), 0);
  const payLaterSettledPaise = payLaterSettled.reduce((s: number, o: any) => s + Number(o.total || 0), 0);
  const payLaterPendingPaise = payLaterPending.reduce((s: number, o: any) => s + Number(o.total || 0), 0);
  const realizedFoodSalesPaise = directRazorpayPaise + walletOrderPaise + payLaterSettledPaise;

  const recentTopupsSlice = txRows.slice(0, 60);
  const profileIds = Array.from(
    new Set(recentTopupsSlice.flatMap((r: any) => [r.wallet_user_id, r.actor_user_id]).filter(Boolean))
  );
  const nameMap = new Map<string, { display_name?: string; email?: string }>();
  if (profileIds.length > 0) {
    try {
      const { data: profs } = await adminClient
        .from('profiles')
        .select('id, display_name, email')
        .in('id', profileIds);
      for (const p of profs || []) nameMap.set(p.id, p);
    } catch {}
  }

  const recentTransactions = recentTopupsSlice.map((t: any) => {
    const owner = nameMap.get(t.wallet_user_id);
    const actor = t.actor_user_id ? nameMap.get(t.actor_user_id) : null;
    return {
      ...t,
      wallet_user_name: owner?.display_name || (owner?.email ? owner.email.split('@')[0] : 'Student'),
      actor_name: actor?.display_name || (actor?.email ? actor.email.split('@')[0] : null),
    };
  });

  return c.json({
    success: true,
    data: {
      range: effectiveRange,
      unspent_wallet_liability: {
        total_paise: unspentLiabilityPaise,
        active_wallets_count: activeWalletsCount,
        total_wallets_count: walletRows.length,
      },
      cash_intake: {
        total_paise: totalCashIntakePaise,
        store_cash_paise: storeCashPaise,
        store_cash_count: storeCashTopups.length,
        online_razorpay_paise: onlineTopupPaise,
        online_friend_paise: onlineFriendPaise,
        online_self_paise: onlineSelfPaise,
        online_razorpay_count: onlineFriendTopups.length + onlineSelfTopups.length,
        estimated_gateway_fee_paise: estimatedGatewayFeePaise,
      },
      realized_food_sales: {
        total_paise: realizedFoodSalesPaise,
        direct_razorpay_paise: directRazorpayPaise,
        direct_razorpay_count: directRazorpaySales.length,
        wallet_orders_paise: walletOrderPaise,
        wallet_orders_count: walletSales.length,
        pay_later_settled_paise: payLaterSettledPaise,
        pay_later_unpaid_paise: payLaterPendingPaise,
      },
      refunded_to_wallet_paise: refundedToWalletPaise,
      refunded_count: refundEntries.length,
      recent_transactions: recentTransactions,
    },
  });
});

