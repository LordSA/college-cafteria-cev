import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyRazorpayCheckoutSignature,
} from '../lib/razorpay';
import {
  applyPayLaterSettlementOrders,
  completeRazorpayOrderPayment,
  deleteRazorpayOrderIntent,
  ensureOrderItemsRecorded,
  getRazorpayIntentKey,
  readRazorpayOrderIntent,
  reconcileRazorpayOrderIntent,
  reconcileUserPendingIntents,
  sanitizeReceiptItems,
} from '../lib/razorpayOrderPayment';
import {
  debitWalletForOrder,
  getOrCreateWalletBalance,
} from '../lib/walletLedger';
import { getQrExpiryConfig, isOrderQrExpired } from '../utils/orderExpiry';

async function generateUniqueOrderNumber(adminClient: any): Promise<string> {
  const istDate = new Date(Date.now() + 19800000).toISOString().slice(2, 10).replace(/-/g, '');
  const datePrefix = `CAF-${istDate}-`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[(bytes[i] ?? 0) % alphabet.length] ?? 'A';
    }
    const candidate = `${datePrefix}${suffix}`;
    try {
      const { data: existing } = await adminClient
        .from('orders')
        .select('order_number')
        .eq('order_number', candidate)
        .maybeSingle();
      if (existing?.order_number !== candidate) {
        return candidate;
      }
    } catch {
      return candidate;
    }
  }
  return `${datePrefix}${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

const OrderItemInputSchema = z.object({
  menu_item_id: z.string().uuid('Invalid menu item ID format'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(50, 'Max 50 per item'),
});

const OrderCreateSchema = z.object({
  items: z.array(OrderItemInputSchema).min(1, 'At least one item is required'),
  idempotency_key: z.string().max(100).optional().nullable(),
  payment_method: z.enum(['razorpay', 'pay_later', 'wallet', 'counter_cash']).optional().default('razorpay'),
  session_id: z.string().optional().nullable(),
});

const VerifyPaymentSchema = z.object({
  order_id: z.string().uuid('Invalid order ID').optional().nullable(),
  razorpay_order_id: z.string().min(1, 'Razorpay order ID required'),
  razorpay_payment_id: z.string().min(1, 'Razorpay payment ID required'),
  razorpay_signature: z.string().min(1, 'Razorpay signature required'),
});

export const customerOrdersRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

customerOrdersRouter.use('*', async (c, next) => {
  if (c.req.method === 'POST' && c.req.path === '/api/v1/orders/razorpay-callback') {
    await next();
    return;
  }
  return requireAuth(c, next);
});

customerOrdersRouter.post('/razorpay-callback', async (c) => {
  const webBaseUrl = (c.env?.CUSTOMER_APP_URL || 'https://cafeteria.cev.ac.in').replace(/\/+$/, '');
  const orderId = c.req.query('order_id')?.trim() || '';
  const rawType = c.req.query('type');
  const paymentType =
    rawType === 'settlement'
      ? 'settlement'
      : rawType === 'wallet_topup'
        ? 'wallet_topup'
        : 'order';
  const source = c.req.query('source') === 'app' ? 'app' : 'web';

  let body: Record<string, any> = {};
  try {
    body = await c.req.parseBody();
  } catch {}

  const rzpOrderId =
    typeof body.razorpay_order_id === 'string'
      ? body.razorpay_order_id.trim()
      : c.req.query('rzp_order')?.trim() || '';
  const rzpPaymentId =
    typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
  const rzpSignature =
    typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
  const errorDesc =
    typeof body['error[description]'] === 'string' ? body['error[description]'].trim() : '';

  const redirectFailure = (reason: string) => {
    if (source === 'app') {
      return c.redirect(
        `${webBaseUrl}/pay/?status=failed&type=${encodeURIComponent(paymentType)}&order=${encodeURIComponent(orderId)}&rzp_order=${encodeURIComponent(rzpOrderId)}&reason=${encodeURIComponent(reason)}`,
        303
      );
    }
    if (paymentType === 'settlement') {
      return c.redirect(
        `${webBaseUrl}/profile/?settlement=failed&reason=${encodeURIComponent(reason)}`,
        303
      );
    }
    if (paymentType === 'wallet_topup') {
      return c.redirect(
        `${webBaseUrl}/wallet/?topup=failed&reason=${encodeURIComponent(reason)}`,
        303
      );
    }
    return c.redirect(
      `${webBaseUrl}/checkout/?payment=failed&reason=${encodeURIComponent(reason)}`,
      303
    );
  };

  if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
    return redirectFailure(errorDesc || 'Payment could not be completed');
  }

  if (paymentType === 'wallet_topup') {
    const keySecret = c.env?.RAZORPAY_KEY_SECRET;
    if (keySecret) {
      const sigOk = await verifyRazorpayCheckoutSignature(
        keySecret,
        rzpOrderId,
        rzpPaymentId,
        rzpSignature
      );
      if (!sigOk) {
        return redirectFailure('Invalid payment signature');
      }
    }
    if (source === 'app') {
      return c.redirect(
        `${webBaseUrl}/pay/?status=success&type=wallet_topup&rzp_order=${encodeURIComponent(rzpOrderId)}`,
        303
      );
    }
    return c.redirect(
      `${webBaseUrl}/wallet/?topup=processing&rzp_order=${encodeURIComponent(rzpOrderId)}`,
      303
    );
  }

  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return redirectFailure('Database unavailable');
  }

  if (paymentType === 'settlement') {
    const keySecret = c.env?.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return redirectFailure('Payment configuration error');
    }

    const isSignatureValid = await verifyRazorpayCheckoutSignature(
      keySecret,
      rzpOrderId,
      rzpPaymentId,
      rzpSignature
    );
    if (!isSignatureValid) {
      return redirectFailure('Invalid payment signature');
    }

    let paymentDetails: any;
    try {
      paymentDetails = await fetchRazorpayPayment(c.env, rzpPaymentId);
    } catch {
      return redirectFailure('Unable to confirm payment with gateway');
    }

    if (
      paymentDetails.order_id !== rzpOrderId ||
      !['captured', 'authorized'].includes(paymentDetails.status)
    ) {
      return redirectFailure(`Payment not captured (${paymentDetails.status || 'unknown'})`);
    }

    let resolvedCustomerId =
      paymentDetails.notes?.type === 'pay_later_settlement'
        ? String(paymentDetails.notes?.customer_id || '')
        : '';
    let resolvedAmount = Number(paymentDetails.amount || 0);

    try {
      const { data: paymentRow } = await adminClient
        .from('payments')
        .select('customer_id, amount')
        .eq('razorpay_order_id', rzpOrderId)
        .maybeSingle();

      if (paymentRow?.customer_id) {
        resolvedCustomerId = paymentRow.customer_id;
      }
      if (paymentRow?.amount && paymentRow.amount > 0) {
        resolvedAmount = paymentRow.amount;
      }
    } catch {}

    if (!resolvedCustomerId || resolvedAmount <= 0) {
      return redirectFailure('Unable to match Pay Later settlement record');
    }

    const settleResult = await applyPayLaterSettlementOrders({
      adminClient,
      customerId: resolvedCustomerId,
      amount: resolvedAmount,
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: rzpPaymentId,
      razorpaySignature: rzpSignature,
    });

    if (!settleResult.ok) {
      return redirectFailure(settleResult.message);
    }

    if (source === 'app') {
      return c.redirect(
        `${webBaseUrl}/pay/?status=success&type=settlement&rzp_order=${encodeURIComponent(rzpOrderId)}`,
        303
      );
    }
    return c.redirect(`${webBaseUrl}/profile/?settlement=success`, 303);
  }

  const orderResult = await completeRazorpayOrderPayment({
    env: c.env,
    adminClient,
    orderId: orderId || null,
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    razorpaySignature: rzpSignature,
  });

  if (!orderResult.ok) {
    return redirectFailure(orderResult.message);
  }

  const resolvedOrderId = orderResult.order?.id || orderId;
  if (source === 'app') {
    return c.redirect(
      `${webBaseUrl}/pay/?status=success&type=order&order=${encodeURIComponent(resolvedOrderId)}&rzp_order=${encodeURIComponent(rzpOrderId)}`,
      303
    );
  }
  return c.redirect(
    `${webBaseUrl}/checkout/success/?order_id=${encodeURIComponent(resolvedOrderId)}`,
    303
  );
});

customerOrdersRouter.post(
  '/',
  zValidator('json', OrderCreateSchema),
  async (c) => {
    const user = c.get('user');
    const userProfile = c.get('profile');
    const payload = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    try {
      const { data: storeSetting } = await adminClient
        .from('store_settings')
        .select('value')
        .eq('key', 'canteen_status')
        .maybeSingle();

      const settingVal = (storeSetting?.value as Record<string, any>) || {};
      if (settingVal.is_open === false) {
        return c.json(
          {
            success: false,
            error: {
              code: 'CANTEEN_CLOSED',
              message: settingVal.message || 'The canteen is currently closed. New orders cannot be accepted at this time.',
            },
          },
          400
        );
      }
    } catch {}

    const idempotencyKey = payload.idempotency_key?.trim() || c.req.header('Idempotency-Key')?.trim() || c.req.header('idempotency-key')?.trim() || null;

    if (idempotencyKey) {
      const { data: existingOrder } = await adminClient
        .from('orders')
        .select('*, order_items(*)')
        .eq('customer_id', user.id)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existingOrder) {
        return c.json(
          {
            success: true,
            data: {
              ...existingOrder,
              id: existingOrder.id,
              order_id: existingOrder.id,
              items: sanitizeReceiptItems(existingOrder.order_items || [], existingOrder.subtotal ?? existingOrder.total),
              is_idempotent_replay: true,
              razorpay_order_id: existingOrder.razorpay_order_id,
              razorpay_key_id: c.env?.RAZORPAY_KEY_ID || null,
              key_id: c.env?.RAZORPAY_KEY_ID || null,
              amount: existingOrder.total,
              currency: 'INR',
            },
          },
          200
        );
      }
    }

    const paymentMethod = payload.payment_method || 'razorpay';

    if (paymentMethod === 'pay_later') {
      const isFacultyStaff = ['faculty', 'staff', 'staff_t'].includes(
        userProfile?.account_type || ''
      );

      if (!isFacultyStaff) {
        return c.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN_PAY_LATER',
              message: 'Pay Later is exclusively available for verified faculty and staff.',
            },
          },
          403
        );
      }
    }

    if (paymentMethod === 'counter_cash' && typeof adminClient.rpc === 'function') {
      try {
        const { data: rpcResult, error: rpcErr } = await adminClient.rpc('place_order', {
          p_customer_id: user.id,
          p_items: payload.items,
          p_idempotency_key: idempotencyKey,
        });

        if (!rpcErr && rpcResult) {
          let items: any[] = [];
          if (typeof adminClient.from === 'function') {
            try {
              const { data: fetchedItems } = await adminClient
                .from('order_items')
                .select('*')
                .eq('order_id', rpcResult.id);
              items = fetchedItems || [];
            } catch {}
          }

          return c.json(
            {
              success: true,
              data: {
                ...rpcResult,
                items,
              },
            },
            rpcResult.is_idempotent_replay ? 200 : 201
          );
        }

        if (rpcErr) {
          const errMsg = rpcErr.message || '';
          if (errMsg.includes('ERR_INSUFFICIENT_STOCK')) {
            return c.json(
              { success: false, error: { code: 'INSUFFICIENT_STOCK', message: errMsg } },
              400
            );
          }
          if (errMsg.includes('ERR_ITEM_UNAVAILABLE')) {
            return c.json(
              { success: false, error: { code: 'ITEM_UNAVAILABLE', message: errMsg } },
              400
            );
          }
          if (errMsg.includes('ERR_ITEM_NOT_FOUND')) {
            return c.json(
              { success: false, error: { code: 'ITEM_NOT_FOUND', message: errMsg } },
              404
            );
          }
          if (errMsg.includes('ERR_EMPTY_CART') || errMsg.includes('ERR_INVALID_QUANTITY')) {
            return c.json(
              { success: false, error: { code: 'INVALID_ORDER', message: errMsg } },
              400
            );
          }
        }
      } catch {}
    }

    const mergedInputMap = new Map<string, number>();
    for (const entry of payload.items) {
      mergedInputMap.set(
        entry.menu_item_id,
        (mergedInputMap.get(entry.menu_item_id) || 0) + entry.quantity
      );
    }
    const normalizedItems = Array.from(mergedInputMap.entries()).map(([menu_item_id, quantity]) => ({
      menu_item_id,
      quantity,
    }));

    const itemIds = normalizedItems.map((i) => i.menu_item_id);
    const { data: menuItems, error: menuErr } = await adminClient
      .from('menu_items')
      .select('*')
      .in('id', itemIds);

    if (menuErr || !menuItems) {
      return c.json(
        { success: false, error: { code: 'QUERY_FAILED', message: 'Failed to verify menu items' } },
        500
      );
    }

    const menuMap = new Map(menuItems.map((m: any) => [m.id, m]));

    const headerSession = c.req.header('x-session-id') || c.req.query('session_id') || payload.session_id;
    const myLockMap = new Map<string, number>();
    try {
      let lockQuery = adminClient
        .from('cart_item_locks')
        .select('menu_item_id, quantity')
        .gt('expires_at', new Date().toISOString());

      if (user?.id && headerSession) {
        lockQuery = lockQuery.or(`user_id.eq.${user.id},session_id.eq.${headerSession}`);
      } else if (user?.id) {
        lockQuery = lockQuery.eq('user_id', user.id);
      } else if (headerSession) {
        lockQuery = lockQuery.eq('session_id', headerSession);
      }

      const { data: myLocks } = await lockQuery;
      for (const l of myLocks || []) {
        myLockMap.set(l.menu_item_id, (myLockMap.get(l.menu_item_id) || 0) + (l.quantity || 0));
      }
    } catch {}

    for (const reqItem of normalizedItems) {
      const item = menuMap.get(reqItem.menu_item_id);
      if (!item || item.is_archived) {
        return c.json(
          { success: false, error: { code: 'ITEM_NOT_FOUND', message: `Item ${reqItem.menu_item_id} not found` } },
          404
        );
      }
      if (!item.is_available) {
        return c.json(
          { success: false, error: { code: 'ITEM_UNAVAILABLE', message: `Item "${item.name}" is sold out or unavailable` } },
          400
        );
      }
      if (item.track_inventory) {
        const lockedByCaller = myLockMap.get(item.id) || 0;
        const availableStock = Math.max(item.stock_quantity, item.stock_quantity + lockedByCaller);
        if (availableStock < reqItem.quantity) {
          return c.json(
            {
              success: false,
              error: {
                code: 'INSUFFICIENT_STOCK',
                message: `Item "${item.name}" has insufficient stock (available: ${availableStock})`,
              },
            },
            400
          );
        }
      }
    }

    let calculatedTotal = 0;
    const orderItemsToInsert: any[] = [];

    for (const reqItem of normalizedItems) {
      const item = menuMap.get(reqItem.menu_item_id)!;
      const unitPrice = Number(item.price || 0);
      const quantity = Number(reqItem.quantity || 0);
      const lineTotal = unitPrice * quantity;
      if (!Number.isFinite(lineTotal) || lineTotal <= 0 || quantity <= 0) {
        return c.json(
          {
            success: false,
            error: {
              code: 'INVALID_ITEM_TOTAL',
              message: `Invalid quantity or price for item "${item.name}"`,
            },
          },
          400
        );
      }
      calculatedTotal += lineTotal;

      orderItemsToInsert.push({
        menu_item_id: item.id,
        item_name: item.name,
        unit_price: unitPrice,
        quantity,
        line_total: lineTotal,
      });
    }

    const orderNumber = await generateUniqueOrderNumber(adminClient);

    let razorpayOrderId: string | null = null;
    if (paymentMethod === 'razorpay') {
      if (c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET) {
        try {
          const rzpOrder = await createRazorpayOrder(c.env, {
            amountPaise: calculatedTotal,
            receipt: orderNumber,
            notes: {
              customer_id: user.id,
              order_number: orderNumber,
            },
          });
          razorpayOrderId = rzpOrder.id;
        } catch (err: any) {
          return c.json(
            {
              success: false,
              error: {
                code: 'PAYMENT_GATEWAY_ERROR',
                message: err?.message || 'Failed to initialize payment gateway order',
              },
            },
            502
          );
        }
      } else {
        razorpayOrderId = `order_sim_${Date.now()}`;
      }

      const intentPayload = {
        customer_id: user.id,
        order_number: orderNumber,
        items: orderItemsToInsert,
        subtotal: calculatedTotal,
        total: calculatedTotal,
        idempotency_key: idempotencyKey,
        session_id: headerSession ? String(headerSession) : null,
        razorpay_order_id: razorpayOrderId,
        created_at: new Date().toISOString(),
      };

      try {
        const storeTable = adminClient.from('store_settings');
        let intentWriteRes: any = null;
        if (storeTable && typeof storeTable.upsert === 'function') {
          intentWriteRes = await storeTable.upsert(
            {
              key: getRazorpayIntentKey(razorpayOrderId),
              value: intentPayload,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
          );
        } else if (storeTable && typeof storeTable.insert === 'function') {
          intentWriteRes = await storeTable.insert({
            key: getRazorpayIntentKey(razorpayOrderId),
            value: intentPayload,
            updated_at: new Date().toISOString(),
          });
        }
        if (intentWriteRes?.error) {
          return c.json(
            {
              success: false,
              error: {
                code: 'INTENT_PERSIST_FAILED',
                message: 'Could not initialize recoverable payment intent. Please retry.',
              },
            },
            500
          );
        }
      } catch {
        return c.json(
          {
            success: false,
            error: {
              code: 'INTENT_PERSIST_FAILED',
              message: 'Could not initialize recoverable payment intent. Please retry.',
            },
          },
          500
        );
      }

      return c.json(
        {
          success: true,
          data: {
            id: null,
            order_id: null,
            pending_payment: true,
            order_number: orderNumber,
            subtotal: calculatedTotal,
            total: calculatedTotal,
            items: orderItemsToInsert,
            is_idempotent_replay: false,
            razorpay_order_id: razorpayOrderId,
            razorpay_key_id: c.env?.RAZORPAY_KEY_ID || null,
            key_id: c.env?.RAZORPAY_KEY_ID || null,
            amount: calculatedTotal,
            currency: 'INR',
          },
        },
        201
      );
    }

    const isWallet = paymentMethod === 'wallet';
    const isPayLater = paymentMethod === 'pay_later';

    let walletBalanceAfterDebit: number | null = null;
    if (isWallet) {
      try {
        const currentWallet = await getOrCreateWalletBalance(adminClient, user.id);
        if (currentWallet.balance_paise < calculatedTotal) {
          return c.json(
            {
              success: false,
              error: {
                code: 'INSUFFICIENT_WALLET_BALANCE',
                message: `Insufficient Cafeteria Wallet balance (Available: ₹${(currentWallet.balance_paise / 100).toFixed(2)}, Required: ₹${(calculatedTotal / 100).toFixed(2)})`,
              },
            },
            400
          );
        }
      } catch (err: any) {
        return c.json(
          {
            success: false,
            error: {
              code: 'WALLET_CHECK_FAILED',
              message: err?.message || 'Unable to verify wallet balance',
            },
          },
          500
        );
      }
    }

    const qrVerificationToken = isPayLater || isWallet ? orderNumber : null;
    const nowIso = new Date().toISOString();

    const { data: createdOrder, error: orderErr } = await adminClient
      .from('orders')
      .insert({
        customer_id: user.id,
        order_number: orderNumber,
        order_stage: 'ORDER_PLACED',
        order_status: isPayLater || isWallet ? 'ORDER_PLACED' : 'pending',
        payment_status: isWallet ? 'paid' : 'unpaid',
        payment_method: paymentMethod,
        paid_at: isWallet ? nowIso : null,
        qr_verification_token: qrVerificationToken,
        subtotal: calculatedTotal,
        total: calculatedTotal,
        idempotency_key: idempotencyKey,
        confirmed_at: isPayLater || isWallet ? nowIso : null,
        razorpay_order_id: razorpayOrderId,
      })
      .select('*')
      .single();

    if (orderErr || !createdOrder) {
      return c.json(
        { success: false, error: { code: 'ORDER_CREATION_FAILED', message: orderErr?.message || 'Failed to place order' } },
        500
      );
    }

    if (isWallet && calculatedTotal > 0) {
      try {
        const debitRes = await debitWalletForOrder(adminClient, {
          userId: user.id,
          orderId: createdOrder.id,
          amountPaise: calculatedTotal,
          referenceCode: orderNumber,
          note: `Canteen Order #${orderNumber}`,
        });
        walletBalanceAfterDebit = debitRes.balancePaise;
      } catch (debitErr: any) {
        try {
          await adminClient.from('orders').delete().eq('id', createdOrder.id);
        } catch {}
        const msg = debitErr?.message || 'Wallet debit failed';
        const isInsufficient = msg.includes('ERR_INSUFFICIENT_WALLET_BALANCE');
        return c.json(
          {
            success: false,
            error: {
              code: isInsufficient ? 'INSUFFICIENT_WALLET_BALANCE' : 'WALLET_DEBIT_FAILED',
              message: isInsufficient
                ? 'Insufficient Cafeteria Wallet balance. Please recharge your wallet and try again.'
                : msg,
            },
          },
          isInsufficient ? 400 : 500
        );
      }
    }

    const insertedItems = await ensureOrderItemsRecorded(
      adminClient,
      createdOrder.id,
      orderItemsToInsert
    );

    for (const reqItem of normalizedItems) {
      const item = menuMap.get(reqItem.menu_item_id)!;
      if (item.track_inventory) {
        const lockedByCaller = myLockMap.get(item.id) || 0;
        let nextStock: number;
        if (item.stock_quantity >= reqItem.quantity) {
          nextStock = item.stock_quantity - reqItem.quantity;
        } else {
          const unreservedNeeded = Math.max(0, reqItem.quantity - lockedByCaller);
          nextStock = Math.max(0, item.stock_quantity - unreservedNeeded);
        }

        await adminClient
          .from('menu_items')
          .update({
            stock_quantity: nextStock,
            is_available: nextStock > 0 ? item.is_available : false,
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.id);

        await adminClient.from('inventory_logs').insert({
          menu_item_id: item.id,
          quantity_change: -reqItem.quantity,
          reason: 'order_placed',
          order_id: createdOrder.id,
          actor_id: user.id,
        });
      }
    }

    try {
      await adminClient
        .from('cart_item_locks')
        .delete()
        .eq('user_id', user.id);

      const headerSession = c.req.header('x-session-id') || c.req.query('session_id');
      if (headerSession) {
        await adminClient
          .from('cart_item_locks')
          .delete()
          .eq('session_id', headerSession);
      }
    } catch {}

    return c.json(
      {
        success: true,
        data: {
          ...createdOrder,
          id: createdOrder.id,
          order_id: createdOrder.id,
          items: insertedItems || [],
          is_idempotent_replay: false,
          razorpay_order_id: razorpayOrderId,
          razorpay_key_id: c.env?.RAZORPAY_KEY_ID || null,
          key_id: c.env?.RAZORPAY_KEY_ID || null,
          amount: calculatedTotal,
          currency: 'INR',
          ...(walletBalanceAfterDebit !== null ? { wallet_balance_paise: walletBalanceAfterDebit } : {}),
        },
      },
      201
    );
  }
);

