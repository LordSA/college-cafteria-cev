import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import { signWalletQrToken, verifyWalletQrToken } from '../src/lib/walletQr';
import type { AuthenticatedUser, UserProfile } from '../src/types/env';

const STUDENT_A_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_B_ID = '22222222-2222-4222-8222-222222222222';
const RECHARGE_OP_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = '44444444-4444-4444-8444-444444444444';

function createMockUser(id: string, email: string): AuthenticatedUser {
  return { id, email, email_confirmed_at: '2026-12-26T00:00:00Z' };
}

function createMockProfile(id: string, role: UserProfile['app_role'], name = 'Test User'): UserProfile {
  return {
    id,
    display_name: name,
    avatar_key: null,
    account_type: 'student',
    requested_account_type: 'student',
    approved_account_type: 'student',
    staff_approval_status: 'not_requested',
    reviewed_by: null,
    reviewed_at: null,
    app_role: role,
    created_at: '2026-12-26T00:00:00Z',
    updated_at: '2026-12-26T00:00:00Z',
  };
}

function createQueryChain(rowsOrRow: any, error: any = null) {
  const result = {
    data: rowsOrRow,
    error,
  };
  const chain: any = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    lt: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    range: vi.fn(() => Promise.resolve({ data: Array.isArray(rowsOrRow) ? rowsOrRow : [], error })),
    maybeSingle: vi.fn(() =>
      Promise.resolve({ data: Array.isArray(rowsOrRow) ? rowsOrRow[0] ?? null : rowsOrRow, error })
    ),
    single: vi.fn(() =>
      Promise.resolve({ data: Array.isArray(rowsOrRow) ? rowsOrRow[0] ?? null : rowsOrRow, error })
    ),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

async function computeWebhookSignature(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('Closed-Loop Wallet System & Role Controls', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Enforces dual-mode HMAC QR boundaries between Store and Friend modes', async () => {
    const storeSigned = await signWalletQrToken({
      userId: STUDENT_B_ID,
      mode: 'store',
      ttlSeconds: 300,
    });
    const friendSigned = await signWalletQrToken({
      userId: STUDENT_B_ID,
      mode: 'friend',
      ttlSeconds: 300,
    });

    expect(storeSigned.qrToken.startsWith('CEV-WST-1.')).toBe(true);
    expect(friendSigned.qrToken.startsWith('CEV-WFR-1.')).toBe(true);

    const storeCheckOk = await verifyWalletQrToken({
      rawToken: storeSigned.qrToken,
      expectedMode: 'store',
    });
    expect(storeCheckOk.ok).toBe(true);
    if (storeCheckOk.ok) {
      expect(storeCheckOk.userId).toBe(STUDENT_B_ID);
    }

    const storeScannedAsFriend = await verifyWalletQrToken({
      rawToken: storeSigned.qrToken,
      expectedMode: 'friend',
    });
    expect(storeScannedAsFriend.ok).toBe(false);
    if (!storeScannedAsFriend.ok) {
      expect(storeScannedAsFriend.code).toBe('WRONG_QR_MODE');
    }

    const friendScannedAsStore = await verifyWalletQrToken({
      rawToken: friendSigned.qrToken,
      expectedMode: 'store',
    });
    expect(friendScannedAsStore.ok).toBe(false);
    if (!friendScannedAsStore.ok) {
      expect(friendScannedAsStore.code).toBe('WRONG_QR_MODE');
    }

    const tampered = `${storeSigned.qrToken.slice(0, -4)}ffff`;
    const tamperedResult = await verifyWalletQrToken({
      rawToken: tampered,
      expectedMode: 'store',
    });
    expect(tamperedResult.ok).toBe(false);
    if (!tamperedResult.ok) {
      expect(tamperedResult.code).toBe('INVALID_QR_SIGNATURE');
    }
  });

  it('Blocks customer and staff roles from offline store cash recharge, allows recharge role', async () => {
    const customerUser = createMockUser(STUDENT_A_ID, 'student@campus.edu');
    const customerProfile = createMockProfile(STUDENT_A_ID, 'customer', 'Student A');

    const storeSigned = await signWalletQrToken({
      userId: STUDENT_B_ID,
      mode: 'store',
      ttlSeconds: 300,
    });

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: customerUser,
      profile: customerProfile,
    });

    const custRes = await app.request('/api/v1/admin/wallet/recharge', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer customer-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ qr_token: storeSigned.qrToken, amount_paise: 10000 }),
    });
    expect(custRes.status).toBe(403);

    const rechargeUser = createMockUser(RECHARGE_OP_ID, 'recharge@campus.edu');
    const rechargeProfile = createMockProfile(RECHARGE_OP_ID, 'recharge', 'Recharge Desk');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: rechargeUser,
      profile: rechargeProfile,
    });

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        already_processed: false,
        balance_paise: 25000,
        transaction: { id: 'tx-store-1' },
      },
      error: null,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return createQueryChain({
            id: STUDENT_B_ID,
            display_name: 'Student B',
            email: 'studentb@campus.edu',
            phone: '9876543210',
            account_type: 'student',
          });
        }
        return createQueryChain(null);
      }),
      rpc: rpcMock,
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const opRes = await app.request('/api/v1/admin/wallet/recharge', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer recharge-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        qr_token: storeSigned.qrToken,
        amount_paise: 15000,
        note: 'Counter 1 cash',
      }),
    });

    expect(opRes.status).toBe(201);
    const json = (await opRes.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.balance_paise).toBe(25000);
    expect(rpcMock).toHaveBeenCalledWith(
      'credit_wallet_atomic',
      expect.objectContaining({
        p_target_user_id: STUDENT_B_ID,
        p_amount_paise: 15000,
        p_entry_type: 'topup_store_cash',
        p_source_channel: 'store_cash',
        p_actor_user_id: RECHARGE_OP_ID,
      })
    );
  });

  it('Credits friend wallet ONLY on valid Razorpay HMAC-SHA256 webhook and preserves idempotency', async () => {
    const webhookSecret = 'test_webhook_secret_123';
    let seenDuplicate = false;

    const rpcMock = vi.fn().mockImplementation(async () => {
      const wasDuplicate = seenDuplicate;
      seenDuplicate = true;
      return {
        data: {
          already_processed: wasDuplicate,
          balance_paise: 5000,
          transaction: { id: 'tx-friend-1' },
        },
        error: null,
      };
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'payment_webhook_events') {
          return createQueryChain(null);
        }
        if (table === 'orders') {
          return createQueryChain(null);
        }
        if (table === 'store_settings') {
          return createQueryChain(null);
        }
        if (table === 'payments') {
          return createQueryChain(null);
        }
        return createQueryChain(null);
      }),
      rpc: rpcMock,
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const payloadObj = {
      event: 'payment.captured',
      id: 'evt_friend_999',
      payload: {
        payment: {
          entity: {
            id: 'pay_friend_999',
            order_id: 'order_rzp_friend_999',
            amount: 5000,
            status: 'captured',
            notes: {
              type: 'wallet_recharge',
              purpose: 'wallet_topup_friend',
              target_user_id: STUDENT_B_ID,
              payer_user_id: STUDENT_A_ID,
              source_channel: 'razorpay_friend',
            },
          },
        },
      },
    };
    const payloadStr = JSON.stringify(payloadObj);

    const invalidRes = await app.request(
      '/api/v1/webhooks/razorpay',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': 'deadbeef',
        },
        body: payloadStr,
      },
      { RAZORPAY_WEBHOOK_SECRET: webhookSecret } as any
    );
    expect(invalidRes.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();

    const validSig = await computeWebhookSignature(webhookSecret, payloadStr);
    const firstRes = await app.request(
      '/api/v1/webhooks/razorpay',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': validSig,
        },
        body: payloadStr,
      },
      { RAZORPAY_WEBHOOK_SECRET: webhookSecret } as any
    );
    expect(firstRes.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith(
      'credit_wallet_atomic',
      expect.objectContaining({
        p_target_user_id: STUDENT_B_ID,
        p_amount_paise: 5000,
        p_razorpay_payment_id: 'pay_friend_999',
      })
    );

    const secondRes = await app.request(
      '/api/v1/webhooks/razorpay',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': validSig,
        },
        body: payloadStr,
      },
      { RAZORPAY_WEBHOOK_SECRET: webhookSecret } as any
    );
    expect(secondRes.status).toBe(200);
    const firstResult = await rpcMock.mock.results[0]?.value;
    const secondResult = await rpcMock.mock.results[1]?.value;
    expect(firstResult.data.already_processed).toBe(false);
    expect(secondResult.data.already_processed).toBe(true);
  });

  it('Enforces minimum online recharge of Rs 10 (1000 paise)', async () => {
    const studentA = createMockUser(STUDENT_A_ID, 'studenta@campus.edu');
    const studentAProfile = createMockProfile(STUDENT_A_ID, 'customer', 'Student A');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: studentA,
      profile: studentAProfile,
    });

    const friendSigned = await signWalletQrToken({
      userId: STUDENT_B_ID,
      mode: 'friend',
      ttlSeconds: 300,
    });

    const res = await app.request('/api/v1/wallet/friend/create-order', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer studenta-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        qr_token: friendSigned.qrToken,
        amount_paise: 500,
      }),
    });

    expect(res.status).toBe(400);
    const json = (await res.json()) as any;
    expect(json.success).toBe(false);
  });

  it('Allows Admin to cancel paid uncollected order and refund back to student wallet', async () => {
    const adminUser = createMockUser(ADMIN_ID, 'admin@campus.edu');
    const adminProfile = createMockProfile(ADMIN_ID, 'admin', 'Admin Counter');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        order: { id: 'ord-cancel-1', order_status: 'cancelled', payment_status: 'refunded' },
        wallet_balance_paise: 9500,
        transaction: { transaction_id: 'tx-refund-1', amount_paise: 4500 },
      },
      error: null,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return createQueryChain({
            id: 'ord-cancel-1',
            order_number: 'CEV-101',
            customer_id: STUDENT_A_ID,
            order_status: 'cancelled',
            order_stage: 'CANCELLED',
            payment_status: 'refunded',
            payment_method: 'razorpay',
            total: 4500,
            order_items: [],
          });
        }
        return createQueryChain([]);
      }),
      rpc: rpcMock,
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const cancelRes = await app.request('/api/v1/admin/orders/ord-cancel-1/cancel', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason: 'Item sold out' }),
    });

    expect(cancelRes.status).toBe(200);
    const json = (await cancelRes.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.wallet_balance_paise).toBe(9500);
    expect(json.data.refund_transaction.transaction_id).toBe('tx-refund-1');
    expect(rpcMock).toHaveBeenCalledWith(
      'cancel_paid_order_to_wallet',
      expect.objectContaining({
        p_order_id: 'ord-cancel-1',
        p_actor_user_id: ADMIN_ID,
        p_reason: 'Item sold out',
      })
    );
  });

  it('Computes Daily Print Sheet razorpay_food_paise and wallet_spent_paise excluding wallet topups and cancelled orders', async () => {
    const adminUser = createMockUser(ADMIN_ID, 'admin@campus.edu');
    const adminProfile = createMockProfile(ADMIN_ID, 'admin', 'Admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const sampleOrders = [
      {
        id: 'o-rzp',
        total: 6000,
        payment_status: 'paid',
        payment_method: 'razorpay',
        order_status: 'ORDER_PLACED',
        order_stage: 'ORDER_PLACED',
        created_at: new Date().toISOString(),
        order_items: [{ menu_item_id: 'm1', item_name: 'Biriyani', unit_price: 6000, quantity: 1, line_total: 6000 }],
      },
      {
        id: 'o-wal',
        total: 2500,
        payment_status: 'paid',
        payment_method: 'wallet',
        order_status: 'COLLECTED',
        order_stage: 'COLLECTED',
        created_at: new Date().toISOString(),
        order_items: [{ menu_item_id: 'm2', item_name: 'Tea & Snack', unit_price: 2500, quantity: 1, line_total: 2500 }],
      },
      {
        id: 'o-can',
        total: 4000,
        payment_status: 'refunded',
        payment_method: 'razorpay',
        order_status: 'cancelled',
        order_stage: 'CANCELLED',
        created_at: new Date().toISOString(),
        order_items: [{ menu_item_id: 'm1', item_name: 'Biriyani', unit_price: 4000, quantity: 1, line_total: 4000 }],
      },
    ];

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return createQueryChain(sampleOrders);
        }
        return createQueryChain([]);
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const sheetRes = await app.request('/api/v1/admin/reports/today-sales-sheet', {
      headers: { Authorization: 'Bearer admin-token' },
    });

    expect(sheetRes.status).toBe(200);
    const json = (await sheetRes.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.razorpay_food_paise).toBe(6000);
    expect(json.data.wallet_spent_paise).toBe(2500);
    expect(json.data.total_income_paise).toBe(8500);
  });

  it('Separates Unspent Wallet Liability, Cash Intake, and Realized Food Sales in /wallet-accounting', async () => {
    const adminUser = createMockUser(ADMIN_ID, 'admin@campus.edu');
    const adminProfile = createMockProfile(ADMIN_ID, 'admin', 'Admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'wallets') {
          return createQueryChain([
            { user_id: STUDENT_A_ID, balance_paise: 12000 },
            { user_id: STUDENT_B_ID, balance_paise: 8000 },
          ]);
        }
        if (table === 'wallet_transactions') {
          return createQueryChain([
            {
              id: 'wt-1',
              wallet_user_id: STUDENT_A_ID,
              entry_type: 'topup_store_cash',
              source_channel: 'store_cash',
              amount_paise: 15000,
              balance_after_paise: 15000,
              actor_user_id: RECHARGE_OP_ID,
              created_at: new Date().toISOString(),
            },
            {
              id: 'wt-2',
              wallet_user_id: STUDENT_B_ID,
              entry_type: 'topup_friend_razorpay',
              source_channel: 'razorpay_friend',
              amount_paise: 10000,
              balance_after_paise: 10000,
              actor_user_id: STUDENT_A_ID,
              razorpay_payment_id: 'pay_friend_1',
              created_at: new Date().toISOString(),
            },
          ]);
        }
        if (table === 'orders') {
          return createQueryChain([
            {
              id: 'o-1',
              total: 6000,
              payment_method: 'razorpay',
              payment_status: 'paid',
              order_status: 'COLLECTED',
              order_stage: 'COLLECTED',
            },
            {
              id: 'o-2',
              total: 3000,
              payment_method: 'wallet',
              payment_status: 'paid',
              order_status: 'ORDER_PLACED',
              order_stage: 'ORDER_PLACED',
            },
          ]);
        }
        return createQueryChain([]);
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const accRes = await app.request('/api/v1/admin/reports/wallet-accounting', {
      headers: { Authorization: 'Bearer admin-token' },
    });

    expect(accRes.status).toBe(200);
    const json = (await accRes.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.unspent_wallet_liability.total_paise).toBe(20000);
    expect(json.data.cash_intake.store_cash_paise).toBe(15000);
    expect(json.data.cash_intake.online_razorpay_paise).toBe(10000);
    expect(json.data.cash_intake.total_paise).toBe(25000);
    expect(json.data.realized_food_sales.direct_razorpay_paise).toBe(6000);
    expect(json.data.realized_food_sales.wallet_orders_paise).toBe(3000);
    expect(json.data.realized_food_sales.total_paise).toBe(9000);
  });
});
