import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import { isOrderQrExpired, getQrExpiryConfig, formatCutoffTimeLabel } from '../utils/orderExpiry';
import { sanitizeReceiptItems } from '../lib/razorpayOrderPayment';
import { cancelPaidOrderToWallet } from '../lib/walletLedger';

function resolveNormalizedOrderStage(order: any): 'ORDER_PLACED' | 'READY_TO_PICK' | 'COLLECTED' | 'CANCELLED' {
  if (order?.order_stage === 'CANCELLED' || order?.order_status === 'cancelled' || order?.payment_status === 'refunded') {
    return 'CANCELLED';
  }
  if (order?.order_stage === 'COLLECTED' || order?.order_status === 'completed' || order?.order_status === 'COLLECTED') {
    return 'COLLECTED';
  }
  return 'ORDER_PLACED';
}

const OrderStatusUpdateSchema = z.object({
  status: z.enum([
    'ORDER_PLACED',
    'COLLECTED',
    'pending',
    'confirmed',
    'preparing',
    'completed',
  ]),
});

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function resolveIstDayBoundsIso(dateParam: string): { startIso: string; endIso: string; date: string } | null {
  const trimmed = dateParam.trim().toLowerCase();
  let year: number;
  let monthIdx: number;
  let day: number;
  let resolvedDate: string;

  if (trimmed === 'today') {
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    year = nowIst.getUTCFullYear();
    monthIdx = nowIst.getUTCMonth();
    day = nowIst.getUTCDate();
    resolvedDate = nowIst.toISOString().slice(0, 10);
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) return null;
    year = Number(match[1]);
    monthIdx = Number(match[2]) - 1;
    day = Number(match[3]);
    const check = new Date(Date.UTC(year, monthIdx, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== monthIdx ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    resolvedDate = trimmed;
  }

  const startMs = Date.UTC(year, monthIdx, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000 - 1;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
    date: resolvedDate,
  };
}

export const adminOrdersRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

adminOrdersRouter.use('*', requireAuth);

adminOrdersRouter.get('/', requireRole(['developer', 'admin', 'staff']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient || typeof adminClient.from !== 'function') {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const stageFilter = c.req.query('stage') || c.req.query('status') || 'all';
  const search = c.req.query('search')?.trim();
  const dateParam = c.req.query('date')?.trim();
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') || '200', 10), 1), 1000);
  const offset = Math.max(parseInt(c.req.query('offset') || '0', 10), 0);

  let dateRange: { startIso: string; endIso: string; date: string } | null = null;
  if (dateParam && dateParam.toLowerCase() !== 'all') {
    dateRange = resolveIstDayBoundsIso(dateParam);
    if (!dateRange) {
      return c.json(
        {
          success: false,
          error: { code: 'INVALID_DATE', message: 'Expected date as "today" or YYYY-MM-DD' },
        },
        400
      );
    }
  }

  let query = adminClient
    .from('orders')
    .select('*, order_items(*)');

  if (dateRange) {
    query = query.gte('created_at', dateRange.startIso).lte('created_at', dateRange.endIso);
  }

  if (stageFilter !== 'all') {
    if (stageFilter === 'ORDER_PLACED') {
      query = query.in('order_status', ['ORDER_PLACED', 'pending', 'confirmed', 'preparing', 'READY_TO_PICK', 'ready_for_pickup']);
    } else if (stageFilter === 'COLLECTED') {
      query = query.in('order_status', ['COLLECTED', 'completed']);
    } else if (stageFilter === 'CANCELLED') {
      query = query.eq('order_status', 'cancelled');
    } else {
      query = query.eq('order_status', stageFilter);
    }
  }

  if (search) {
    query = query.ilike('order_number', `%${search}%`);
  }

  const { data: orders, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const customerIds = Array.from(
    new Set((orders || []).map((o: any) => o.customer_id).filter(Boolean))
  );

  const profilesMap = new Map<string, { display_name?: string; account_type?: string }>();
  if (customerIds.length > 0) {
    try {
      const { data: profiles } = await adminClient
        .from('profiles')
        .select('id, display_name, account_type')
        .in('id', customerIds);

      (profiles || []).forEach((p: any) => {
        profilesMap.set(p.id, p);
      });
    } catch {}
  }

  const validOrders = (orders || []).filter(
    (o: any) =>
      o.payment_status === 'paid' ||
      o.payment_status === 'refunded' ||
      o.order_status === 'cancelled' ||
      o.payment_method === 'pay_later'
  );

  const formatted = validOrders.map((o: any) => {
    const profile = profilesMap.get(o.customer_id);
    const stage = resolveNormalizedOrderStage(o);
    return {
      ...o,
      order_stage: stage,
      order_status: stage,
      items: sanitizeReceiptItems(o.order_items || [], o.subtotal ?? o.total),
      customer_name: profile?.display_name || 'Customer',
      customer_account_type: profile?.account_type || 'student',
    };
  });

  const totalItemsCount = formatted.reduce(
    (sum: number, ord: any) =>
      sum +
      (Array.isArray(ord.items)
        ? ord.items.reduce((acc: number, item: any) => acc + Number(item?.quantity || 0), 0)
        : 0),
    0
  );

  return c.json({
    success: true,
    data: formatted,
    pagination: {
      limit,
      offset,
      count: formatted.length,
      total_items_count: totalItemsCount,
      date: dateRange?.date || null,
    },
  });
});

adminOrdersRouter.get('/:id/receipt', requireRole(['developer', 'admin', 'staff', 'printer']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const orderId = c.req.param('id');

  if (!adminClient || typeof adminClient.from !== 'function') {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: order, error } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle();

  if (error || !order) {
    return c.json(
      { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
      404
    );
  }

  let customerName = 'Customer';
  let accountType = 'student';
  let customerEmail = null;

  if (order.customer_id) {
    try {
      const { data: profile } = await adminClient
        .from('profiles')
        .select('display_name, account_type')
        .eq('id', order.customer_id)
        .maybeSingle();
      if (profile) {
        customerName = profile.display_name || customerName;
        accountType = profile.account_type || accountType;
      }
      if (adminClient.auth?.admin?.getUserById) {
        try {
          const { data: userData } = await adminClient.auth.admin.getUserById(order.customer_id);
          if (userData?.user?.email) {
            customerEmail = userData.user.email;
          }
        } catch {}
      }
    } catch {}
  }

  const stage = order.order_stage === 'COLLECTED' || order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED';

  return c.json({
    success: true,
    data: {
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      paid_at: order.paid_at,
      payment_method: order.payment_method || 'counter_cash',
      payment_status: order.payment_status,
      order_stage: stage,
      order_status: stage,
      subtotal: order.subtotal,
      total: order.total,
      qr_verification_token: order.qr_verification_token,
      collected_at: order.collected_at,
      collected_by: order.collected_by,
      customer: {
        id: order.customer_id,
        display_name: customerName,
        email: customerEmail,
        account_type: accountType,
      },
      items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total).map((i: any) => ({
        id: i.id,
        item_name: i.item_name,
        unit_price: i.unit_price,
        quantity: i.quantity,
        line_total: i.line_total,
      })),
      canteen: {
        name: 'Cafteria College Canteen',
        campus: 'Campus Main Facility',
        address: 'Student Centre, Food Court Level 1',
        notice: 'Official Cafteria Receipt.',
      },
    },
  });
});

adminOrdersRouter.get('/:id', requireRole(['developer', 'admin', 'staff']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const orderId = c.req.param('id');

  if (!adminClient || typeof adminClient.from !== 'function') {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: order, error } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle();

  if (error || !order) {
    return c.json(
      { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
      404
    );
  }

  let customerProfile: { display_name?: string; account_type?: string } | null = null;
  if (order.customer_id) {
    try {
      const { data: profile } = await adminClient
        .from('profiles')
        .select('display_name, account_type')
        .eq('id', order.customer_id)
        .maybeSingle();
      customerProfile = profile;
    } catch {}
  }

  const stage = order.order_stage === 'COLLECTED' || order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED';

  return c.json({
    success: true,
    data: {
      ...order,
      order_stage: stage,
      order_status: stage,
      items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
      customer_name: customerProfile?.display_name || 'Customer',
      customer_account_type: customerProfile?.account_type || 'student',
    },
  });
});

adminOrdersRouter.post('/:id/ready', requireRole(['developer', 'admin', 'staff']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const orderId = c.req.param('id');

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  if (typeof adminClient.rpc === 'function') {
    try {
      const { data: rpcResult, error: rpcErr } = await adminClient.rpc('mark_order_ready', {
        p_order_id: orderId,
      });

      if (!rpcErr && rpcResult) {
        return c.json({
          success: true,
          data: rpcResult,
        });
      }

      if (rpcErr) {
        const errMsg = rpcErr.message || '';
        if (errMsg.includes('ERR_ALREADY_COLLECTED')) {
          return c.json(
            { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
            400
          );
        }
        if (errMsg.includes('ERR_ORDER_UNPAID')) {
          return c.json(
            { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot mark unpaid order as ready' } },
            400
          );
        }
        if (errMsg.includes('ERR_ORDER_NOT_FOUND')) {
          return c.json(
            { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
            404
          );
        }
      }
    } catch {}
  }

  if (typeof adminClient.from !== 'function') {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database operation failed' } },
      500
    );
  }

  const { data: order, error: orderErr } = await adminClient
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr || !order) {
    return c.json(
      { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
      404
    );
  }

  const currentStage = order.order_stage || (order.order_status === 'ready_for_pickup' || order.order_status === 'READY_TO_PICK' ? 'READY_TO_PICK' : order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED');

  if (currentStage === 'COLLECTED') {
    return c.json(
      { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
      400
    );
  }

  if (order.payment_status !== 'paid') {
    return c.json(
      { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot mark unpaid order as ready' } },
      400
    );
  }

  const now = new Date().toISOString();
  const { data: updated, error: updateErr } = await adminClient
    .from('orders')
    .update({
      order_stage: 'READY_TO_PICK',
      order_status: 'READY_TO_PICK',
      ready_at: now,
      updated_at: now,
    })
    .eq('id', orderId)
    .select('*, order_items(*)')
    .single();

  if (updateErr) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: {
      ...updated,
      order_stage: 'READY_TO_PICK',
      order_status: 'READY_TO_PICK',
      items: updated.order_items || [],
    },
  });
});

adminOrdersRouter.patch(
  '/:id/status',
  requireRole(['developer', 'admin', 'staff']),
  zValidator('json', OrderStatusUpdateSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const orderId = c.req.param('id');
    const { status: targetStatus } = c.req.valid('json');

    if (!adminClient || typeof adminClient.from !== 'function') {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const { data: order, error: orderErr } = await adminClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return c.json(
        { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
        404
      );
    }

    const currentStatus = order.order_status;
    const currentStage = order.order_stage || (currentStatus === 'ready_for_pickup' || currentStatus === 'READY_TO_PICK' ? 'READY_TO_PICK' : currentStatus === 'completed' || currentStatus === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED');

    if (currentStatus === targetStatus || currentStage === targetStatus) {
      return c.json({ success: true, data: order });
    }

    if (currentStage === 'COLLECTED' || currentStatus === 'completed') {
      return c.json(
        {
          success: false,
          error: {
            code: 'INVALID_TRANSITION',
            message: `Terminal status "${currentStatus}" cannot be modified`,
          },
        },
        400
      );
    }

    const validTransitions: Record<string, string[]> = {
      pending: ['confirmed', 'ORDER_PLACED', 'COLLECTED'],
      confirmed: ['preparing', 'ORDER_PLACED', 'COLLECTED'],
      preparing: ['COLLECTED'],
      ORDER_PLACED: ['COLLECTED', 'completed', 'confirmed', 'preparing'],
      ready_for_pickup: ['completed', 'COLLECTED'],
      READY_TO_PICK: ['COLLECTED', 'completed'],
      completed: [],
      COLLECTED: [],
    };

    if (!validTransitions[currentStatus]?.includes(targetStatus)) {
      return c.json(
        {
          success: false,
          error: {
            code: 'INVALID_TRANSITION',
            message: `Transition from "${currentStatus}" to "${targetStatus}" is not permitted`,
          },
        },
        400
      );
    }

    const now = new Date().toISOString();
    const updatePayload: Record<string, any> = {
      order_status: targetStatus,
      updated_at: now,
    };

    if (targetStatus === 'COLLECTED' || targetStatus === 'completed') {
      updatePayload.order_stage = 'COLLECTED';
      updatePayload.order_status = 'COLLECTED';
      updatePayload.completed_at = now;
      updatePayload.collected_at = now;
      updatePayload.qr_consumed_at = now;
      updatePayload.collected_by = c.get('user').id;
    } else if (targetStatus === 'ORDER_PLACED') {
      updatePayload.order_stage = 'ORDER_PLACED';
      updatePayload.order_status = 'ORDER_PLACED';
    } else if (targetStatus === 'confirmed') {
      updatePayload.confirmed_at = now;
    } else if (targetStatus === 'preparing') {
      updatePayload.preparing_at = now;
    }

    const { data: updatedOrder, error: updateErr } = await adminClient
      .from('orders')
      .update(updatePayload)
      .eq('id', orderId)
      .select('*, order_items(*)')
      .single();

    if (updateErr) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
        500
      );
    }

    const resStage = updatedOrder.order_stage || (updatedOrder.order_status === 'ready_for_pickup' || updatedOrder.order_status === 'READY_TO_PICK' ? 'READY_TO_PICK' : updatedOrder.order_status === 'completed' || updatedOrder.order_status === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED');

    return c.json({
      success: true,
      data: {
        ...updatedOrder,
        order_stage: resStage,
        order_status: updatedOrder.order_status,
        items: updatedOrder.order_items || [],
      },
    });
  }
);

const VerifyQrSchema = z.object({
  qr_token: z.string().trim().min(5, 'QR verification token is required'),
});

async function findOrderByQrOrOrderNumber(adminClient: any, token: string) {
  const { data: order, error } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('qr_verification_token', token)
    .maybeSingle();

  if (order) {
    return { order, error: null };
  }

  try {
    const { data: byNumber } = await adminClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('order_number', token)
      .maybeSingle();
    if (byNumber) {
      return { order: byNumber, error: null };
    }
  } catch {}

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    try {
      const { data: byId } = await adminClient
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', token)
        .maybeSingle();
      if (byId) {
        return { order: byId, error: null };
      }
    } catch {}
  }

  return { order: null, error };
}

adminOrdersRouter.post(
  '/verify-qr',
  requireRole(['developer', 'admin', 'staff', 'printer']),
  zValidator('json', VerifyQrSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const { qr_token } = c.req.valid('json');

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    if (typeof adminClient.rpc === 'function') {
      try {
        const { data: rpcResult, error: rpcErr } = await adminClient.rpc('verify_qr_token', {
          p_qr_token: qr_token,
        });

        if (!rpcErr && rpcResult) {
          return c.json({
            success: true,
            data: {
              ...rpcResult,
              items: sanitizeReceiptItems(rpcResult.items || [], rpcResult.subtotal ?? rpcResult.total),
            },
          });
        }

        if (rpcErr && rpcErr.message?.includes('ERR_INVALID_QR_TOKEN')) {
          return c.json(
            { success: false, error: { code: 'INVALID_QR_TOKEN', message: rpcErr.message } },
            404
          );
        }
      } catch {}
    }

    if (typeof adminClient.from !== 'function') {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database operation failed' } },
        500
      );
    }

    const { order, error: orderErr } = await findOrderByQrOrOrderNumber(adminClient, qr_token);

    if (orderErr || !order) {
      return c.json(
        { success: false, error: { code: 'INVALID_QR_TOKEN', message: 'Order with this QR token was not found' } },
        404
      );
    }

    let customerProfile: { display_name?: string; account_type?: string } | null = null;
    if (order.customer_id) {
      try {
        const { data: profile } = await adminClient
          .from('profiles')
          .select('display_name, account_type')
          .eq('id', order.customer_id)
          .maybeSingle();
        customerProfile = profile;
      } catch {}
    }

    const stage = resolveNormalizedOrderStage(order);
    let isEligible = false;
    let ineligibilityReason: string | null = null;
    const qrConfig = await getQrExpiryConfig(adminClient);
    const isExpired = isOrderQrExpired(order.created_at, new Date(), qrConfig);

    if (stage === 'CANCELLED') {
      isEligible = false;
      ineligibilityReason = 'Order was cancelled and refunded to wallet';
    } else if (order.payment_status !== 'paid' && order.payment_method !== 'pay_later') {
      isEligible = false;
      ineligibilityReason = 'Order has not been paid yet';
    } else if (stage === 'COLLECTED' || order.qr_consumed_at) {
      isEligible = false;
      ineligibilityReason = 'Order already collected';
    } else if (isExpired) {
      isEligible = false;
      ineligibilityReason = qrConfig.mode === 'duration_hours'
        ? `Order pickup pass expired after ${qrConfig.duration_hours} hours.`
        : `Order pickup pass expired at ${formatCutoffTimeLabel(qrConfig.cutoff_time)}. Uncollected meal closed.`;
    } else {
      isEligible = true;
      ineligibilityReason = null;
    }

    return c.json({
      success: true,
      data: {
        order_id: order.id,
        order_number: order.order_number,
        order_stage: stage,
        order_status: stage,
        payment_status: order.payment_status,
        payment_method: order.payment_method || 'razorpay',
        total: order.total,
        subtotal: order.subtotal,
        paid_at: order.paid_at,
        ready_at: order.ready_at,
        collected_at: order.collected_at,
        collected_by: order.collected_by,
        qr_verification_token: order.qr_verification_token,
        qr_consumed_at: order.qr_consumed_at,
        created_at: order.created_at,
        customer: {
          id: order.customer_id,
          display_name: customerProfile?.display_name || 'Customer',
          account_type: customerProfile?.account_type || 'student',
        },
        items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
        is_expired: isExpired,
        is_eligible_for_collection: isEligible,
        ineligibility_reason: ineligibilityReason,
      },
    });
  }
);

const CollectQrSchema = z.object({
  qr_token: z.string().trim().min(1, 'QR verification token is required'),
});

adminOrdersRouter.post(
  '/collect-qr',
  requireRole(['developer', 'admin', 'staff', 'printer']),
  zValidator('json', CollectQrSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const adminUser = c.get('user');
    const { qr_token } = c.req.valid('json');

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    if (typeof adminClient.from !== 'function') {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database operation failed' } },
        500
      );
    }

    const { order, error: orderErr } = await findOrderByQrOrOrderNumber(adminClient, qr_token);

    if (orderErr || !order) {
      return c.json(
        { success: false, error: { code: 'INVALID_QR_TOKEN', message: 'Order with this QR token was not found' } },
        404
      );
    }

    const stage = resolveNormalizedOrderStage(order);

    if (stage === 'CANCELLED') {
      return c.json(
        { success: false, error: { code: 'ORDER_CANCELLED', message: 'Cancelled orders cannot be collected' } },
        400
      );
    }

    if (stage === 'COLLECTED' || order.qr_consumed_at) {
      return c.json(
        { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
        400
      );
    }

    const qrConfigCollect = await getQrExpiryConfig(adminClient);
    if (isOrderQrExpired(order.created_at, new Date(), qrConfigCollect)) {
      return c.json(
        {
          success: false,
          error: {
            code: 'QR_EXPIRED',
            message: qrConfigCollect.mode === 'duration_hours'
              ? `Order pickup pass expired after ${qrConfigCollect.duration_hours} hours.`
              : `Order pickup pass expired at ${formatCutoffTimeLabel(qrConfigCollect.cutoff_time)}. Uncollected order cannot be collected.`,
          },
        },
        400
      );
    }

    if (order.payment_status !== 'paid' && order.payment_method !== 'pay_later') {
      return c.json(
        { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot collect unpaid order' } },
        400
      );
    }

    if (typeof adminClient.rpc === 'function') {
      try {
        const { data: rpcResult, error: rpcErr } = await adminClient.rpc('confirm_order_collection', {
          p_order_id: order.id,
          p_admin_id: adminUser.id,
        });

        if (!rpcErr && rpcResult) {
          return c.json({
            success: true,
            data: {
              ...order,
              ...rpcResult,
              order_stage: 'COLLECTED',
              order_status: 'COLLECTED',
              items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
            },
          });
        }
      } catch {}

      try {
        const { data: rpcResult, error: rpcErr } = await adminClient.rpc('collect_order', {
          p_order_id: order.id,
          p_operator_id: adminUser.id,
        });

        if (!rpcErr && rpcResult) {
          return c.json({
            success: true,
            data: {
              ...order,
              ...rpcResult,
              order_stage: 'COLLECTED',
              order_status: 'COLLECTED',
              items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
            },
          });
        }
      } catch {}
    }

    const now = new Date().toISOString();
    const { data: updatedOrder, error: updateErr } = await adminClient
      .from('orders')
      .update({
        order_stage: 'COLLECTED',
        order_status: 'COLLECTED',
        completed_at: now,
        collected_at: now,
        qr_consumed_at: now,
        collected_by: adminUser.id,
        updated_at: now,
      })
      .eq('id', order.id)
      .select('*, order_items(*)')
      .single();

    if (updateErr) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        ...updatedOrder,
        order_stage: 'COLLECTED',
        order_status: 'COLLECTED',
        items: sanitizeReceiptItems(updatedOrder.order_items || [], updatedOrder.subtotal ?? updatedOrder.total),
      },
    });
  }
);

adminOrdersRouter.post('/:id/collect', requireRole(['developer', 'admin', 'staff', 'printer']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const adminUser = c.get('user');
  const orderId = c.req.param('id');

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  if (typeof adminClient.from === 'function') {
    const { data: existingOrder } = await adminClient
      .from('orders')
      .select('created_at, order_stage, order_status, qr_consumed_at')
      .eq('id', orderId)
      .maybeSingle();

    if (existingOrder && isOrderQrExpired(existingOrder.created_at)) {
      return c.json(
        { success: false, error: { code: 'QR_EXPIRED', message: 'Order pickup pass expired at 10:00 PM IST. Uncollected order cannot be collected.' } },
        400
      );
    }
  }

  if (typeof adminClient.rpc === 'function') {
    try {
      const { data: rpcResult, error: rpcErr } = await adminClient.rpc('confirm_order_collection', {
        p_order_id: orderId,
        p_admin_id: adminUser.id,
      });

      if (!rpcErr && rpcResult) {
        return c.json({
          success: true,
          data: rpcResult,
        });
      }

      if (rpcErr) {
        const errMsg = rpcErr.message || '';
        if (errMsg.includes('ERR_ALREADY_COLLECTED')) {
          return c.json(
            { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
            400
          );
        }
        if (errMsg.includes('ERR_ORDER_UNPAID')) {
          return c.json(
            { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot collect unpaid order' } },
            400
          );
        }
      }
    } catch {}

    try {
      const { data: rpcResult, error: rpcErr } = await adminClient.rpc('collect_order', {
        p_order_id: orderId,
        p_operator_id: adminUser.id,
      });

      if (!rpcErr && rpcResult) {
        return c.json({
          success: true,
          data: rpcResult,
        });
      }

      if (rpcErr) {
        const errMsg = rpcErr.message || '';
        if (errMsg.includes('ERR_ALREADY_COLLECTED')) {
          return c.json(
            { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
            400
          );
        }
        if (errMsg.includes('ERR_ORDER_UNPAID')) {
          return c.json(
            { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot collect unpaid order' } },
            400
          );
        }
      }
    } catch {}
  }

  if (typeof adminClient.from !== 'function') {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database operation failed' } },
      500
    );
  }

  const { data: order, error: orderErr } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('id', orderId)
    .maybeSingle();

  if (orderErr || !order) {
    return c.json(
      { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
      404
    );
  }

  const stage = resolveNormalizedOrderStage(order);

  if (stage === 'CANCELLED') {
    return c.json(
      { success: false, error: { code: 'ORDER_CANCELLED', message: 'Cancelled orders cannot be collected' } },
      400
    );
  }

  if (stage === 'COLLECTED' || order.qr_consumed_at) {
    return c.json(
      { success: false, error: { code: 'ALREADY_COLLECTED', message: 'Order has already been collected' } },
      400
    );
  }

  if (order.payment_status !== 'paid' && order.payment_method !== 'pay_later') {
    return c.json(
      { success: false, error: { code: 'ORDER_UNPAID', message: 'Cannot collect unpaid order' } },
      400
    );
  }

  const now = new Date().toISOString();
  const { data: updatedOrder, error: updateErr } = await adminClient
    .from('orders')
    .update({
      order_stage: 'COLLECTED',
      order_status: 'COLLECTED',
      completed_at: now,
      collected_at: now,
      qr_consumed_at: now,
      collected_by: adminUser.id,
      updated_at: now,
    })
    .eq('id', orderId)
    .select('*, order_items(*)')
    .single();

  if (updateErr) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: {
      ...updatedOrder,
      order_stage: 'COLLECTED',
      order_status: 'COLLECTED',
      items: sanitizeReceiptItems(updatedOrder.order_items || [], updatedOrder.subtotal ?? updatedOrder.total),
    },
  });
});

const CancelOrderSchema = z.object({
  reason: z.string().max(300).optional().nullable(),
});

adminOrdersRouter.post(
  '/:id/cancel',
  requireRole(['developer', 'admin']),
  zValidator('json', CancelOrderSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const actor = c.get('user');
    const orderId = c.req.param('id');
    const { reason } = c.req.valid('json');

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    try {
      const result = await cancelPaidOrderToWallet(adminClient, {
        orderId,
        actorUserId: actor.id,
        reason: reason?.trim() || 'Cancelled by administrator & refunded to wallet',
      });

      return c.json({
        success: true,
        data: {
          order: result.order,
          wallet_balance_paise: result.walletBalancePaise,
          refund_transaction: result.transaction,
        },
      });
    } catch (err: any) {
      const msg = err?.message || 'Failed to cancel order';
      if (msg.includes('ERR_ORDER_NOT_FOUND')) {
        return c.json(
          { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
          404
        );
      }
      if (
        msg.includes('ERR_ALREADY_COLLECTED') ||
        msg.includes('ERR_ALREADY_CANCELLED') ||
        msg.includes('ERR_ORDER_NOT_PAID')
      ) {
        return c.json(
          { success: false, error: { code: 'CANNOT_CANCEL_ORDER', message: msg } },
          400
        );
      }
      return c.json(
        { success: false, error: { code: 'CANCEL_FAILED', message: msg } },
        500
      );
    }
  }
);