customerOrdersRouter.post(
  '/verify-payment',
  zValidator('json', VerifyPaymentSchema),
  async (c) => {
    const user = c.get('user');
    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const result = await completeRazorpayOrderPayment({
      env: c.env,
      adminClient,
      orderId: order_id || null,
      customerId: user.id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!result.ok) {
      return c.json(
        { success: false, error: { code: result.code, message: result.message } },
        result.status as 400 | 403 | 404 | 500 | 502
      );
    }

    return c.json({
      success: true,
      data: {
        ...result.order,
        items: sanitizeReceiptItems(result.order.order_items || [], result.order.subtotal ?? result.order.total),
        ...(result.alreadyPaid ? { is_already_paid: true } : {}),
      },
    });
  }
);

customerOrdersRouter.post(
  '/cancel-intent',
  zValidator(
    'json',
    z.object({
      razorpay_order_id: z.string().min(1, 'Razorpay order ID required'),
    })
  ),
  async (c) => {
    const user = c.get('user');
    const { razorpay_order_id } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (adminClient) {
      const reconciled = await reconcileRazorpayOrderIntent({
        env: c.env,
        adminClient,
        razorpayOrderId: razorpay_order_id,
        customerId: user.id,
      });

      if (reconciled.paid && reconciled.order) {
        return c.json({
          success: true,
          data: {
            cancelled: false,
            paid: true,
            order: {
              ...reconciled.order,
              items: reconciled.order.order_items || [],
            },
          },
        });
      }

      const canSafelyDelete =
        reconciled.gatewayChecked ||
        razorpay_order_id.startsWith('order_sim_') ||
        !c.env?.RAZORPAY_KEY_ID ||
        !c.env?.RAZORPAY_KEY_SECRET;

      if (canSafelyDelete) {
        const intent = await readRazorpayOrderIntent(adminClient, razorpay_order_id);
        if (!intent || intent.customer_id === user.id) {
          await deleteRazorpayOrderIntent(adminClient, razorpay_order_id);
        }
      }
    }

    return c.json({ success: true, data: { cancelled: true, paid: false } });
  }
);

customerOrdersRouter.get('/intent-status/:razorpayOrderId', async (c) => {
  const user = c.get('user');
  const razorpayOrderId = c.req.param('razorpayOrderId');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient || !razorpayOrderId) {
    return c.json({ success: true, data: { paid: false } });
  }

  const reconciled = await reconcileRazorpayOrderIntent({
    env: c.env,
    adminClient,
    razorpayOrderId,
    customerId: user.id,
  });

  if (reconciled.paid && reconciled.order) {
    return c.json({
      success: true,
      data: {
        paid: true,
        order: {
          ...reconciled.order,
          items: sanitizeReceiptItems(
            reconciled.order.order_items || [],
            reconciled.order.subtotal ?? reconciled.order.total
          ),
        },
      },
    });
  }

  return c.json({ success: true, data: { paid: false } });
});

