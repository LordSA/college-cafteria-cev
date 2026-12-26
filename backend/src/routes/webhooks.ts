import { Hono } from 'hono';
import type { Env, AuthContextVariables } from '../types/env';
import { getSupabaseAdminClient } from '../lib/supabase';
import { verifyRazorpayWebhookSignature } from '../lib/razorpay';
import {
  applyPayLaterSettlementOrders,
  deleteRazorpayOrderIntent,
  ensureOrderItemsRecorded,
  materializeOrderFromIntent,
  readRazorpayOrderIntent,
} from '../lib/razorpayOrderPayment';
import {
  creditWalletAtomic,
  deleteWalletRechargeIntent,
  readWalletRechargeIntent,
} from '../lib/walletLedger';

export const webhooksRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

webhooksRouter.post('/razorpay', async (c) => {
  const signature = c.req.header('x-razorpay-signature');
  const secret = c.env.RAZORPAY_WEBHOOK_SECRET;

  if (!secret) {
    return c.json(
      { success: false, error: { code: 'CONFIGURATION_ERROR', message: 'Webhook secret not configured' } },
      500
    );
  }

  if (!signature) {
    return c.json(
      { success: false, error: { code: 'MISSING_SIGNATURE', message: 'Missing x-razorpay-signature header' } },
      400
    );
  }

  const rawBody = await c.req.text();

  const isValid = await verifyRazorpayWebhookSignature(secret, rawBody, signature);
  if (!isValid) {
    return c.json(
      { success: false, error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' } },
      400
    );
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return c.json(
      { success: false, error: { code: 'INVALID_JSON', message: 'Invalid JSON payload' } },
      400
    );
  }

  const eventId = (event.event_id || event.id || `${event.event}_${Date.now()}`) as string;
  const eventType = event.event as string;
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database client unconfigured' } },
      500
    );
  }

  try {
    const { data: existingEvent } = await adminClient
      .from('payment_webhook_events')
      .select('id, status')
      .eq('event_id', eventId)
      .maybeSingle();

    if (existingEvent && existingEvent.status === 'processed') {
      return c.json({ success: true, message: 'Event already processed' }, 200);
    }

    if (!existingEvent) {
      await adminClient.from('payment_webhook_events').insert({
        event_id: eventId,
        event_type: eventType,
        payload: event,
        status: 'received',
      });
    }
  } catch {}

  try {
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = event.payload?.payment?.entity;
      const razorpayOrderId = paymentEntity?.order_id || event.payload?.order?.entity?.id;
      const razorpayPaymentId = paymentEntity?.id;

      if (razorpayOrderId) {
        const { data: order } = await adminClient
          .from('orders')
          .select('id, order_number, payment_status, qr_verification_token, order_items(id)')
          .eq('razorpay_order_id', razorpayOrderId)
          .maybeSingle();

        if (order) {
          const qrToken = order.order_number || order.qr_verification_token;
          const now = new Date().toISOString();

          await adminClient
            .from('orders')
            .update({
              payment_status: 'paid',
              order_stage: 'ORDER_PLACED',
              order_status: 'ORDER_PLACED',
              paid_at: now,
              confirmed_at: now,
              razorpay_payment_id: razorpayPaymentId,
              qr_verification_token: qrToken,
              updated_at: now,
            })
            .eq('id', order.id);

          try {
            const pendingIntent = await readRazorpayOrderIntent(adminClient, razorpayOrderId);
            if (
              pendingIntent &&
              Array.isArray(pendingIntent.items) &&
              pendingIntent.items.length > 0 &&
              (!order.order_items || order.order_items.length === 0)
            ) {
              await ensureOrderItemsRecorded(adminClient, order.id, pendingIntent.items);
            }
            if (pendingIntent) {
              await deleteRazorpayOrderIntent(adminClient, razorpayOrderId);
            }
          } catch {}

          try {
            await adminClient
              .from('payments')
              .update({
                status: 'captured',
                razorpay_payment_id: razorpayPaymentId,
                captured_at: now,
                updated_at: now,
              })
              .eq('razorpay_order_id', razorpayOrderId);
          } catch {}
        } else {
          const pendingIntent = await readRazorpayOrderIntent(adminClient, razorpayOrderId);
          if (pendingIntent && razorpayPaymentId) {
            await materializeOrderFromIntent({
              adminClient,
              intent: pendingIntent,
              razorpayOrderId,
              razorpayPaymentId,
              paymentPayload: paymentEntity || event.payload,
            });
          } else {
            const notes = paymentEntity?.notes || event.payload?.order?.entity?.notes || {};
            const isWalletTopup =
              notes?.type === 'wallet_recharge' ||
              notes?.purpose === 'wallet_topup_friend' ||
              notes?.purpose === 'wallet_topup_self';
            const walletIntent = await readWalletRechargeIntent(adminClient, razorpayOrderId);

            if ((isWalletTopup || walletIntent) && razorpayPaymentId) {
              const targetUserId = walletIntent?.target_user_id || String(notes?.target_user_id || '');
              const payerUserId = walletIntent?.payer_user_id || String(notes?.payer_user_id || '');
              const amountPaise = Number(walletIntent?.amount_paise || paymentEntity?.amount || 0);
              const sourceChannel =
                walletIntent?.source_channel ||
                (notes?.source_channel === 'razorpay_self' ? 'razorpay_self' : 'razorpay_friend');
              const entryType =
                sourceChannel === 'razorpay_self' ? 'topup_self_razorpay' : 'topup_friend_razorpay';
              const referenceCode =
                walletIntent?.reference_code ||
                (notes?.reference_code ? String(notes.reference_code) : `WLT-${razorpayOrderId.slice(-8)}`);
              const payerLabel = walletIntent?.payer_name || notes?.payer_name || 'Friend';

              if (targetUserId && amountPaise > 0) {
                await creditWalletAtomic(adminClient, {
                  targetUserId,
                  amountPaise,
                  entryType,
                  sourceChannel,
                  actorUserId: payerUserId || null,
                  razorpayOrderId,
                  razorpayPaymentId,
                  referenceCode,
                  note:
                    sourceChannel === 'razorpay_friend'
                      ? `Friend recharge via Razorpay by ${payerLabel}`
                      : 'Self wallet top-up via Razorpay',
                  metadata: {
                    payer_user_id: payerUserId || null,
                    payer_name: payerLabel,
                    purpose: notes?.purpose || 'wallet_topup_friend',
                  },
                });
              }

              if (walletIntent) {
                await deleteWalletRechargeIntent(adminClient, razorpayOrderId);
              }

              try {
                await adminClient
                  .from('payments')
                  .update({
                    status: 'captured',
                    razorpay_payment_id: razorpayPaymentId,
                    captured_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  })
                  .eq('razorpay_order_id', razorpayOrderId);
              } catch {}
            } else {
              let settlementCustomerId =
                notes?.type === 'pay_later_settlement'
                  ? String(notes?.customer_id || '')
                  : '';
              let settlementAmount = Number(paymentEntity?.amount || 0);

              try {
                const { data: paymentRow } = await adminClient
                  .from('payments')
                  .select('customer_id, amount')
                  .eq('razorpay_order_id', razorpayOrderId)
                  .maybeSingle();

                if (paymentRow?.customer_id) {
                  settlementCustomerId = paymentRow.customer_id;
                }
                if (paymentRow?.amount && paymentRow.amount > 0) {
                  settlementAmount = paymentRow.amount;
                }
              } catch {}

              if (settlementCustomerId && settlementAmount > 0 && razorpayPaymentId) {
                await applyPayLaterSettlementOrders({
                  adminClient,
                  customerId: settlementCustomerId,
                  amount: settlementAmount,
                  razorpayOrderId,
                  razorpayPaymentId,
                });
              }
            }
          }
        }
      }
    } else if (eventType === 'payment.failed') {
      const paymentEntity = event.payload?.payment?.entity;
      const razorpayOrderId = paymentEntity?.order_id;
      const razorpayPaymentId = paymentEntity?.id;

      if (razorpayOrderId) {
        try {
          await adminClient
            .from('payments')
            .update({
              status: 'failed',
              razorpay_payment_id: razorpayPaymentId,
              error_code: paymentEntity?.error_code || null,
              error_description: paymentEntity?.error_description || null,
              updated_at: new Date().toISOString(),
            })
            .eq('razorpay_order_id', razorpayOrderId);
        } catch {}
      }
    }

    try {
      await adminClient
        .from('payment_webhook_events')
        .update({
          status: 'processed',
          processed_at: new Date().toISOString(),
        })
        .eq('event_id', eventId);
    } catch {}

    return c.json({ success: true, processed: true }, 200);
  } catch (err: any) {
    try {
      await adminClient
        .from('payment_webhook_events')
        .update({
          status: 'failed',
          error_message: err?.message || 'Processing failed',
        })
        .eq('event_id', eventId);
    } catch {}

    return c.json(
      { success: false, error: { code: 'PROCESSING_ERROR', message: err?.message || 'Webhook failed' } },
      500
    );
  }
});

