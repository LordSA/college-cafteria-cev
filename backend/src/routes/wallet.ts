import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import { createRazorpayOrder } from '../lib/razorpay';
import { signWalletQrToken, verifyWalletQrToken } from '../lib/walletQr';
import {
  WALLET_POLICY,
  getOrCreateWalletBalance,
  getWalletIntentKey,
  PendingWalletRechargeIntent,
} from '../lib/walletLedger';

const QrRequestSchema = z.object({
  mode: z.enum(['store', 'friend']),
});

const VerifyFriendQrSchema = z.object({
  qr_token: z.string().min(8, 'Friend QR code is required').max(500),
});

const FriendRechargeOrderSchema = z.object({
  qr_token: z.string().min(8, 'Friend QR code is required').max(500),
  amount_paise: z
    .number()
    .int('Amount must be a whole integer in paise')
    .min(
      WALLET_POLICY.MIN_ONLINE_RECHARGE_PAISE,
      `Minimum online recharge amount is ₹${(WALLET_POLICY.MIN_ONLINE_RECHARGE_PAISE / 100).toFixed(0)}`
    )
    .max(
      WALLET_POLICY.MAX_ONLINE_RECHARGE_PAISE,
      `Maximum online recharge amount is ₹${(WALLET_POLICY.MAX_ONLINE_RECHARGE_PAISE / 100).toFixed(0)}`
    ),
});

export const walletRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

walletRouter.use('*', requireAuth);