customerOrdersRouter.post('/reconcile-pending', async (c) => {
  const user = c.get('user');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json({ success: true, data: { recovered_count: 0, orders: [] } });
  }

  const recovered = await reconcileUserPendingIntents({
    env: c.env,
    adminClient,
    customerId: user.id,
  });

  return c.json({
    success: true,
    data: {
      recovered_count: recovered.length,
      orders: recovered.map((o: any) => ({
        ...o,
        items: sanitizeReceiptItems(o.order_items || [], o.subtotal ?? o.total),
      })),
    },
  });
});

customerOrdersRouter.get('/me', async (c) => {
  const user = c.get('user');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  await reconcileUserPendingIntents({
    env: c.env,
    adminClient,
    customerId: user.id,
  });

  const { data: orders, error } = await adminClient
    .from('orders')
    .select('*, order_items(*)')
    .eq('customer_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const validOrders = (orders || []).filter(
    (o: any) =>
      o.payment_status === 'paid' ||
      o.payment_status === 'refunded' ||
      o.order_status === 'cancelled' ||
      o.order_stage === 'CANCELLED' ||
      o.payment_method === 'pay_later'
  );

  const formatted = validOrders.map((o: any) => {
    const stage =
      o.order_stage === 'CANCELLED' || o.order_status === 'cancelled'
        ? 'CANCELLED'
        : o.order_stage === 'COLLECTED' || o.order_status === 'completed' || o.order_status === 'COLLECTED'
          ? 'COLLECTED'
          : 'ORDER_PLACED';
    return {
      ...o,
      order_stage: stage,
      items: sanitizeReceiptItems(o.order_items || [], o.subtotal ?? o.total),
    };
  });

  return c.json({ success: true, data: formatted });
});

