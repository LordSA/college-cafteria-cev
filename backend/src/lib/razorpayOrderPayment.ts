import type { Env } from '../types/env';
import {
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

  if (orderErr || !order) {
    return { ok: false, status: 404, code: 'ORDER_NOT_FOUND', message: 'Order not found' };
  }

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
    return { ok: true, order, alreadyPaid: true };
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
        payload: paymentDetails,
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