walletRouter.get('/me', async (c) => {
  const user = c.get('user');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  try {
    const wallet = await getOrCreateWalletBalance(adminClient, user.id);

    const { data: txRows, error: txErr } = await adminClient
      .from('wallet_transactions')
      .select('*')
      .or(`wallet_user_id.eq.${user.id},actor_user_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .limit(60);

    if (txErr) {
      return c.json(
        { success: false, error: { code: 'QUERY_FAILED', message: txErr.message } },
        500
      );
    }

    const userIdsToResolve = Array.from(
      new Set(
        (txRows || [])
          .flatMap((tx: any) => [tx.wallet_user_id, tx.actor_user_id])
          .filter((id: any) => Boolean(id) && id !== user.id)
      )
    );

    const nameMap = new Map<string, string>();
    if (userIdsToResolve.length > 0) {
      try {
        const { data: profiles } = await adminClient
          .from('profiles')
          .select('id, display_name, email')
          .in('id', userIdsToResolve);

        for (const prof of profiles || []) {
          nameMap.set(
            prof.id,
            prof.display_name || (prof.email ? prof.email.split('@')[0] : 'Campus User')
          );
        }
      } catch {}
    }

    const transactions = (txRows || []).map((tx: any) => ({
      ...tx,
      is_incoming_to_me: tx.wallet_user_id === user.id,
      counterparty_name:
        tx.wallet_user_id === user.id
          ? tx.actor_user_id && tx.actor_user_id !== user.id
            ? nameMap.get(tx.actor_user_id) || null
            : null
          : nameMap.get(tx.wallet_user_id) || 'Student',
    }));

    return c.json({
      success: true,
      data: {
        wallet: {
          ...wallet,
          balance_inr: (wallet.balance_paise / 100).toFixed(2),
        },
        transactions,
        policy: WALLET_POLICY,
      },
    });
  } catch (err: any) {
    return c.json(
      { success: false, error: { code: 'WALLET_FETCH_FAILED', message: err?.message || 'Failed to load wallet' } },
      500
    );
  }
});

walletRouter.post('/qr', zValidator('json', QrRequestSchema), async (c) => {
  const user = c.get('user');
  const { mode } = c.req.valid('json');

  const signed = await signWalletQrToken({
    userId: user.id,
    mode,
    env: c.env,
  });

  return c.json({
    success: true,
    data: {
      mode: signed.mode,
      qr_token: signed.qrToken,
      expires_at: new Date(signed.expiresAt * 1000).toISOString(),
      expires_in_seconds: signed.expiresInSeconds,
    },
  });
});

walletRouter.post('/friend/verify-qr', zValidator('json', VerifyFriendQrSchema), async (c) => {
  const user = c.get('user');
  const { qr_token } = c.req.valid('json');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const verified = await verifyWalletQrToken({
    rawToken: qr_token,
    expectedMode: 'friend',
    env: c.env,
  });

  if (!verified.ok) {
    return c.json(
      { success: false, error: { code: verified.code, message: verified.message } },
      verified.status as 400
    );
  }

  if (verified.userId === user.id) {
    return c.json(
      {
        success: false,
        error: {
          code: 'SELF_RECHARGE_FORBIDDEN',
          message: 'Friend QR can only be scanned by another student. Use Store QR at the counter to load your own wallet.',
        },
      },
      400
    );
  }

  const { data: targetProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, display_name, email, account_type, avatar_key, app_role')
    .eq('id', verified.userId)
    .maybeSingle();

  if (profErr || !targetProfile) {
    return c.json(
      { success: false, error: { code: 'USER_NOT_FOUND', message: 'Student wallet profile not found' } },
      404
    );
  }

  return c.json({
    success: true,
    data: {
      qr_token: verified.normalizedToken,
      expires_at: new Date(verified.expiresAt * 1000).toISOString(),
      target_user: {
        id: targetProfile.id,
        display_name:
          targetProfile.display_name ||
          (targetProfile.email ? targetProfile.email.split('@')[0] : 'Student'),
        account_type: targetProfile.account_type || 'student',
        avatar_key: targetProfile.avatar_key || null,
      },
      policy: WALLET_POLICY,
    },
  });
});

walletRouter.post('/friend/create-order', zValidator('json', FriendRechargeOrderSchema), async (c) => {
  const user = c.get('user');
  const payerProfile = c.get('profile');
  const { qr_token, amount_paise } = c.req.valid('json');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const verified = await verifyWalletQrToken({
    rawToken: qr_token,
    expectedMode: 'friend',
    env: c.env,
  });

  if (!verified.ok) {
    return c.json(
      { success: false, error: { code: verified.code, message: verified.message } },
      verified.status as 400
    );
  }

  if (verified.userId === user.id) {
    return c.json(
      {
        success: false,
        error: {
          code: 'SELF_RECHARGE_FORBIDDEN',
          message: 'Friend QR must be scanned and paid by another student.',
        },
      },
      400
    );
  }

  const { data: targetProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, display_name, email, account_type')
    .eq('id', verified.userId)
    .maybeSingle();

  if (profErr || !targetProfile) {
    return c.json(
      { success: false, error: { code: 'USER_NOT_FOUND', message: 'Recipient student not found' } },
      404
    );
  }

  const targetName: string = String(
    targetProfile.display_name ||
      (targetProfile.email ? targetProfile.email.split('@')[0] : 'Student') ||
      'Student'
  );
  const payerName: string = String(
    payerProfile?.display_name ||
      (user.email ? user.email.split('@')[0] : 'Student') ||
      'Student'
  );

  const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const referenceCode = `WLT-${dateTag}-${randomSuffix}`;

  const notes = {
    type: 'wallet_recharge',
    purpose: 'wallet_topup_friend',
    source_channel: 'razorpay_friend',
    target_user_id: targetProfile.id,
    payer_user_id: user.id,
    target_name: targetName,
    payer_name: payerName,
    reference_code: referenceCode,
  };

  let razorpayOrderId: string;
  if (c.env?.RAZORPAY_KEY_ID && c.env?.RAZORPAY_KEY_SECRET) {
    try {
      const rzpOrder = await createRazorpayOrder(c.env, {
        amountPaise: amount_paise,
        receipt: referenceCode,
        notes,
      });
      razorpayOrderId = rzpOrder.id;
    } catch (err: any) {
      return c.json(
        {
          success: false,
          error: {
            code: 'PAYMENT_GATEWAY_ERROR',
            message: err?.message || 'Failed to initialize Razorpay order for friend recharge',
          },
        },
        502
      );
    }
  } else {
    razorpayOrderId = `order_wlt_sim_${Date.now()}`;
  }

  const intentPayload: PendingWalletRechargeIntent = {
    purpose: 'wallet_topup_friend',
    target_user_id: targetProfile.id,
    target_name: targetName,
    payer_user_id: user.id,
    payer_name: payerName,
    amount_paise,
    reference_code: referenceCode,
    razorpay_order_id: razorpayOrderId,
    source_channel: 'razorpay_friend',
    created_at: new Date().toISOString(),
  };

  try {
    const { error: storeErr } = await adminClient
      .from('store_settings')
      .upsert(
        {
          key: getWalletIntentKey(razorpayOrderId),
          value: intentPayload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );
    if (storeErr) {
      return c.json(
        {
          success: false,
          error: { code: 'INTENT_PERSIST_FAILED', message: 'Failed to save recharge intent' },
        },
        500
      );
    }
  } catch {
    return c.json(
      {
        success: false,
        error: { code: 'INTENT_PERSIST_FAILED', message: 'Failed to save recharge intent' },
      },
      500
    );
  }

  try {
    await adminClient.from('payments').insert({
      order_id: null,
      customer_id: user.id,
      target_user_id: targetProfile.id,
      purpose: 'wallet_topup_friend',
      razorpay_order_id: razorpayOrderId,
      amount: amount_paise,
      currency: 'INR',
      status: 'created',
      payment_method: 'wallet_recharge',
    });
  } catch {}

  return c.json(
    {
      success: true,
      data: {
        razorpay_order_id: razorpayOrderId,
        razorpay_key_id: c.env?.RAZORPAY_KEY_ID || null,
        amount: amount_paise,
        currency: 'INR',
        reference_code: referenceCode,
        target_user: {
          id: targetProfile.id,
          display_name: targetName,
        },
        notes,
        requires_webhook_confirmation: true,
      },
    },
    201
  );
});

walletRouter.get('/topup-status/:razorpayOrderId', async (c) => {
  const user = c.get('user');
  const razorpayOrderId = c.req.param('razorpayOrderId');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient || !razorpayOrderId) {
    return c.json({ success: true, data: { credited: false, status: 'pending' } });
  }

  try {
    const { data: tx } = await adminClient
      .from('wallet_transactions')
      .select('id, wallet_user_id, actor_user_id, amount_paise, reference_code, razorpay_payment_id, created_at')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();

    if (tx && (tx.wallet_user_id === user.id || tx.actor_user_id === user.id)) {
      return c.json({
        success: true,
        data: {
          credited: true,
          status: 'credited',
          transaction: tx,
        },
      });
    }

    const { data: paymentRow } = await adminClient
      .from('payments')
      .select('status, error_description')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();

    if (paymentRow?.status === 'failed') {
      return c.json({
        success: true,
        data: {
          credited: false,
          status: 'failed',
          error: paymentRow.error_description || 'Payment failed',
        },
      });
    }
  } catch {}

  return c.json({
    success: true,
    data: {
      credited: false,
      status: 'awaiting_webhook',
    },
  });
});
