import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import * as razorpayLib from '../src/lib/razorpay';
import type { AuthenticatedUser, UserProfile } from '../src/types/env';

const createMockUser = (id: string, email: string): AuthenticatedUser => ({
  id,
  email,
  email_confirmed_at: '2026-10-20T00:00:00Z',
});

const createMockProfile = (
  id: string,
  role: UserProfile['app_role'],
  accountType: UserProfile['account_type'] = 'student'
): UserProfile => ({
  id,
  display_name: `User ${id}`,
  avatar_key: null,
  account_type: accountType,
  requested_account_type: accountType,
  approved_account_type: accountType,
  staff_approval_status: 'not_requested',
  reviewed_by: null,
  reviewed_at: null,
  app_role: role,
  created_at: '2026-10-20T00:00:00Z',
  updated_at: '2026-10-20T00:00:00Z',
});

describe('Cart Timer Pause, Monthly Spending, Reports Pagination & Notifications', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Pauses and resumes cart locks for an authenticated user via RPC', async () => {
    const custUser = createMockUser('cust-1', 'student@campus.edu');
    const custProfile = createMockProfile('cust-1', 'customer', 'student');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValue({
      success: true,
      user: custUser,
      profile: custProfile,
    });

    const rpcSpy = vi.fn().mockImplementation(async (fnName: string) => {
      if (fnName === 'pause_cart_locks') {
        return { data: { paused: true, updated_count: 2 }, error: null };
      }
      if (fnName === 'resume_cart_locks') {
        return { data: { resumed: true, updated_count: 2 }, error: null };
      }
      return { data: null, error: null };
    });

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue({
      rpc: rpcSpy,
    } as any);

    const pauseRes = await app.request('/api/v1/cart/pause', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer cust-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ session_id: 'sess-1' }),
    });
    expect(pauseRes.status).toBe(200);
    const pauseJson = (await pauseRes.json()) as any;
    expect(pauseJson.success).toBe(true);
    expect(pauseJson.data.paused).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith('pause_cart_locks', {
      p_user_id: 'cust-1',
      p_session_id: 'sess-1',
    });

    const resumeRes = await app.request('/api/v1/cart/resume', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer cust-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ session_id: 'sess-1', remaining_seconds: 185 }),
    });
    expect(resumeRes.status).toBe(200);
    const resumeJson = (await resumeRes.json()) as any;
    expect(resumeJson.success).toBe(true);
    expect(resumeJson.data.resumed).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith('resume_cart_locks', {
      p_user_id: 'cust-1',
      p_session_id: 'sess-1',
      p_remaining_seconds: 185,
    });
  });

  it('Computes customer monthly spending buckets separating online and pay_later', async () => {
    const facultyUser = createMockUser('fac-1', 'prof@campus.edu');
    const facultyProfile = createMockProfile('fac-1', 'customer', 'staff_t');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: facultyUser,
      profile: facultyProfile,
    });

    const nowIso = new Date().toISOString();
    const mockOrders = [
      { id: 'o1', total: 15000, payment_status: 'paid', payment_method: 'razorpay', created_at: nowIso },
      { id: 'o2', total: 8000, payment_status: 'unpaid', payment_method: 'pay_later', created_at: nowIso },
      { id: 'o3', total: 5000, payment_status: 'failed', payment_method: 'razorpay', created_at: nowIso },
    ];

    const rangeMock = vi.fn().mockResolvedValue({ data: mockOrders, error: null });
    const mockAdminClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            gte: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                range: rangeMock,
              }),
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const res = await app.request('/api/v1/orders/me/monthly-spending?months=6', {
      headers: { Authorization: 'Bearer fac-token' },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.months).toHaveLength(6);
    expect(json.data.total_range_paise).toBe(23000);
    const currentBucket = json.data.months[json.data.months.length - 1];
    expect(currentBucket.totalPaise).toBe(23000);
    expect(currentBucket.onlinePaise).toBe(15000);
    expect(currentBucket.payLaterPaise).toBe(8000);
    expect(currentBucket.orderCount).toBe(2);
  });

  it('Returns admin orders above 50 limit and includes total_items_count in pagination', async () => {
    const adminUser = createMockUser('adm-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('adm-1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const sampleOrders = Array.from({ length: 65 }, (_, idx) => ({
      id: `ord-${idx + 1}`,
      order_number: `ORD-${1000 + idx}`,
      customer_id: 'cust-1',
      subtotal: 4000,
      total: 4000,
      payment_method: 'razorpay',
      payment_status: 'paid',
      order_status: 'ORDER_PLACED',
      order_stage: 'ORDER_PLACED',
      created_at: new Date().toISOString(),
      order_items: [{ id: `oi-${idx}`, item_name: 'Idli', quantity: 2, item_price: 2000 }],
    }));

    const rangeMock = vi.fn().mockResolvedValue({ data: sampleOrders, error: null });
    const mockAdminClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                range: rangeMock,
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({
              data: [{ id: 'cust-1', display_name: 'Student One', account_type: 'student' }],
              error: null,
            }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const res = await app.request('/api/v1/admin/orders?limit=500', {
      headers: { Authorization: 'Bearer adm-token' },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data).toHaveLength(65);
    expect(json.pagination.limit).toBe(500);
    expect(json.pagination.count).toBe(65);
    expect(json.pagination.total_items_count).toBe(130);
    expect(rangeMock).toHaveBeenCalledWith(0, 499);
  });

  it('Cross-references Razorpay payments with DB orders & subtracts refunds', async () => {
    const adminUser = createMockUser('adm-2', 'admin@campus.edu');
    const adminProfile = createMockProfile('adm-2', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    vi.spyOn(razorpayLib, 'fetchAllRazorpayPayments').mockResolvedValueOnce({
      entity: 'collection',
      count: 2,
      items: [
        {
          id: 'pay_1',
          entity: 'payment',
          amount: 12000,
          amount_refunded: 2000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_rzp_1',
          method: 'upi',
          vpa: 'test@upi',
          created_at: Math.floor(Date.now() / 1000),
          notes: {},
        },
        {
          id: 'pay_2',
          entity: 'payment',
          amount: 5000,
          amount_refunded: 0,
          currency: 'INR',
          status: 'failed',
          order_id: 'order_rzp_2',
          method: 'upi',
          error_description: 'Payment cancelled by user',
          created_at: Math.floor(Date.now() / 1000),
          notes: {},
        },
      ] as any,
    });

    const mockAdminClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'db-ord-1',
                    order_number: 'CEV-101',
                    razorpay_order_id: 'order_rzp_1',
                    payment_method: 'pay_later',
                    pay_later_settled_at: new Date().toISOString(),
                    profiles: { display_name: 'Prof Anita' },
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({
              data: [
                {
                  razorpay_order_id: 'order_rzp_1',
                  payment_method: 'pay_later_settlement',
                  orders: { order_number: 'CEV-101' },
                },
              ],
              error: null,
            }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const res = await app.request(
      '/api/v1/admin/reports/razorpay-payments?range=today',
      { headers: { Authorization: 'Bearer adm-token' } },
      { RAZORPAY_KEY_ID: 'rzp_test_id', RAZORPAY_KEY_SECRET: 'rzp_test_secret' } as any
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.total_captured_paise).toBe(10000);
    expect(json.data.items[0].order_number).toBe('CEV-101');
    expect(json.data.items[0].payment_purpose).toBe('pay_later_settlement');
    expect(json.data.items[0].customer_name).toBe('Prof Anita');
    expect(json.data.items[1].error_description).toBe('Payment cancelled by user');
  });

  it('Filters developer system payments and webhooks using search query', async () => {
    const devUser = createMockUser('dev-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-1', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    vi.spyOn(razorpayLib, 'fetchAllRazorpayPayments').mockResolvedValueOnce({
      entity: 'collection',
      count: 2,
      items: [
        { id: 'pay_alpha', order_id: 'ord_alpha', amount: 9000, amount_refunded: 0, status: 'captured', method: 'upi', created_at: 1700000000 },
        { id: 'pay_beta', order_id: 'ord_beta', amount: 4500, amount_refunded: 0, status: 'captured', method: 'card', created_at: 1700000010 },
      ] as any,
    });

    const mockAdminClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'p-1',
                      razorpay_payment_id: 'pay_alpha',
                      amount: 9000,
                      payment_method: 'razorpay',
                      status: 'captured',
                      created_at: new Date().toISOString(),
                      orders: {
                        order_number: 'ORD-ALPHA',
                        order_stage: 'ORDER_PLACED',
                        profiles: { display_name: 'Alice', email: 'alice@campus.edu' },
                      },
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'wh-1',
                    event_type: 'payment.captured',
                    razorpay_payment_id: 'pay_alpha',
                    status: 'processed',
                    created_at: new Date().toISOString(),
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const res = await app.request(
      '/api/v1/admin/system/payments?search=alpha',
      { headers: { Authorization: 'Bearer dev-token' } },
      { RAZORPAY_KEY_ID: 'rzp_id', RAZORPAY_KEY_SECRET: 'rzp_sec' } as any
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as any;
    expect(json.success).toBe(true);
    expect(json.data.razorpay_gateway_payments).toHaveLength(1);
    expect(json.data.razorpay_gateway_payments[0].id).toBe('pay_alpha');
    expect(json.data.database_payments).toHaveLength(1);
    expect(json.data.webhook_events).toHaveLength(1);
    expect(json.data.razorpay_captured_total_paise).toBe(9000);
  });

  it('Allows developer to configure notification types & announcements and filters customer feed', async () => {
    const devUser = createMockUser('dev-notif', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-notif', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const storeRows: Record<string, any> = {
      app_notification_config: {
        enabled: true,
        android_push_enabled: true,
        poll_interval_seconds: 20,
        types: {
          order_updates: false,
          canteen_status: true,
          app_updates: false,
          pay_later_dues: false,
          announcements: true,
        },
      },
      app_notification_announcements: [
        {
          id: 'ann-1',
          title: 'Evening Snacks Live',
          message: 'Hot pazhampori ready at the counter!',
          severity: 'offer',
          active: true,
          created_at: new Date().toISOString(),
        },
      ],
      canteen_status: { is_open: true, message: 'Serving fresh lunch now' },
    };

    const mockAdminClient = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'store_settings') {
          return {
            upsert: upsertSpy,
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((_col: string, key: string) => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: storeRows[key] ? { value: storeRows[key], updated_at: new Date().toISOString() } : null,
                  error: null,
                }),
              })),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const patchRes = await app.request('/api/v1/admin/system/notification-config', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer dev-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(storeRows.app_notification_config),
    });
    expect(patchRes.status).toBe(200);
    expect(upsertSpy).toHaveBeenCalled();

    const anonFeedRes = await app.request('/api/v1/notifications/feed');
    expect(anonFeedRes.status).toBe(401);

    const custUser = createMockUser('cust-notif', 'student@campus.edu');
    const custProfile = createMockProfile('cust-notif', 'customer', 'student');
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: custUser,
      profile: custProfile,
    });

    const feedRes = await app.request('/api/v1/notifications/feed', {
      headers: { Authorization: 'Bearer cust-token' },
    });
    expect(feedRes.status).toBe(200);
    const feedJson = (await feedRes.json()) as any;
    expect(feedJson.success).toBe(true);
    expect(feedJson.data.config.types.order_updates).toBe(false);
    const categories = feedJson.data.items.map((i: any) => i.category);
    expect(categories).toContain('announcements');
    expect(categories).toContain('canteen_status');
    expect(categories).not.toContain('app_updates');
  });

  it('Returns readable VALIDATION_ERROR on short support ticket message and attaches user_id when authenticated', async () => {
    const custUser = createMockUser('cust-sup', 'student@campus.edu');
    const custProfile = createMockProfile('cust-sup', 'customer', 'student');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: custUser,
      profile: custProfile,
    });

    const insertSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: {
            id: 't-1',
            ticket_number: 'TKT-123456',
            user_id: 'cust-sup',
            name: 'Rahul',
            email: 'student@campus.edu',
            type: 'bug',
            subject: 'Payment glitch',
            message: 'Detailed description of the support bug report.',
            status: 'open',
            priority: 'high',
          },
          error: null,
        }),
      }),
    });

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue({
      from: vi.fn().mockReturnValue({ insert: insertSpy }),
    } as any);

    const shortRes = await app.request('/api/v1/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rahul',
        email: 'student@campus.edu',
        type: 'bug',
        subject: 'Bug',
        message: 'too short',
      }),
    });
    expect(shortRes.status).toBe(400);
    const shortJson = (await shortRes.json()) as any;
    expect(shortJson.error.code).toBe('VALIDATION_ERROR');
    expect(shortJson.error.message).toContain('at least 10 characters');

    const okRes = await app.request('/api/v1/support', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer cust-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Rahul',
        email: 'student@campus.edu',
        type: 'bug',
        subject: 'Payment glitch',
        message: 'Detailed description of the support bug report.',
      }),
    });
    expect(okRes.status).toBe(201);
    expect(insertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'cust-sup',
        subject: 'Payment glitch',
      })
    );
  });

  it('Paginates /api/v1/admin/reports/payments by 20 with full-dataset summary, IST bounds, and gateway enrichment', async () => {
    const adminUser = createMockUser('adm-pay', 'admin@campus.edu');
    const adminProfile = createMockProfile('adm-pay', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValue({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const sampleRows = [
      ...Array.from({ length: 21 }, (_, idx) => ({
        id: `ord-rzp-${idx + 1}`,
        order_number: `CAF-261216-${String(idx + 1).padStart(4, '0')}`,
        customer_id: 'cust-1',
        subtotal: 5000,
        total: 5000,
        payment_method: 'razorpay',
        payment_status: 'paid',
        order_stage: 'ORDER_PLACED',
        order_status: 'ORDER_PLACED',
        razorpay_order_id: `rzp_ord_${idx + 1}`,
        razorpay_payment_id: `pay_${idx + 1}`,
        created_at: '2026-12-16T06:00:00.000Z',
        paid_at: '2026-12-16T06:01:00.000Z',
        order_items: [{ id: `oi-${idx}`, item_name: 'Biriyani', quantity: 1, unit_price: 5000, line_total: 5000 }],
      })),
      {
        id: 'ord-pl-settled',
        order_number: 'CAF-261216-0100',
        customer_id: 'fac-1',
        subtotal: 3000,
        total: 3000,
        payment_method: 'pay_later',
        payment_status: 'paid',
        order_stage: 'COLLECTED',
        pay_later_settled_at: '2026-12-16T10:00:00.000Z',
        pay_later_settled_via: 'razorpay:pay_settle',
        created_at: '2026-12-16T05:00:00.000Z',
        order_items: [{ id: 'oi-pl-1', item_name: 'Meals', quantity: 1, unit_price: 3000, line_total: 3000 }],
      },
      {
        id: 'ord-pl-unpaid',
        order_number: 'CAF-261216-0101',
        customer_id: 'fac-1',
        subtotal: 2000,
        total: 2000,
        payment_method: 'pay_later',
        payment_status: 'unpaid',
        order_stage: 'ORDER_PLACED',
        created_at: '2026-12-16T04:00:00.000Z',
        order_items: [{ id: 'oi-pl-2', item_name: 'Chai', quantity: 2, unit_price: 1000, line_total: 2000 }],
      },
      {
        id: 'ord-stale-unpaid-online',
        order_number: 'CAF-261216-0999',
        customer_id: 'cust-1',
        subtotal: 9000,
        total: 9000,
        payment_method: 'razorpay',
        payment_status: 'unpaid',
        order_stage: 'ORDER_PLACED',
        created_at: '2026-12-16T03:00:00.000Z',
        order_items: [],
      },
    ];

    const gteMock = vi.fn().mockReturnValue({
      lte: vi.fn().mockResolvedValue({ data: sampleRows, error: null }),
    });

    const mockAdminClient = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                gte: gteMock,
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  { id: 'cust-1', display_name: 'Student A', email: 's@cev.ac.in', phone: '9999999999', account_type: 'student' },
                  { id: 'fac-1', display_name: 'Prof B', email: 'p@cev.ac.in', account_type: 'staff_t' },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    order_id: 'ord-rzp-1',
                    razorpay_order_id: 'rzp_ord_1',
                    razorpay_payment_id: 'pay_1',
                    currency: 'INR',
                    status: 'captured',
                    captured_at: '2026-12-16T06:01:00.000Z',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const page1Res = await app.request(
      '/api/v1/admin/reports/payments?range=custom&from=2026-12-16&to=2026-12-16&limit=20&offset=0',
      { headers: { Authorization: 'Bearer adm-token' } }
    );
    expect(page1Res.status).toBe(200);
    const p1Json = (await page1Res.json()) as any;
    expect(p1Json.success).toBe(true);
    expect(p1Json.data.items).toHaveLength(20);
    expect(p1Json.data.pagination.total_count).toBe(23);
    expect(p1Json.data.pagination.has_more).toBe(true);
    expect(p1Json.data.summary.total_collected_paise).toBe(108000);
    expect(p1Json.data.summary.razorpay_paid_paise).toBe(105000);
    expect(p1Json.data.summary.pay_later_settled_paise).toBe(3000);
    expect(p1Json.data.summary.pay_later_unpaid_paise).toBe(2000);
    expect(p1Json.data.items[0].items_summary).toBe('1x Biriyani');
    expect(p1Json.data.items[0].gateway_status).toBe('captured');

    expect(gteMock).toHaveBeenCalledWith('created_at', '2026-12-15T18:30:00.000Z');

    const page2Res = await app.request(
      '/api/v1/admin/reports/payments?range=custom&from=2026-12-16&to=2026-12-16&limit=20&offset=20',
      { headers: { Authorization: 'Bearer adm-token' } }
    );
    expect(page2Res.status).toBe(200);
    const p2Json = (await page2Res.json()) as any;
    expect(p2Json.data.items).toHaveLength(3);
    expect(p2Json.data.pagination.has_more).toBe(false);
  });
});