customerOrdersRouter.get('/me/monthly-spending', async (c) => {
  const user = c.get('user');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const rawMonths = parseInt(c.req.query('months') || '6', 10);
  const monthsCount = [3, 6, 12].includes(rawMonths) ? rawMonths : 6;

  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffsetMs);
  const currentYear = nowIst.getUTCFullYear();
  const currentMonthIdx = nowIst.getUTCMonth();

  const bucketList: Array<{
    monthKey: string;
    label: string;
    shortLabel: string;
    totalPaise: number;
    onlinePaise: number;
    walletPaise: number;
    payLaterPaise: number;
    orderCount: number;
  }> = [];

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const bucketMap = new Map<string, (typeof bucketList)[number]>();

  for (let i = monthsCount - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(currentYear, currentMonthIdx - i, 1));
    const yr = d.getUTCFullYear();
    const mo = d.getUTCMonth();
    const monthKey = `${yr}-${String(mo + 1).padStart(2, '0')}`;
    const shortLabel = monthNames[mo] || monthKey;
    const label = `${shortLabel} ${yr}`;
    const entry = {
      monthKey,
      label,
      shortLabel,
      totalPaise: 0,
      onlinePaise: 0,
      walletPaise: 0,
      payLaterPaise: 0,
      orderCount: 0,
    };
    bucketList.push(entry);
    bucketMap.set(monthKey, entry);
  }

  const oldestStartUtc = new Date(
    Date.UTC(currentYear, currentMonthIdx - (monthsCount - 1), 1, 0, 0, 0) - istOffsetMs
  );

  const allOrders: any[] = [];
  const baseQuery = adminClient
    .from('orders')
    .select('id, total, payment_status, payment_method, order_status, created_at')
    .eq('customer_id', user.id)
    .gte('created_at', oldestStartUtc.toISOString())
    .order('created_at', { ascending: true });

  if (typeof (baseQuery as any).range === 'function') {
    for (let offset = 0; offset < 5000; offset += 1000) {
      const { data: chunk, error: chunkErr } = await (baseQuery as any).range(offset, offset + 999);
      if (chunkErr) {
        return c.json(
          { success: false, error: { code: 'QUERY_FAILED', message: chunkErr.message } },
          500
        );
      }
      const rows = Array.isArray(chunk) ? chunk : [];
      allOrders.push(...rows);
      if (rows.length < 1000) break;
    }
  } else {
    const { data: orders, error } = await baseQuery;
    if (error) {
      return c.json(
        { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
        500
      );
    }
    if (Array.isArray(orders)) allOrders.push(...orders);
  }

  for (const ord of allOrders) {
    if (ord.order_status === 'cancelled' || ord.payment_status === 'refunded') continue;
    const isValid = ord.payment_status === 'paid' || ord.payment_method === 'pay_later';
    if (!isValid) continue;

    const createdMs = new Date(ord.created_at).getTime();
    if (isNaN(createdMs)) continue;
    const istDate = new Date(createdMs + istOffsetMs);
    const key = `${istDate.getUTCFullYear()}-${String(istDate.getUTCMonth() + 1).padStart(2, '0')}`;
    const bucket = bucketMap.get(key);
    if (!bucket) continue;

    const amount = Number(ord.total || 0);
    bucket.totalPaise += amount;
    bucket.orderCount += 1;
    if (ord.payment_method === 'pay_later') {
      bucket.payLaterPaise += amount;
    } else if (ord.payment_method === 'wallet') {
      bucket.walletPaise += amount;
    } else {
      bucket.onlinePaise += amount;
    }
  }

  const totalRangePaise = bucketList.reduce((acc, b) => acc + b.totalPaise, 0);
  const currentMonth = bucketList[bucketList.length - 1] || null;
  const previousMonth = bucketList.length >= 2 ? bucketList[bucketList.length - 2] : null;

  return c.json({
    success: true,
    data: {
      months_count: monthsCount,
      total_range_paise: totalRangePaise,
      current_month_paise: currentMonth?.totalPaise || 0,
      previous_month_paise: previousMonth?.totalPaise || 0,
      months: bucketList,
    },
  });
});

