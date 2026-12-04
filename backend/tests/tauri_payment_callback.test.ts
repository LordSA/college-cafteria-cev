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
});
