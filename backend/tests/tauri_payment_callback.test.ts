import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import * as razorpayLib from '../src/lib/razorpay';

describe('Tauri External Browser Razorpay Callback & Settlement Suite', () => {
  const baseEnv = {
    CUSTOMER_APP_URL: 'https://cafeteria.cev.ac.in',
    RAZORPAY_KEY_SECRET: 'test-secret',
    RAZORPAY_KEY_ID: 'rzp_test_123',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_test_123',
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test-key',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('POST /api/v1/orders/razorpay-callback works without Authorization header and redirects to /pay/?status=success', async () => {
    vi.spyOn(razorpayLib, 'verifyRazorpayCheckoutSignature').mockResolvedValueOnce(true);
    vi.spyOn(razorpayLib, 'fetchRazorpayPayment').mockResolvedValueOnce({
      id: 'pay_app_123',
      entity: 'payment',
      amount: 9000,
      currency: 'INR',
      status: 'captured',
      order_id: 'order_rzp_app_123',
      method: 'netbanking',
      captured: true,
    });

    const mockOrder = {
      id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      customer_id: 'usr-001',
      order_number: 'CAF-261204-AB12',
      order_stage: 'ORDER_PLACED',
      order_status: 'pending',
      payment_status: 'unpaid',
      payment_method: 'razorpay',
      total: 9000,
      razorpay_order_id: 'order_rzp_app_123',
      qr_verification_token: null,
      order_items: [{ id: 'oi-1', item_name: 'Biriyani', quantity: 1 }],
    };

    const updateOrderMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { ...mockOrder, payment_status: 'paid', razorpay_payment_id: 'pay_app_123' },
            error: null,
          }),
        }),
      }),
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockOrder, error: null }),
              }),
            }),
            update: updateOrderMock,
          };
        }
        if (table === 'payments') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const form = new URLSearchParams({
      razorpay_order_id: 'order_rzp_app_123',
      razorpay_payment_id: 'pay_app_123',
      razorpay_signature: 'sig_valid',
    });

    const res = await app.request(
      `/api/v1/orders/razorpay-callback?order_id=${mockOrder.id}&type=order&source=app`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      baseEnv
    );

    expect(res.status).toBe(303);
    expect(updateOrderMock).toHaveBeenCalledOnce();
    const location = res.headers.get('location') || '';
    expect(location).toBe(
      `https://cafeteria.cev.ac.in/pay/?status=success&type=order&order=${mockOrder.id}&rzp_order=order_rzp_app_123`
    );
  });

  it('POST /api/v1/orders/razorpay-callback redirects to failed on invalid signature without updating orders', async () => {
    vi.spyOn(razorpayLib, 'verifyRazorpayCheckoutSignature').mockResolvedValueOnce(false);

    const mockOrder = {
      id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      customer_id: 'usr-001',
      payment_status: 'unpaid',
      razorpay_order_id: 'order_rzp_bad_123',
      order_items: [],
    };
    const updateOrderMock = vi.fn();

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockOrder, error: null }),
              }),
            }),
            update: updateOrderMock,
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const form = new URLSearchParams({
      razorpay_order_id: 'order_rzp_bad_123',
      razorpay_payment_id: 'pay_bad_123',
      razorpay_signature: 'sig_tampered',
    });

    const res = await app.request(
      `/api/v1/orders/razorpay-callback?order_id=${mockOrder.id}&type=order&source=app`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      baseEnv
    );

    expect(res.status).toBe(303);
    expect(updateOrderMock).not.toHaveBeenCalled();
    const location = res.headers.get('location') || '';
    expect(location).toContain('https://cafeteria.cev.ac.in/pay/?status=failed&type=order');
  });

  it('POST /api/v1/orders/razorpay-callback settles Pay Later dues on type=settlement', async () => {
    vi.spyOn(razorpayLib, 'verifyRazorpayCheckoutSignature').mockResolvedValueOnce(true);
    vi.spyOn(razorpayLib, 'fetchRazorpayPayment').mockResolvedValueOnce({
      id: 'pay_settle_123',
      entity: 'payment',
      amount: 15000,
      currency: 'INR',
      status: 'captured',
      order_id: 'order_rzp_settle_123',
      method: 'upi',
      captured: true,
      notes: { type: 'pay_later_settlement', customer_id: 'fac-001' },
    } as any);

    const pendingOrders = [
      { id: 'ord-pl-1', total: 10000, order_number: 'CAF-1' },
      { id: 'ord-pl-2', total: 5000, order_number: 'CAF-2' },
    ];

    const ordersUpdateIn = vi.fn().mockResolvedValue({ error: null });
    const paymentsUpdateEq = vi.fn().mockResolvedValue({ error: null });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'payrow-1', customer_id: 'fac-001', amount: 15000, status: 'created' },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: paymentsUpdateEq,
            }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({ data: pendingOrders, error: null }),
                  }),
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              in: ordersUpdateIn,
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const form = new URLSearchParams({
      razorpay_order_id: 'order_rzp_settle_123',
      razorpay_payment_id: 'pay_settle_123',
      razorpay_signature: 'sig_valid',
    });

    const res = await app.request(
      '/api/v1/orders/razorpay-callback?type=settlement&source=app',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      baseEnv
    );

    expect(res.status).toBe(303);
    expect(ordersUpdateIn).toHaveBeenCalledWith('id', ['ord-pl-1', 'ord-pl-2']);
    expect(paymentsUpdateEq).toHaveBeenCalledWith('razorpay_order_id', 'order_rzp_settle_123');
    expect(res.headers.get('location')).toBe(
      'https://cafeteria.cev.ac.in/pay/?status=success&type=settlement&rzp_order=order_rzp_settle_123'
    );
  });

  it('GET /api/v1/orders/pay-later/settlement-status returns settled status only for owner', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'fac-001', email: 'faculty@cev.ac.in' } as any,
      profile: { id: 'fac-001', app_role: 'customer', account_type: 'staff_t' } as any,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'payrow-1',
                    customer_id: 'fac-001',
                    amount: 15000,
                    status: 'captured',
                    captured_at: '2026-12-04T08:00:00.000Z',
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/orders/pay-later/settlement-status?razorpay_order_id=order_rzp_settle_123',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer valid-faculty-token' },
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.settled).toBe(true);
    expect(body.data.remaining_pending).toBe(0);
  });

  it('POST /api/v1/auth/google-id-token bypasses requireAuth and validates token schema', async () => {
    const res = await app.request(
      '/api/v1/auth/google-id-token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_token: 'short' }),
      },
      baseEnv
    );

    expect(res.status).toBe(400);
  });

  it('POST /api/v1/orders/cancel-intent materializes paid order instead of deleting intent when Razorpay shows captured payment', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'usr-001', email: 'student@cev.ac.in' } as any,
      profile: { id: 'usr-001', app_role: 'customer', account_type: 'student' } as any,
    });

    const intentData = {
      customer_id: 'usr-001',
      order_number: 'CAF-261217-PAID',
      items: [
        {
          menu_item_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          item_name: 'Masala Dosa',
          unit_price: 5000,
          quantity: 1,
          line_total: 5000,
        },
      ],
      subtotal: 5000,
      total: 5000,
      idempotency_key: 'idemp-paid-dismiss',
      session_id: 'sess-1',
      razorpay_order_id: 'order_rzp_paid_dismiss',
      created_at: new Date().toISOString(),
    };

    vi.spyOn(razorpayLib, 'fetchRazorpayOrderPayments').mockResolvedValueOnce({
      entity: 'collection',
      count: 1,
      items: [
        {
          id: 'pay_captured_dismiss',
          entity: 'payment',
          amount: 5000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_rzp_paid_dismiss',
          method: 'upi',
          created_at: Math.floor(Date.now() / 1000),
        },
      ],
    });

    const deleteIntentMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });
    const insertOrderMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: {
            id: 'ord-mat-1',
            customer_id: 'usr-001',
            order_number: 'CAF-261217-PAID',
            payment_status: 'paid',
            payment_method: 'razorpay',
            total: 5000,
            razorpay_order_id: 'order_rzp_paid_dismiss',
            razorpay_payment_id: 'pay_captured_dismiss',
          },
          error: null,
        }),
      }),
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { value: intentData }, error: null }),
              }),
            }),
            delete: deleteIntentMock,
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            insert: insertOrderMock,
          };
        }
        if (table === 'order_items') {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: intentData.items, error: null }),
            }),
          };
        }
        if (table === 'menu_items') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        if (table === 'cart_item_locks') {
          return {
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'payments') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/orders/cancel-intent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({ razorpay_order_id: 'order_rzp_paid_dismiss' }),
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.cancelled).toBe(false);
    expect(json.data.paid).toBe(true);
    expect(json.data.order.id).toBe('ord-mat-1');
    expect(insertOrderMock).toHaveBeenCalledOnce();
  });

  it('GET /api/v1/orders/intent-status/:razorpayOrderId reconciles directly with Razorpay and materializes unpaid-in-DB order', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'usr-001', email: 'student@cev.ac.in' } as any,
      profile: { id: 'usr-001', app_role: 'customer', account_type: 'student' } as any,
    });

    const intentData = {
      customer_id: 'usr-001',
      order_number: 'CAF-261217-REC',
      items: [
        {
          menu_item_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          item_name: 'Tea',
          unit_price: 1500,
          quantity: 2,
          line_total: 3000,
        },
      ],
      subtotal: 3000,
      total: 3000,
      idempotency_key: 'idemp-rec',
      session_id: null,
      razorpay_order_id: 'order_rzp_rec_1',
      created_at: new Date().toISOString(),
    };

    vi.spyOn(razorpayLib, 'fetchRazorpayOrderPayments').mockResolvedValueOnce({
      entity: 'collection',
      count: 1,
      items: [
        {
          id: 'pay_rec_1',
          entity: 'payment',
          amount: 3000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_rzp_rec_1',
          method: 'upi',
          created_at: Math.floor(Date.now() / 1000),
        },
      ],
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { value: intentData }, error: null }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'ord-rec-1',
                    customer_id: 'usr-001',
                    order_number: 'CAF-261217-REC',
                    payment_status: 'paid',
                    total: 3000,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'order_items') {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockResolvedValue({ data: intentData.items, error: null }),
            }),
          };
        }
        if (table === 'menu_items') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        if (table === 'cart_item_locks') {
          return {
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'payments') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/orders/intent-status/order_rzp_rec_1',
      { headers: { Authorization: 'Bearer valid-token' } },
      baseEnv
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.paid).toBe(true);
    expect(json.data.order.id).toBe('ord-rec-1');
  });

  it('POST /api/v1/orders/reconcile-pending recovers user intents from store_settings when gateway is captured', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'usr-001', email: 'student@cev.ac.in' } as any,
      profile: { id: 'usr-001', app_role: 'customer', account_type: 'student' } as any,
    });

    const intentData = {
      customer_id: 'usr-001',
      order_number: 'CAF-261217-BATCH',
      items: [],
      subtotal: 4000,
      total: 4000,
      idempotency_key: 'idemp-batch',
      session_id: null,
      razorpay_order_id: 'order_rzp_batch_1',
      created_at: new Date().toISOString(),
    };

    vi.spyOn(razorpayLib, 'fetchRazorpayOrderPayments').mockResolvedValueOnce({
      entity: 'collection',
      count: 1,
      items: [
        {
          id: 'pay_batch_1',
          entity: 'payment',
          amount: 4000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_rzp_batch_1',
          method: 'upi',
          created_at: Math.floor(Date.now() / 1000),
        },
      ],
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              like: vi.fn().mockResolvedValue({
                data: [{ key: 'rzp_intent:order_rzp_batch_1', value: intentData }],
                error: null,
              }),
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { value: intentData }, error: null }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: 'ord-batch-1',
                    customer_id: 'usr-001',
                    order_number: 'CAF-261217-BATCH',
                    payment_status: 'paid',
                    total: 4000,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'cart_item_locks') {
          return {
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'payments') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/orders/reconcile-pending',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.recovered_count).toBe(1);
    expect(json.data.orders[0].id).toBe('ord-batch-1');
  });

  it('POST /api/v1/orders fails with INTENT_PERSIST_FAILED if store_settings returns error', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'usr-001', email: 'student@cev.ac.in' } as any,
      profile: { id: 'usr-001', app_role: 'customer', account_type: 'student' } as any,
    });

    vi.spyOn(razorpayLib, 'createRazorpayOrder').mockResolvedValueOnce({
      id: 'order_rzp_fail_persist',
      entity: 'order',
      amount: 5000,
      amount_paid: 0,
      amount_due: 5000,
      currency: 'INR',
      receipt: 'CAF-261217-TEST',
      status: 'created',
      attempts: 0,
      notes: {},
      created_at: Math.floor(Date.now() / 1000),
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { value: { is_open: true } }, error: null }),
              }),
            }),
            upsert: vi.fn().mockResolvedValue({ error: { message: 'db write failure' } }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === 'menu_items') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
                    name: 'Dosa',
                    price: 5000,
                    is_available: true,
                    is_archived: false,
                    track_inventory: false,
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'cart_item_locks') {
          return {
            select: vi.fn().mockReturnValue({
              gt: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/orders',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({
          items: [{ menu_item_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', quantity: 1 }],
          payment_method: 'razorpay',
        }),
      },
      baseEnv
    );

    expect(res.status).toBe(500);
    const json = (await res.json()) as any;
    expect(json.error.code).toBe('INTENT_PERSIST_FAILED');
  });

  it('GET /api/v1/admin/orders/:id/receipt deduplicates double-inserted order_items whose sum exceeds subtotal', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'prt-1', email: 'printer@cev.ac.in' } as any,
      profile: { id: 'prt-1', app_role: 'printer', account_type: 'staff_t' } as any,
    });

    const mockOrder = {
      id: 'ord-dup-items-1',
      customer_id: 'cust-1',
      order_number: 'CAF-261218-DUP1',
      order_stage: 'COLLECTED',
      order_status: 'COLLECTED',
      payment_status: 'paid',
      payment_method: 'razorpay',
      subtotal: 8000,
      total: 8000,
      qr_verification_token: 'CAF-261218-DUP1',
      order_items: [
        { id: 'oi-1', menu_item_id: 'm1', item_name: 'Biriyani', unit_price: 6000, quantity: 1, line_total: 6000 },
        { id: 'oi-2', menu_item_id: 'm2', item_name: 'Juice', unit_price: 2000, quantity: 1, line_total: 2000 },
        { id: 'oi-3', menu_item_id: 'm1', item_name: 'Biriyani', unit_price: 6000, quantity: 1, line_total: 6000 },
        { id: 'oi-4', menu_item_id: 'm2', item_name: 'Juice', unit_price: 2000, quantity: 1, line_total: 2000 },
      ],
    };

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockOrder, error: null }),
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { display_name: 'Student A', account_type: 'student' },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/admin/orders/ord-dup-items-1/receipt',
      { headers: { Authorization: 'Bearer printer-token' } },
      baseEnv
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.total).toBe(8000);
    expect(json.data.items).toHaveLength(2);
    expect(json.data.items.map((i: any) => i.item_name)).toEqual(['Biriyani', 'Juice']);
  });

  it('Prevents duplicate order_items inserts when webhook runs while order already has items', async () => {
    vi.spyOn(razorpayLib, 'verifyRazorpayWebhookSignature').mockResolvedValueOnce(true);

    const intentData = {
      customer_id: 'usr-001',
      order_number: 'CAF-261218-WH',
      items: [
        {
          menu_item_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          item_name: 'Masala Dosa',
          unit_price: 5000,
          quantity: 1,
          line_total: 5000,
        },
      ],
      subtotal: 5000,
      total: 5000,
      idempotency_key: 'idemp-wh',
      session_id: null,
      razorpay_order_id: 'order_rzp_wh_dup',
      created_at: new Date().toISOString(),
    };

    const insertOrderItemsMock = vi.fn();
    const deleteIntentMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'payment_webhook_events') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            insert: vi.fn().mockResolvedValue({ error: null }),
            update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          };
        }
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'ord-existing-wh',
                    order_number: 'CAF-261218-WH',
                    payment_status: 'paid',
                    qr_verification_token: 'CAF-261218-WH',
                    order_items: [{ id: 'oi-existing' }],
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { value: intentData }, error: null }),
              }),
            }),
            delete: deleteIntentMock,
          };
        }
        if (table === 'order_items') {
          return {
            insert: insertOrderItemsMock,
          };
        }
        if (table === 'payments') {
          return {
            update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const payload = JSON.stringify({
      event_id: 'evt_dup_guard_1',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_dup',
            order_id: 'order_rzp_wh_dup',
            amount: 5000,
            status: 'captured',
          },
        },
      },
    });

    const res = await app.request(
      '/api/v1/webhooks/razorpay',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': 'valid_wh_sig',
        },
        body: payload,
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    expect(insertOrderItemsMock).not.toHaveBeenCalled();
    expect(deleteIntentMock).toHaveBeenCalled();
  });
});