customerOrdersRouter.get('/pay-later/pending', async (c) => {
  const user = c.get('user');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: orders, error } = await adminClient
    .from('orders')
    .select('id, order_number, total, created_at, payment_status, payment_method, order_stage, order_items(item_name, quantity, line_total)')
    .eq('customer_id', user.id)
    .eq('payment_method', 'pay_later')
    .in('payment_status', ['unpaid', 'pending'])
    .order('created_at', { ascending: false });

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const pendingOrders = orders || [];
  const totalPending = pendingOrders.reduce((sum, o: any) => sum + (o.total || 0), 0);

  return c.json({
    success: true,
    data: {
      total_pending: totalPending,
      order_count: pendingOrders.length,
      orders: pendingOrders,
    },
  });
});

customerOrdersRouter.post(
  '/pay-later/settle',
  zValidator(
    'json',
    z.object({
      settlement_method: z.string().optional().default('upi'),
      upi_reference: z.string().max(100).optional().nullable(),
    })
  ),
  async (c) => {
    const user = c.get('user');
    const { upi_reference } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const { data: pendingOrders, error: fetchErr } = await adminClient
      .from('orders')
      .select('id, total')
      .eq('customer_id', user.id)
      .eq('payment_method', 'pay_later')
      .in('payment_status', ['unpaid', 'pending']);

    if (fetchErr) {
      return c.json(
        { success: false, error: { code: 'QUERY_FAILED', message: fetchErr.message } },
        500
      );
    }

    if (!pendingOrders || pendingOrders.length === 0) {
      return c.json(
        { success: false, error: { code: 'NO_PENDING_DUES', message: 'No outstanding Pay Later dues found' } },
        400
      );
    }

    const totalToSettle = pendingOrders.reduce((acc, o: any) => acc + (o.total || 0), 0);
    const orderIds = pendingOrders.map((o: any) => o.id);
    const now = new Date().toISOString();
    const { error: updateErr } = await adminClient
      .from('orders')
      .update({
        payment_status: 'paid',
        paid_at: now,
        pay_later_settled_at: now,
        pay_later_settled_via: `upi:${upi_reference || 'simulated'}`,
        updated_at: now,
      })
      .in('id', orderIds);

    if (updateErr) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        settled_orders_count: pendingOrders.length,
        total_settled: totalToSettle,
        settlement_method: 'upi',
        settled_at: now,
      },
    });
  }
);

