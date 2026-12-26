import type { WalletEntryType, WalletSourceChannel } from '../types/env';

export const WALLET_POLICY = {
  MIN_ONLINE_RECHARGE_PAISE: 1000,
  MAX_ONLINE_RECHARGE_PAISE: 500000,
  MIN_STORE_RECHARGE_PAISE: 100,
  MAX_STORE_RECHARGE_PAISE: 500000,
  NON_WITHDRAWABLE: true,
  CLOSED_LOOP_ONLY: true,
  GATEWAY_FEE_NOTE: 'Online top-ups incur standard Razorpay domestic charges (~2% + 18% GST). Wallet payments at the canteen carry zero gateway fees.',
} as const;

export function getWalletIntentKey(razorpayOrderId: string): string {
  return `rzp_wallet_intent:${razorpayOrderId}`;
}

export interface PendingWalletRechargeIntent {
  purpose: 'wallet_topup_friend' | 'wallet_topup_self';
  target_user_id: string;
  target_name: string;
  payer_user_id: string;
  payer_name: string;
  amount_paise: number;
  reference_code: string;
  razorpay_order_id: string;
  source_channel: 'razorpay_friend' | 'razorpay_self';
  created_at: string;
}

export async function readWalletRechargeIntent(
  adminClient: any,
  razorpayOrderId: string
): Promise<PendingWalletRechargeIntent | null> {
  if (!adminClient || !razorpayOrderId) return null;
  try {
    const { data, error } = await adminClient
      .from('store_settings')
      .select('value')
      .eq('key', getWalletIntentKey(razorpayOrderId))
      .maybeSingle();
    if (error || !data?.value) return null;
    return data.value as PendingWalletRechargeIntent;
  } catch {
    return null;
  }
}

export async function deleteWalletRechargeIntent(
  adminClient: any,
  razorpayOrderId: string
): Promise<void> {
  if (!adminClient || !razorpayOrderId) return;
  try {
    await adminClient
      .from('store_settings')
      .delete()
      .eq('key', getWalletIntentKey(razorpayOrderId));
  } catch {}
}

export async function getOrCreateWalletBalance(adminClient: any, userId: string) {
  const { data: existing, error: selErr } = await adminClient
    .from('wallets')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (selErr) {
    throw new Error(selErr.message);
  }
  if (existing) {
    return {
      user_id: existing.user_id,
      balance_paise: Number(existing.balance_paise ?? 0),
      total_topped_up_paise: Number(existing.total_topped_up_paise ?? 0),
      total_spent_paise: Number(existing.total_spent_paise ?? 0),
      total_refunded_paise: Number(existing.total_refunded_paise ?? 0),
      created_at: existing.created_at,
      updated_at: existing.updated_at,
    };
  }

  const now = new Date().toISOString();
  try {
    const { data: inserted } = await adminClient
      .from('wallets')
      .upsert(
        {
          user_id: userId,
          balance_paise: 0,
          total_topped_up_paise: 0,
          total_spent_paise: 0,
          total_refunded_paise: 0,
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();
    if (inserted) {
      return {
        user_id: inserted.user_id,
        balance_paise: Number(inserted.balance_paise ?? 0),
        total_topped_up_paise: Number(inserted.total_topped_up_paise ?? 0),
        total_spent_paise: Number(inserted.total_spent_paise ?? 0),
        total_refunded_paise: Number(inserted.total_refunded_paise ?? 0),
        created_at: inserted.created_at,
        updated_at: inserted.updated_at,
      };
    }
  } catch {}

  return {
    user_id: userId,
    balance_paise: 0,
    total_topped_up_paise: 0,
    total_spent_paise: 0,
    total_refunded_paise: 0,
    created_at: now,
    updated_at: now,
  };
}

export async function creditWalletAtomic(
  adminClient: any,
  params: {
    targetUserId: string;
    amountPaise: number;
    entryType: Exclude<WalletEntryType, 'order_debit'>;
    sourceChannel: Exclude<WalletSourceChannel, 'canteen_order'>;
    actorUserId?: string | null;
    orderId?: string | null;
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
    referenceCode?: string | null;
    note?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<{
  alreadyProcessed: boolean;
  balancePaise: number;
  transaction: any;
}> {
  if (typeof adminClient.rpc === 'function') {
    const { data, error } = await adminClient.rpc('credit_wallet_atomic', {
      p_target_user_id: params.targetUserId,
      p_amount_paise: params.amountPaise,
      p_entry_type: params.entryType,
      p_source_channel: params.sourceChannel,
      p_actor_user_id: params.actorUserId || null,
      p_order_id: params.orderId || null,
      p_razorpay_order_id: params.razorpayOrderId || null,
      p_razorpay_payment_id: params.razorpayPaymentId || null,
      p_reference_code: params.referenceCode || null,
      p_note: params.note || null,
      p_metadata: params.metadata || {},
    });

    if (error) {
      throw new Error(error.message);
    }

    return {
      alreadyProcessed: Boolean(data?.already_processed),
      balancePaise: Number(data?.balance_paise ?? 0),
      transaction: data?.transaction || null,
    };
  }

  throw new Error('Wallet atomic credit RPC unavailable');
}

export async function debitWalletForOrder(
  adminClient: any,
  params: {
    userId: string;
    orderId: string;
    amountPaise: number;
    referenceCode?: string | null;
    note?: string | null;
  }
): Promise<{
  alreadyProcessed: boolean;
  balancePaise: number;
  transaction: any;
}> {
  if (typeof adminClient.rpc === 'function') {
    const { data, error } = await adminClient.rpc('debit_wallet_for_order', {
      p_user_id: params.userId,
      p_order_id: params.orderId,
      p_amount_paise: params.amountPaise,
      p_reference_code: params.referenceCode || null,
      p_note: params.note || null,
    });

    if (error) {
      throw new Error(error.message);
    }

    return {
      alreadyProcessed: Boolean(data?.already_processed),
      balancePaise: Number(data?.balance_paise ?? 0),
      transaction: data?.transaction || null,
    };
  }

  throw new Error('Wallet atomic debit RPC unavailable');
}

export async function cancelPaidOrderToWallet(
  adminClient: any,
  params: {
    orderId: string;
    actorUserId: string;
    reason?: string | null;
  }
): Promise<{
  order: any;
  walletBalancePaise: number;
  transaction: any;
}> {
  if (typeof adminClient.rpc === 'function') {
    const { data, error } = await adminClient.rpc('cancel_paid_order_to_wallet', {
      p_order_id: params.orderId,
      p_actor_user_id: params.actorUserId,
      p_reason: params.reason || null,
    });

    if (error) {
      throw new Error(error.message);
    }

    return {
      order: data?.order || null,
      walletBalancePaise: Number(data?.wallet_balance_paise ?? 0),
      transaction: data?.transaction || null,
    };
  }

  throw new Error('Cancel order wallet refund RPC unavailable');
}
