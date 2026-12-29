import type { Env } from '../types/env';
import {
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
  verifyRazorpayCheckoutSignature,
} from './razorpay';

export interface CompleteOrderPaymentInput {
  env: Env;
  adminClient: any;
  orderId?: string | null;
  customerId?: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export type CompleteOrderPaymentResult =
  | { ok: true; order: any; alreadyPaid: boolean }
  | { ok: false; status: number; code: string; message: string };

export interface PendingOrderIntentItem {
  menu_item_id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface PendingOrderIntent {
  customer_id: string;
  order_number: string;
  items: PendingOrderIntentItem[];
  subtotal: number;
  total: number;
  idempotency_key: string | null;
  session_id: string | null;
  razorpay_order_id: string;
  created_at: string;
}

export function sanitizeReceiptItems<T extends Record<string, any>>(
  items: T[] | null | undefined,
  expectedSubtotal?: number | null
): T[] {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? items : [];
  }

  const expected = Number(expectedSubtotal ?? 0);
  const rawSum = items.reduce((sum, item) => sum + Number(item.line_total ?? 0), 0);

  if (expected > 0 && rawSum <= expected) {
    return items;
  }

  const seenKeys = new Set<string>();
  const deduped: T[] = [];

  for (const item of items) {
    const key = item.menu_item_id
      ? `menu:${item.menu_item_id}`
      : `sig:${String(item.item_name || item.name || '').trim().toLowerCase()}:${Number(item.unit_price ?? 0)}:${Number(item.quantity ?? 0)}:${Number(item.line_total ?? 0)}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      deduped.push(item);
    }
  }

  if (expected > 0 && rawSum > expected && deduped.length < items.length) {
    return deduped;
  }

  return items;
}

export async function ensureOrderItemsRecorded(
  adminClient: any,
  orderId: string,
  intentItems: PendingOrderIntentItem[]
): Promise<any[]> {
  if (!adminClient || !orderId || !Array.isArray(intentItems) || intentItems.length === 0) {
    return [];
  }

  const normalizedMap = new Map<string, PendingOrderIntentItem>();
  for (const item of intentItems) {
    const key = item.menu_item_id || `${item.item_name}:${item.unit_price}`;
    const prev = normalizedMap.get(key);
    const unitPrice = Number(item.unit_price || 0);
    const qty = Number(item.quantity || 0);
    if (prev) {
      const nextQty = prev.quantity + qty;
      normalizedMap.set(key, {
        ...prev,
        unit_price: unitPrice,
        quantity: nextQty,
        line_total: unitPrice * nextQty,
      });
    } else {
      normalizedMap.set(key, {
        ...item,
        unit_price: unitPrice,
        quantity: qty,
        line_total: unitPrice * qty,
      });
    }
  }
  const uniqueIntentItems = Array.from(normalizedMap.values());

  const rowsPayload = uniqueIntentItems.map((item) => ({
    order_id: orderId,
    menu_item_id: item.menu_item_id,
    item_name: item.item_name,
    unit_price: item.unit_price,
    quantity: item.quantity,
    line_total: item.line_total,
  }));

  if (typeof adminClient.rpc === 'function') {
    try {
      const { data: rpcRows, error: rpcErr } = await adminClient.rpc('insert_order_items_once', {
        p_order_id: orderId,
        p_items: uniqueIntentItems,
      });
      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        return rpcRows;
      }
    } catch {}
  }

  const orderItemsTable = adminClient.from('order_items');
  if (!orderItemsTable) return [];

  if (typeof orderItemsTable.select === 'function') {
    try {
      const selectChain = orderItemsTable.select('*');
      if (selectChain && typeof selectChain.eq === 'function') {
        const { data: existingRows } = await selectChain.eq('order_id', orderId);
        if (Array.isArray(existingRows) && existingRows.length > 0) {
          return existingRows;
        }
      }
    } catch {}
  }

  try {
    if (typeof orderItemsTable.upsert === 'function') {
      const res = await orderItemsTable
        .upsert(rowsPayload, { onConflict: 'order_id,menu_item_id', ignoreDuplicates: true })
        .select('*');
      if (!res?.error && Array.isArray(res?.data) && res.data.length > 0) {
        return res.data;
      }
    }
  } catch {}

  try {
    let itemsRes = await orderItemsTable.insert(rowsPayload).select('*');
    if (itemsRes?.error) {
      itemsRes = await orderItemsTable.insert(rowsPayload).select('*');
    }
    return Array.isArray(itemsRes?.data) ? itemsRes.data : [];
  } catch {
    return [];
  }
}

export function getRazorpayIntentKey(razorpayOrderId: string): string {
  return `rzp_intent:${razorpayOrderId}`;
}

export async function readRazorpayOrderIntent(
  adminClient: any,
  razorpayOrderId: string
): Promise<PendingOrderIntent | null> {
  if (!adminClient || typeof adminClient.from !== 'function' || !razorpayOrderId) return null;
  try {
    const storeTable = adminClient.from('store_settings');
    if (!storeTable || typeof storeTable.select !== 'function') return null;
    const { data, error } = await storeTable
      .select('value')
      .eq('key', getRazorpayIntentKey(razorpayOrderId))
      .maybeSingle();
    if (error || !data?.value) return null;
    return data.value as PendingOrderIntent;
  } catch {
    return null;
  }
}

export async function deleteRazorpayOrderIntent(
  adminClient: any,
  razorpayOrderId: string
): Promise<void> {
  if (!adminClient || typeof adminClient.from !== 'function' || !razorpayOrderId) return;
  try {
    const storeTable = adminClient.from('store_settings');
    if (storeTable && typeof storeTable.delete === 'function') {
      await storeTable.delete().eq('key', getRazorpayIntentKey(razorpayOrderId));
    }
  } catch {}
}

export async function materializeOrderFromIntent(input: {
  adminClient: any;
  intent: PendingOrderIntent;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
  paymentPayload?: any;
}): Promise<CompleteOrderPaymentResult> {
  const {
    adminClient,
    intent,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  } = input;

  try {
    const { data: existingPaid } = await adminClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();

    if (existingPaid && existingPaid.payment_status === 'paid') {
      let existingItems = existingPaid.order_items || [];
      if (existingItems.length === 0 && Array.isArray(intent.items) && intent.items.length > 0) {
        existingItems = await ensureOrderItemsRecorded(adminClient, existingPaid.id, intent.items);
      }
      await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
      return {
        ok: true,
        order: {
          ...existingPaid,
          order_items: sanitizeReceiptItems(existingItems, existingPaid.subtotal ?? existingPaid.total),
        },
        alreadyPaid: true,
      };
    }
  } catch {}

  const now = new Date().toISOString();
  const qrToken = intent.order_number || `CAF-${Date.now()}`;

  const { data: createdOrder, error: createErr } = await adminClient
    .from('orders')
    .insert({
      customer_id: intent.customer_id,
      order_number: intent.order_number,
      order_stage: 'ORDER_PLACED',
      order_status: 'ORDER_PLACED',
      payment_status: 'paid',
      payment_method: 'razorpay',
      paid_at: now,
      confirmed_at: now,
      qr_verification_token: qrToken,
      subtotal: intent.subtotal,
      total: intent.total,
      idempotency_key: intent.idempotency_key || null,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
    })
    .select('*')
    .single();

  if (createErr || !createdOrder) {
    try {
      const { data: racedOrder } = await adminClient
        .from('orders')
        .select('*, order_items(*)')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();
      if (racedOrder && racedOrder.payment_status === 'paid') {
        let racedItems = racedOrder.order_items || [];
        if (racedItems.length === 0 && Array.isArray(intent.items) && intent.items.length > 0) {
          racedItems = await ensureOrderItemsRecorded(adminClient, racedOrder.id, intent.items);
        }
        await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
        return {
          ok: true,
          order: {
            ...racedOrder,
            order_items: sanitizeReceiptItems(racedItems, racedOrder.subtotal ?? racedOrder.total),
          },
          alreadyPaid: true,
        };
      }
    } catch {}
    return {
      ok: false,
      status: 500,
      code: 'ORDER_CREATION_FAILED',
      message: createErr?.message || 'Failed to confirm paid order',
    };
  }

  let insertedItems: any[] = [];
  if (Array.isArray(intent.items) && intent.items.length > 0) {
    insertedItems = await ensureOrderItemsRecorded(adminClient, createdOrder.id, intent.items);
  }

  try {
    const menuItemIds = (intent.items || []).map((i) => i.menu_item_id).filter(Boolean);
    if (menuItemIds.length > 0) {
      const { data: liveMenu } = await adminClient
        .from('menu_items')
        .select('id, stock_quantity, track_inventory, is_available')
        .in('id', menuItemIds);

      const liveMenuMap = new Map<string, any>((liveMenu || []).map((m: any) => [m.id, m]));
      for (const reqItem of intent.items) {
        const liveItem = liveMenuMap.get(reqItem.menu_item_id);
        if (liveItem && liveItem.track_inventory) {
          const nextStock = Math.max(0, Number(liveItem.stock_quantity ?? 0) - Number(reqItem.quantity || 0));
          await adminClient
            .from('menu_items')
            .update({
              stock_quantity: nextStock,
              is_available: nextStock > 0 ? liveItem.is_available : false,
              updated_at: now,
            })
            .eq('id', liveItem.id);

          try {
            await adminClient.from('inventory_logs').insert({
              menu_item_id: liveItem.id,
              quantity_change: -Number(reqItem.quantity || 0),
              reason: 'order_placed',
              order_id: createdOrder.id,
              actor_id: intent.customer_id,
            });
          } catch {}
        }
      }
    }
  } catch {}

  try {
    await adminClient.from('cart_item_locks').delete().eq('user_id', intent.customer_id);
    if (intent.session_id) {
      await adminClient.from('cart_item_locks').delete().eq('session_id', intent.session_id);
    }
  } catch {}

  try {
    const paymentsTable = adminClient.from('payments');
    if (paymentsTable && typeof paymentsTable.insert === 'function') {
      const paymentRecord = {
        order_id: createdOrder.id,
        customer_id: intent.customer_id,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature || null,
        amount: intent.total,
        currency: 'INR',
        status: 'captured',
        payment_method: 'razorpay',
        captured_at: now,
      };
      if (typeof paymentsTable.upsert === 'function') {
        await paymentsTable.upsert(paymentRecord, { onConflict: 'razorpay_order_id' });
      } else {
        await paymentsTable.insert(paymentRecord);
      }
    }
  } catch {}

  if (insertedItems.length > 0 || !intent.items || intent.items.length === 0) {
    await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
  }

  return {
    ok: true,
    order: {
      ...createdOrder,
      order_items: insertedItems,
    },
    alreadyPaid: false,
  };
}

export async function reconcileRazorpayOrderIntent(input: {
  env: Env;
  adminClient: any;
  razorpayOrderId: string;
  customerId?: string;
}): Promise<{
  paid: boolean;
  order?: any;
  gatewayChecked: boolean;
  error?: string;
}> {
  const { env, adminClient, razorpayOrderId, customerId } = input;
  if (!adminClient || !razorpayOrderId) {
    return { paid: false, gatewayChecked: false };
  }

  const intent = await readRazorpayOrderIntent(adminClient, razorpayOrderId);

  try {
    let query = adminClient
      .from('orders')
      .select('*, order_items(*)')
      .eq('razorpay_order_id', razorpayOrderId);
    if (customerId) {
      query = query.eq('customer_id', customerId);
    }
    const { data: existingOrder } = await query.maybeSingle();

    if (existingOrder && existingOrder.payment_status === 'paid') {
      let existingItems = existingOrder.order_items || [];
      if (
        existingItems.length === 0 &&
        intent &&
        Array.isArray(intent.items) &&
        intent.items.length > 0
      ) {
        existingItems = await ensureOrderItemsRecorded(adminClient, existingOrder.id, intent.items);
      }
      if (intent) {
        await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
      }
      return {
        paid: true,
        order: {
          ...existingOrder,
          order_items: sanitizeReceiptItems(existingItems, existingOrder.subtotal ?? existingOrder.total),
        },
        gatewayChecked: true,
      };
    }
  } catch {}

  if (!intent) {
    return { paid: false, gatewayChecked: false };
  }

  if (customerId && intent.customer_id !== customerId) {
    return { paid: false, gatewayChecked: false };
  }

  if (!env?.RAZORPAY_KEY_ID || !env?.RAZORPAY_KEY_SECRET) {
    return { paid: false, gatewayChecked: false };
  }

  try {
    const orderPayments = await fetchRazorpayOrderPayments(env, razorpayOrderId);
    const candidates = Array.isArray(orderPayments?.items) ? orderPayments.items : [];
    const paidAttempt =
      candidates.find((p) => p.status === 'captured') ||
      candidates.find((p) => p.status === 'authorized');

    if (!paidAttempt) {
      return { paid: false, gatewayChecked: true };
    }

    const materialized = await materializeOrderFromIntent({
      adminClient,
      intent,
      razorpayOrderId,
      razorpayPaymentId: paidAttempt.id,
      paymentPayload: paidAttempt,
    });

    if (materialized.ok) {
      return {
        paid: true,
        order: materialized.order,
        gatewayChecked: true,
      };
    }

    return {
      paid: false,
      gatewayChecked: true,
      error: materialized.message,
    };
  } catch (err: any) {
    return {
      paid: false,
      gatewayChecked: false,
      error: err?.message || 'Failed to check Razorpay order payments',
    };
  }
}

export async function reconcileUserPendingIntents(input: {
  env: Env;
  adminClient: any;
  customerId: string;
}): Promise<any[]> {
  const { env, adminClient, customerId } = input;
  if (!adminClient || !customerId || !env?.RAZORPAY_KEY_ID || !env?.RAZORPAY_KEY_SECRET) {
    return [];
  }

  try {
    const storeTable = adminClient.from('store_settings');
    if (!storeTable || typeof storeTable.select !== 'function') return [];

    const selectChain = storeTable.select('key, value');
    if (!selectChain || typeof selectChain.like !== 'function') return [];

    const { data: intentRows, error } = await selectChain.like('key', 'rzp_intent:%');
    if (error || !Array.isArray(intentRows) || intentRows.length === 0) return [];

    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
    const userIntents = intentRows
      .filter((row: any) => {
        const val = row?.value as PendingOrderIntent | undefined;
        if (!val || val.customer_id !== customerId || !val.razorpay_order_id) return false;
        const createdMs = val.created_at ? new Date(val.created_at).getTime() : Date.now();
        return Number.isFinite(createdMs) ? createdMs >= cutoffMs : true;
      })
      .sort((a: any, b: any) => {
        const tA = new Date(a.value?.created_at || 0).getTime();
        const tB = new Date(b.value?.created_at || 0).getTime();
        return tB - tA;
      })
      .slice(0, 5);

    const recoveredOrders: any[] = [];
    for (const row of userIntents) {
      const rzpOrderId = row.value.razorpay_order_id;
      const result = await reconcileRazorpayOrderIntent({
        env,
        adminClient,
        razorpayOrderId: rzpOrderId,
        customerId,
      });
      if (result.paid && result.order) {
        recoveredOrders.push(result.order);
      }
    }
    return recoveredOrders;
  } catch {
    return [];
  }
}

export async function completeRazorpayOrderPayment(
  input: CompleteOrderPaymentInput
): Promise<CompleteOrderPaymentResult> {
  const {
    env,
    adminClient,
    orderId,
    customerId,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  } = input;

  let orderQuery = adminClient.from('orders').select('*, order_items(*)');
  if (orderId) {
    orderQuery = orderQuery.eq('id', orderId);
  } else {
    orderQuery = orderQuery.eq('razorpay_order_id', razorpayOrderId);
  }

  const { data: order, error: orderErr } = await orderQuery.maybeSingle();

  if (orderErr) {
    return { ok: false, status: 500, code: 'QUERY_FAILED', message: orderErr.message };
  }

  let pendingIntent: PendingOrderIntent | null = null;
  if (!order) {
    pendingIntent = await readRazorpayOrderIntent(adminClient, razorpayOrderId);
    if (!pendingIntent) {
      return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', message: 'Order not found' };
    }
    if (customerId && pendingIntent.customer_id !== customerId) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Access denied: You do not own this order',
      };
    }
  } else {
    if (customerId && order.customer_id !== customerId) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Access denied: You do not own this order',
      };
    }

    if (order.razorpay_order_id && order.razorpay_order_id !== razorpayOrderId) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_ORDER_LINKAGE',
        message: 'Payment does not correspond to this order',
      };
    }

    if (order.payment_status === 'paid') {
      let existingItems = order.order_items || [];
      if (existingItems.length === 0) {
        const fallbackIntent = await readRazorpayOrderIntent(adminClient, razorpayOrderId);
        if (fallbackIntent && Array.isArray(fallbackIntent.items) && fallbackIntent.items.length > 0) {
          existingItems = await ensureOrderItemsRecorded(adminClient, order.id, fallbackIntent.items);
          await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
        }
      }
      return {
        ok: true,
        order: {
          ...order,
          order_items: sanitizeReceiptItems(existingItems, order.subtotal ?? order.total),
        },
        alreadyPaid: true,
      };
    }
  }

  const keySecret = env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return {
      ok: false,
      status: 500,
      code: 'CONFIGURATION_ERROR',
      message: 'Payment secret unconfigured',
    };
  }

  const isSignatureValid = await verifyRazorpayCheckoutSignature(
    keySecret,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  );

  if (!isSignatureValid) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_SIGNATURE',
      message: 'Payment signature verification failed',
    };
  }

  let paymentDetails: any;
  try {
    paymentDetails = await fetchRazorpayPayment(env, razorpayPaymentId);
  } catch (err: any) {
    return {
      ok: false,
      status: 502,
      code: 'PAYMENT_FETCH_FAILED',
      message: err?.message || 'Failed to verify payment status',
    };
  }

  if (paymentDetails.order_id !== razorpayOrderId) {
    return {
      ok: false,
      status: 400,
      code: 'ORDER_MISMATCH',
      message: 'Payment details mismatch with order',
    };
  }

  if (!['captured', 'authorized'].includes(paymentDetails.status)) {
    return {
      ok: false,
      status: 400,
      code: 'PAYMENT_NOT_CAPTURED',
      message: `Payment state is ${paymentDetails.status}`,
    };
  }

  if (!order && pendingIntent) {
    return materializeOrderFromIntent({
      adminClient,
      intent: pendingIntent,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      paymentPayload: paymentDetails,
    });
  }

  const qrToken = order.order_number || order.qr_verification_token || `CAF-${Date.now()}`;
  const now = new Date().toISOString();

  const { data: updatedOrder, error: updateErr } = await adminClient
    .from('orders')
    .update({
      payment_status: 'paid',
      order_stage: 'ORDER_PLACED',
      order_status: 'ORDER_PLACED',
      paid_at: now,
      confirmed_at: now,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      qr_verification_token: qrToken,
      updated_at: now,
    })
    .eq('id', order.id)
    .select('*, order_items(*)')
    .single();

  if (updateErr) {
    return { ok: false, status: 500, code: 'UPDATE_FAILED', message: updateErr.message };
  }

  try {
    await adminClient
      .from('payments')
      .update({
        status: 'captured',
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
        captured_at: now,
        updated_at: now,
      })
      .eq('razorpay_order_id', razorpayOrderId);
  } catch {}

  return { ok: true, order: updatedOrder, alreadyPaid: false };
}

export interface PayLaterSettlementInput {
  adminClient: any;
  customerId: string;
  amount: number;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
}

export type PayLaterSettlementResult =
  | {
      ok: true;
      alreadySettled: boolean;
      amountSettled: number;
      fullySettledCount: number;
      partiallySettled: { id: string; original_total: number; new_total: number } | null;
      remainingPending: number;
      settledAt: string;
    }
  | { ok: false; status: number; code: string; message: string };

export async function applyPayLaterSettlementOrders(
  input: PayLaterSettlementInput
): Promise<PayLaterSettlementResult> {
  const {
    adminClient,
    customerId,
    amount,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  } = input;

  try {
    const paymentsTable = adminClient.from('payments');
    if (paymentsTable && typeof paymentsTable.select === 'function') {
      const { data: existingPayment } = await paymentsTable
        .select('id, status, amount, captured_at')
        .eq('razorpay_order_id', razorpayOrderId)
        .maybeSingle();

      if (existingPayment?.status === 'captured') {
        const { data: remainingOrders } = await adminClient
          .from('orders')
          .select('total')
          .eq('customer_id', customerId)
          .eq('payment_method', 'pay_later')
          .in('payment_status', ['unpaid', 'pending']);

        const remainingPending = (remainingOrders || []).reduce(
          (sum: number, o: any) => sum + (o.total || 0),
          0
        );

        return {
          ok: true,
          alreadySettled: true,
          amountSettled: existingPayment.amount || amount,
          fullySettledCount: 0,
          partiallySettled: null,
          remainingPending,
          settledAt: existingPayment.captured_at || new Date().toISOString(),
        };
      }
    }
  } catch {}

  const { data: pendingOrders, error: fetchErr } = await adminClient
    .from('orders')
    .select('id, total, order_number')
    .eq('customer_id', customerId)
    .eq('payment_method', 'pay_later')
    .in('payment_status', ['unpaid', 'pending'])
    .order('created_at', { ascending: true });

  if (fetchErr) {
    return { ok: false, status: 500, code: 'QUERY_FAILED', message: fetchErr.message };
  }

  if (!pendingOrders || pendingOrders.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'NO_PENDING_DUES',
      message: 'No outstanding Pay Later dues found',
    };
  }

  let remainingPayment = amount;
  const now = new Date().toISOString();
  const fullyPaidOrderIds: string[] = [];
  let partialOrder: { id: string; original_total: number; new_total: number } | null = null;
  let remainingPending = 0;

  for (const order of pendingOrders) {
    const orderTotal = order.total || 0;
    if (remainingPayment <= 0) {
      remainingPending += orderTotal;
      continue;
    }

    if (remainingPayment >= orderTotal) {
      fullyPaidOrderIds.push(order.id);
      remainingPayment -= orderTotal;
    } else {
      const newTotal = orderTotal - remainingPayment;
      partialOrder = { id: order.id, original_total: orderTotal, new_total: newTotal };
      remainingPending += newTotal;
      remainingPayment = 0;
      await adminClient
        .from('orders')
        .update({
          total: newTotal,
          pay_later_settled_via: `razorpay_partial:${razorpayPaymentId}`,
          updated_at: now,
        })
        .eq('id', order.id);
    }
  }

  if (fullyPaidOrderIds.length > 0) {
    await adminClient
      .from('orders')
      .update({
        payment_status: 'paid',
        paid_at: now,
        pay_later_settled_at: now,
        pay_later_settled_via: `razorpay:${razorpayPaymentId}`,
        updated_at: now,
      })
      .in('id', fullyPaidOrderIds);
  }

  try {
    const primaryOrderId =
      fullyPaidOrderIds[0] ||
      (partialOrder ? partialOrder.id : pendingOrders[0]?.id || null);
    const paymentsTable = adminClient.from('payments');
    if (paymentsTable) {
      let updatedExisting = false;
      if (typeof paymentsTable.select === 'function') {
        const { data: existingRow } = await paymentsTable
          .select('id')
          .eq('razorpay_order_id', razorpayOrderId)
          .maybeSingle();
        if (existingRow) {
          await paymentsTable
            .update({
              order_id: primaryOrderId,
              razorpay_payment_id: razorpayPaymentId,
              razorpay_signature: razorpaySignature || null,
              amount,
              status: 'captured',
              payment_method: 'razorpay',
              captured_at: now,
              updated_at: now,
            })
            .eq('razorpay_order_id', razorpayOrderId);
          updatedExisting = true;
        }
      }
      if (!updatedExisting && typeof paymentsTable.insert === 'function') {
        await paymentsTable.insert({
          order_id: primaryOrderId,
          customer_id: customerId,
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature: razorpaySignature || null,
          amount,
          currency: 'INR',
          status: 'captured',
          payment_method: 'razorpay',
          captured_at: now,
        });
      }
    }
  } catch {}

  return {
    ok: true,
    alreadySettled: false,
    amountSettled: amount,
    fullySettledCount: fullyPaidOrderIds.length,
    partiallySettled: partialOrder,
    remainingPending,
    settledAt: now,
  };
}