const InitiateSettlementSchema = z.object({
  amount: z.number().int().positive('Payment amount must be greater than 0'),
});

customerOrdersRouter.post(
  '/pay-later/initiate-settlement',
  zValidator('json', InitiateSettlementSchema),
  async (c) => {
    const user = c.get('user');
    const userProfile = c.get('profile');
    const { amount } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const { data: pendingOrders, error: fetchErr } = await adminClient
      .from('orders')
      .select('id, total')
      .eq('customer_id', user.id)
      .eq('payment_method', 'pay_later')
      .in('payment_status', ['unpaid', 'pending'])
      .order('created_at', { ascending: true });

    if (fetchErr) {
      return c.json(
        { success: false, error: { code: 'QUERY_FAILED', message: fetchErr.message } },
        500
      );
    }

    const totalPending = (pendingOrders || []).reduce((sum, o: any) => sum + (o.total || 0), 0);
    if (!pendingOrders || pendingOrders.length === 0 || totalPending <= 0) {
      return c.json(
        { success: false, error: { code: 'NO_PENDING_DUES', message: 'No outstanding Pay Later dues found' } },
        400
      );
    }

    if (amount > totalPending) {
      return c.json(
        { success: false, error: { code: 'AMOUNT_EXCEEDS_DUES', message: 'Payment amount exceeds outstanding Pay Later debt' } },
        400
      );
    }

    let razorpayOrderId: string;
    if (c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET) {
      try {
        const rzpOrder = await createRazorpayOrder(c.env, {
          amountPaise: amount,
          receipt: `pl_${Date.now()}`.slice(0, 40),
          notes: {
            type: 'pay_later_settlement',
            customer_id: user.id,
            amount: amount.toString(),
          },
        });
        razorpayOrderId = rzpOrder.id;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Gateway initialization failed';
        return c.json(
          { success: false, error: { code: 'GATEWAY_ERROR', message: msg } },
          500
        );
      }
    } else {
      razorpayOrderId = `order_sim_${Date.now()}`;
    }

    try {
      const firstPendingOrderId = pendingOrders[0]?.id;
      if (firstPendingOrderId) {
        const paymentsTable = adminClient.from('payments');
        if (paymentsTable && typeof paymentsTable.insert === 'function') {
          await paymentsTable.insert({
            order_id: firstPendingOrderId,
            customer_id: user.id,
            razorpay_order_id: razorpayOrderId,
            amount,
            currency: 'INR',
            status: 'created',
            payment_method: 'razorpay',
          });
        }
      }
    } catch {}

    let customerName = userProfile?.display_name || user.email?.split('@')[0] || 'Faculty Member';
    let customerPhone = userProfile?.phone || '';

    return c.json({
      success: true,
      data: {
        razorpay_order_id: razorpayOrderId,
        razorpay_key_id: c.env?.RAZORPAY_KEY_ID || null,
        key_id: c.env?.RAZORPAY_KEY_ID || null,
        amount,
        currency: 'INR',
        customer: {
          name: customerName,
          email: user.email || '',
          phone: customerPhone,
        },
      },
    });
  }
);

const VerifySettlementSchema = z.object({
  razorpay_order_id: z.string().min(1, 'Razorpay order ID required'),
  razorpay_payment_id: z.string().min(1, 'Razorpay payment ID required'),
  razorpay_signature: z.string().min(1, 'Razorpay signature required'),
  amount: z.number().int().positive('Payment amount must be greater than 0'),
});

customerOrdersRouter.post(
  '/pay-later/verify-settlement',
  zValidator('json', VerifySettlementSchema),
  async (c) => {
    const user = c.get('user');
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    if (c.env?.RAZORPAY_KEY_SECRET && !razorpay_order_id.startsWith('order_sim_')) {
      const isValid = await verifyRazorpayCheckoutSignature(
        c.env.RAZORPAY_KEY_SECRET,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      );
      if (!isValid) {
        return c.json(
          { success: false, error: { code: 'INVALID_SIGNATURE', message: 'Payment signature verification failed' } },
          400
        );
      }
    }

    const settleResult = await applyPayLaterSettlementOrders({
      adminClient,
      customerId: user.id,
      amount,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!settleResult.ok) {
      return c.json(
        { success: false, error: { code: settleResult.code, message: settleResult.message } },
        settleResult.status as 400 | 500
      );
    }

    return c.json({
      success: true,
      data: {
        amount_settled: settleResult.amountSettled,
        fully_settled_count: settleResult.fullySettledCount,
        partially_settled: settleResult.partiallySettled,
        remaining_pending: settleResult.remainingPending,
        settled_at: settleResult.settledAt,
      },
    });
  }
);

customerOrdersRouter.get('/pay-later/settlement-status', async (c) => {
  const user = c.get('user');
  const razorpayOrderId = c.req.query('razorpay_order_id')?.trim();
  const adminClient = getSupabaseAdminClient(c.env);

  if (!razorpayOrderId) {
    return c.json(
      { success: false, error: { code: 'MISSING_ORDER_ID', message: 'razorpay_order_id is required' } },
      400
    );
  }

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: paymentRow, error: payErr } = await adminClient
    .from('payments')
    .select('id, status, amount, customer_id, captured_at')
    .eq('razorpay_order_id', razorpayOrderId)
    .maybeSingle();

  if (payErr || !paymentRow) {
    return c.json(
      { success: false, error: { code: 'PAYMENT_NOT_FOUND', message: 'Settlement record not found' } },
      404
    );
  }

  if (paymentRow.customer_id !== user.id) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } },
      403
    );
  }

  const { data: pendingOrders } = await adminClient
    .from('orders')
    .select('total')
    .eq('customer_id', user.id)
    .eq('payment_method', 'pay_later')
    .in('payment_status', ['unpaid', 'pending']);

  const remainingPending = (pendingOrders || []).reduce(
    (sum: number, o: any) => sum + (o.total || 0),
    0
  );

  return c.json({
    success: true,
    data: {
      razorpay_order_id: razorpayOrderId,
      status: paymentRow.status,
      settled: paymentRow.status === 'captured',
      amount: paymentRow.amount,
      remaining_pending: remainingPending,
      settled_at: paymentRow.captured_at || null,
    },
  });
});

customerOrdersRouter.get('/:id', async (c) => {
  const user = c.get('user');
  const orderId = c.req.param('id');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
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

  if (order.customer_id !== user.id) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Access denied: You do not own this order' } },
      403
    );
  }

  const qrExpiryConfig = await getQrExpiryConfig(adminClient);
  const serverNow = new Date();
  const isExpired = isOrderQrExpired(order.created_at, serverNow, qrExpiryConfig);

  return c.json({
    success: true,
    data: {
      ...order,
      order_stage:
        order.order_stage === 'CANCELLED' || order.order_status === 'cancelled'
          ? 'CANCELLED'
          : order.order_stage === 'COLLECTED' || order.order_status === 'completed' || order.order_status === 'COLLECTED'
            ? 'COLLECTED'
            : 'ORDER_PLACED',
      items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
      is_expired: isExpired,
      server_now: serverNow.toISOString(),
      qr_expiry_config: qrExpiryConfig,
    },
  });
});

customerOrdersRouter.get('/:id/receipt', async (c) => {
  const user = c.get('user');
  const profile = c.get('profile');
  const orderId = c.req.param('id');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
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

  if (order.customer_id !== user.id && !['developer', 'admin', 'recharge'].includes(profile.app_role)) {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Access denied: You do not own this order' } },
      403
    );
  }

  const qrExpiryConfig = await getQrExpiryConfig(adminClient);
  const serverNow = new Date();
  const isExpired = isOrderQrExpired(order.created_at, serverNow, qrExpiryConfig);

  return c.json({
    success: true,
    data: {
      id: order.id,
      order_number: order.order_number,
      created_at: order.created_at,
      paid_at: order.paid_at,
      payment_method: order.payment_method || 'razorpay',
      payment_status: order.payment_status,
      order_stage: order.order_stage === 'COLLECTED' || order.order_status === 'completed' || order.order_status === 'COLLECTED' ? 'COLLECTED' : 'ORDER_PLACED',
      order_status: order.order_status,
      subtotal: order.subtotal,
      total: order.total,
      qr_verification_token: order.qr_verification_token,
      collected_at: order.collected_at,
      razorpay_order_id: order.razorpay_order_id,
      razorpay_payment_id: order.razorpay_payment_id,
      is_expired: isExpired,
      server_now: serverNow.toISOString(),
      qr_expiry_config: qrExpiryConfig,
      customer: {
        id: user.id,
        display_name: profile.display_name || 'Customer',
        email: user.email,
        account_type: profile.account_type || 'student',
      },
      items: sanitizeReceiptItems(order.order_items || [], order.subtotal ?? order.total),
      canteen: {
        name: 'Cafteria College Canteen',
        campus: 'Campus Main Facility',
        address: 'Student Centre, Food Court Level 1',
        notice: 'Official Cafteria Receipt.',
      },
    },
  });
});
