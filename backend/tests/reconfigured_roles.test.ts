import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import type { AuthenticatedUser, UserProfile } from '../src/types/env';

const createMockUser = (id: string, email: string): AuthenticatedUser => ({
  id,
  email,
  email_confirmed_at: '2026-10-20T00:00:00Z',
});

const createMockProfile = (
  id: string,
  role: UserProfile['app_role'],
  accountType: UserProfile['account_type'] = 'student',
  approvalStatus: UserProfile['staff_approval_status'] = 'not_requested'
): UserProfile => ({
  id,
  display_name: `Test ${role}`,
  avatar_key: null,
  account_type: accountType,
  requested_account_type: accountType,
  approved_account_type: accountType,
  staff_approval_status: approvalStatus,
  reviewed_by: null,
  reviewed_at: null,
  app_role: role,
  created_at: '2026-10-20T00:00:00Z',
  updated_at: '2026-10-20T00:00:00Z',
});

describe('Reconfigured Roles & Authorization Architecture', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Allows developer to access user management, but forbids admin', async () => {
    const devUser = createMockUser('dev-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-1', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    const mockAdminClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [{ id: 'user-1', display_name: 'User One', app_role: 'customer', account_type: 'student' }],
            error: null,
          }),
        }),
      }),
      auth: { admin: { listUsers: vi.fn().mockResolvedValue({ data: { users: [] } }) } },
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const devRes = await app.request('/api/v1/admin/users', {
      headers: { Authorization: 'Bearer dev-token' },
    });
    expect(devRes.status).toBe(200);

    const adminUser = createMockUser('adm-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('adm-1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const adminRes = await app.request('/api/v1/admin/users', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(adminRes.status).toBe(403);
  });

  it('Allows staff (store worker) to view orders and collect QR, but forbids recharge from orders', async () => {
    const staffUser = createMockUser('staff-worker-1', 'staff@campus.edu');
    const staffProfile = createMockProfile('staff-worker-1', 'staff');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });

    const mockAdminClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            range: vi.fn().mockResolvedValue({
              data: [],
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const staffOrdersRes = await app.request('/api/v1/admin/orders', {
      headers: { Authorization: 'Bearer staff-token' },
    });
    expect(staffOrdersRes.status).toBe(200);

    const rechargeUser = createMockUser('recharge-1', 'recharge@campus.edu');
    const rechargeProfile = createMockProfile('recharge-1', 'recharge');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: rechargeUser,
      profile: rechargeProfile,
    });

    const rechargeOrdersRes = await app.request('/api/v1/admin/orders', {
      headers: { Authorization: 'Bearer recharge-token' },
    });
    expect(rechargeOrdersRes.status).toBe(403);
  });

  it('Allows staff and printer to scan and collect QR orders', async () => {
    const printerUser = createMockUser('kiosk-printer-1', 'printer@campus.edu');
    const printerProfile = createMockProfile('kiosk-printer-1', 'printer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: printerUser,
      profile: printerProfile,
    });

    const mockAdminClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'ord-123',
                order_number: 'CEV-001',
                order_status: 'ORDER_PLACED',
                order_stage: 'ORDER_PLACED',
                payment_status: 'paid',
                customer_id: 'cust-1',
                order_items: [],
              },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  id: 'ord-123',
                  order_number: 'CEV-001',
                  order_status: 'COLLECTED',
                  order_stage: 'COLLECTED',
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockAdminClient as any);

    const printerRes = await app.request('/api/v1/admin/orders/collect-qr', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer printer-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ qr_token: 'valid-token-12345' }),
    });
    expect(printerRes.status).toBe(200);
  });

  it('Allows recharge to access wallet/inventory controls, but forbids adding new menu items', async () => {
    const rechargeUser = createMockUser('recharge-1', 'recharge@campus.edu');
    const rechargeProfile = createMockProfile('recharge-1', 'recharge');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: rechargeUser,
      profile: rechargeProfile,
    });

    const postNewDishRes = await app.request('/api/v1/admin/menu', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer recharge-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Veg Puff',
        price: 25,
        category_id: 'a0000000-0000-0000-0000-000000000001',
      }),
    });
    expect(postNewDishRes.status).toBe(403);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: rechargeUser,
      profile: rechargeProfile,
    });

    const mockDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'item-1', stock_quantity: 10, track_inventory: true, low_stock_threshold: 5, is_available: true },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: 'item-1', name: 'Veg Puff', price: 25, stock_quantity: 15, low_stock_threshold: 5, track_inventory: true, is_available: true },
                error: null,
              }),
            }),
          }),
        }),
        insert: vi.fn().mockResolvedValue({ error: null }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const patchStockRes = await app.request('/api/v1/admin/inventory/item-1', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer recharge-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock_quantity: 15 }),
    });
    expect(patchStockRes.status).toBe(200);
  });

  it('Allows approved staff_t (teacher) to use pay_later, but rejects students and guests', async () => {
    const studentUser = createMockUser('student-1', 'student@campus.edu');
    const studentProfile = createMockProfile('student-1', 'customer', 'student', 'not_requested');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: studentUser,
      profile: studentProfile,
    });

    const mockStudentDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { account_type: 'student', approved_account_type: 'student' },
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockStudentDb as any);

    const studentOrderRes = await app.request('/api/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer student-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [{ menu_item_id: 'a0000000-0000-0000-0000-000000000001', quantity: 1 }],
        payment_method: 'pay_later',
      }),
    });
    expect(studentOrderRes.status).toBe(403);
    const studentBody = await studentOrderRes.json();
    expect(studentBody.error.code).toBe('FORBIDDEN_PAY_LATER');

    const guestUser = createMockUser('guest-1', 'guest@outside.com');
    const guestProfile = createMockProfile('guest-1', 'customer', 'guest', 'not_requested');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: guestUser,
      profile: guestProfile,
    });

    const mockGuestDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { account_type: 'guest', approved_account_type: 'guest' },
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockGuestDb as any);

    const guestOrderRes = await app.request('/api/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer guest-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [{ menu_item_id: 'a0000000-0000-0000-0000-000000000001', quantity: 1 }],
        payment_method: 'pay_later',
      }),
    });
    expect(guestOrderRes.status).toBe(403);
    const guestBody = await guestOrderRes.json();
    expect(guestBody.error.code).toBe('FORBIDDEN_PAY_LATER');
  });

  it('Rejects order collection when QR is expired after 10:00 PM IST', async () => {
    const staffUser = createMockUser('staff-worker-1', 'staff@campus.edu');
    const staffProfile = createMockProfile('staff-worker-1', 'staff', 'student');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });

    const mockOrder = {
      id: 'ord-expired-1',
      order_number: 'CAF-261120-E100',
      order_stage: 'ORDER_PLACED',
      order_status: 'ORDER_PLACED',
      payment_status: 'paid',
      qr_verification_token: 'CAF-QR-EXPIRED-9999',
      qr_consumed_at: null,
      collected_at: null,
      created_at: '2026-11-20T08:00:00.000Z',
      order_items: [],
    };

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: mockOrder, error: null }),
              })),
            })),
          };
        }
        return {};
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request('/api/v1/admin/orders/collect-qr', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        qr_token: 'CAF-QR-EXPIRED-9999',
      }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('QR_EXPIRED');
  });

  it('Allows printer to collect unpaid pay_later teacher order, but rejects unpaid razorpay order', async () => {
    const printerUser = createMockUser('kiosk-printer-1', 'printer@campus.edu');
    const printerProfile = createMockProfile('kiosk-printer-1', 'printer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: printerUser,
      profile: printerProfile,
    });

    const mockPayLaterOrder = {
      id: 'ord-paylater-1',
      order_number: 'CAF-261129-PL01',
      order_status: 'ORDER_PLACED',
      order_stage: 'ORDER_PLACED',
      payment_status: 'unpaid',
      payment_method: 'pay_later',
      customer_id: 'teacher-1',
      order_items: [],
    };

    const mockPayLaterDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: mockPayLaterOrder,
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  ...mockPayLaterOrder,
                  order_status: 'COLLECTED',
                  order_stage: 'COLLECTED',
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockPayLaterDb as any);

    const payLaterRes = await app.request('/api/v1/admin/orders/collect-qr', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer printer-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ qr_token: 'CAF-261129-PL01' }),
    });
    expect(payLaterRes.status).toBe(200);
    const payLaterBody = await payLaterRes.json();
    expect(payLaterBody.success).toBe(true);
    expect(payLaterBody.data.order_stage).toBe('COLLECTED');
    expect(payLaterBody.data.payment_status).toBe('unpaid');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: printerUser,
      profile: printerProfile,
    });

    const mockUnpaidRazorpayOrder = {
      id: 'ord-rzp-unpaid-1',
      order_number: 'CAF-261129-RZ01',
      order_status: 'pending',
      order_stage: 'ORDER_PLACED',
      payment_status: 'unpaid',
      payment_method: 'razorpay',
      customer_id: 'student-1',
      order_items: [],
    };

    const mockRazorpayDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: mockUnpaidRazorpayOrder,
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockRazorpayDb as any);

    const unpaidRzpRes = await app.request('/api/v1/admin/orders/collect-qr', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer printer-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ qr_token: 'CAF-261129-RZ01' }),
    });
    expect(unpaidRzpRes.status).toBe(400);
    const unpaidRzpBody = await unpaidRzpRes.json();
    expect(unpaidRzpBody.error.code).toBe('ORDER_UNPAID');
  });

  it('Auto-enables availability when stock transitions 0 -> >0 and marks Sold Out when stock reaches 0', async () => {
    const staffUser = createMockUser('staff-inv-1', 'staff@campus.edu');
    const staffProfile = createMockProfile('staff-inv-1', 'staff');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });

    const updatePayloads: any[] = [];
    const mockDbZeroToPositive = {
      from: vi.fn((table: string) => {
        if (table === 'menu_items') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'item-1',
                    stock_quantity: 0,
                    track_inventory: true,
                    low_stock_threshold: 5,
                    is_available: false,
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn((payload: any) => {
              updatePayloads.push(payload);
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: { id: 'item-1', name: 'Puff', price: 2500, ...payload },
                      error: null,
                    }),
                  }),
                }),
              };
            }),
          };
        }
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDbZeroToPositive as any);

    const resRestock = await app.request('/api/v1/admin/inventory/item-1', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock_quantity: 12 }),
    });
    expect(resRestock.status).toBe(200);
    expect(updatePayloads[0].stock_quantity).toBe(12);
    expect(updatePayloads[0].is_available).toBe(true);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });

    const zeroPayloads: any[] = [];
    const mockDbToZero = {
      from: vi.fn((table: string) => {
        if (table === 'menu_items') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'item-1',
                    stock_quantity: 12,
                    track_inventory: true,
                    low_stock_threshold: 5,
                    is_available: true,
                  },
                  error: null,
                }),
              }),
            }),
            update: vi.fn((payload: any) => {
              zeroPayloads.push(payload);
              return {
                eq: vi.fn().mockReturnValue({
                  select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                      data: { id: 'item-1', name: 'Puff', price: 2500, ...payload },
                      error: null,
                    }),
                  }),
                }),
              };
            }),
          };
        }
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDbToZero as any);

    const resSoldOut = await app.request('/api/v1/admin/inventory/item-1', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock_quantity: 0 }),
    });
    expect(resSoldOut.status).toBe(200);
    expect(zeroPayloads[0].stock_quantity).toBe(0);
    expect(zeroPayloads[0].is_available).toBe(false);
  });

  it('Exports CSV with exact 6 columns and Total Amount summary row, and serves teacher ledger', async () => {
    const adminUser = createMockUser('admin-rep-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('admin-rep-1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockExportDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              gte: vi.fn().mockReturnValue({
                lte: vi.fn().mockReturnValue({
                  order: vi.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'ord-1',
                        order_number: 'CAF-261201-0001',
                        customer_id: 'teach-1',
                        total: 5000,
                        payment_method: 'razorpay',
                        payment_status: 'paid',
                        paid_at: '2026-12-01T10:00:00.000Z',
                        created_at: '2026-12-01T09:59:00.000Z',
                        order_items: [{ item_name: 'Tea', quantity: 2 }],
                      },
                      {
                        id: 'ord-2',
                        order_number: 'CAF-261201-0002',
                        customer_id: 'teach-1',
                        total: 7500,
                        payment_method: 'pay_later',
                        payment_status: 'unpaid',
                        paid_at: null,
                        created_at: '2026-12-01T10:15:00.000Z',
                        order_items: [{ item_name: 'Biriyani', quantity: 1 }],
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [{ id: 'teach-1', display_name: 'Prof. Asha', account_type: 'staff_t' }],
                error: null,
              }),
            }),
          };
        }
        return {};
      }),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'asha@campus.edu' } } }),
        },
      },
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockExportDb as any);

    const exportRes = await app.request('/api/v1/admin/reports/export?range=daily', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(exportRes.status).toBe(200);
    const buffer = new Uint8Array(await exportRes.arrayBuffer());
    const wb = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = wb.SheetNames[0]!;
    const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[firstSheetName]!, { header: 1 });
    expect(rows[0]).toEqual(['Order No', 'Payment Date', 'Customer Name', 'Order Items', 'Total Bill Amount', 'Payment Status']);
    expect(rows[1]![0]).toBe('CAF-261201-0001');
    expect(rows[1]![5]).toBe('paid');
    expect(rows[2]![0]).toBe('CAF-261201-0002');
    expect(rows[2]![5]).toBe('paylater');
    const summaryRow = rows[rows.length - 1]!;
    expect(summaryRow[0]).toBe('Total Amount');
    expect(summaryRow[4]).toBe(125);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockLedgerDb = {
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'teach-1',
                    display_name: 'Prof. Asha',
                    email: 'asha@campus.edu',
                    phone: '9876543210',
                    account_type: 'staff_t',
                    created_at: '2026-10-01T00:00:00.000Z',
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
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'ord-2',
                      order_number: 'CAF-261201-0002',
                      total: 7500,
                      payment_method: 'pay_later',
                      payment_status: 'unpaid',
                      order_stage: 'COLLECTED',
                      order_status: 'completed',
                      created_at: '2026-12-01T10:15:00.000Z',
                      paid_at: null,
                      pay_later_settled_at: null,
                      pay_later_settled_via: null,
                      order_items: [{ id: 'oi-2', item_name: 'Biriyani', quantity: 1, item_price: 7500, line_total: 7500 }],
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'payments') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: 'asha@campus.edu' } } }),
        },
      },
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockLedgerDb as any);

    const ledgerRes = await app.request('/api/v1/admin/reports/teachers/teach-1/ledger', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(ledgerRes.status).toBe(200);
    const ledgerBody = await ledgerRes.json();
    expect(ledgerBody.success).toBe(true);
    expect(ledgerBody.data.teacher.display_name).toBe('Prof. Asha');
    expect(ledgerBody.data.summary.pay_later_unpaid_paise).toBe(7500);
    expect(ledgerBody.data.orders).toHaveLength(1);
  });

  it('Persists track_inventory and low_stock_threshold via POST and PATCH /api/v1/admin/menu', async () => {
    const adminUser = createMockUser('admin-menu-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('admin-menu-1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const insertPayloads: any[] = [];
    const updatePayloads: any[] = [];
    const mockMenuDb = {
      from: vi.fn(() => ({
        insert: vi.fn((payload: any) => {
          insertPayloads.push(payload);
          return {
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: 'menu-1', ...payload },
                error: null,
              }),
            }),
          };
        }),
        update: vi.fn((payload: any) => {
          updatePayloads.push(payload);
          return {
            eq: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'menu-1', ...payload },
                  error: null,
                }),
              }),
            }),
          };
        }),
      })),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockMenuDb as any);

    const createRes = await app.request('/api/v1/admin/menu', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        category_id: 'a0000000-0000-0000-0000-000000000001',
        name: 'Masala Dosa',
        price: 5500,
        track_inventory: true,
        low_stock_threshold: 8,
      }),
    });
    expect(createRes.status).toBe(201);
    expect(insertPayloads[0].track_inventory).toBe(true);
    expect(insertPayloads[0].low_stock_threshold).toBe(8);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const patchRes = await app.request('/api/v1/admin/menu/menu-1', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        track_inventory: false,
        low_stock_threshold: 4,
      }),
    });
    expect(patchRes.status).toBe(200);
    expect(updatePayloads[0].track_inventory).toBe(false);
    expect(updatePayloads[0].low_stock_threshold).toBe(4);
  });

  it('GET /api/v1/admin/reports/stats buckets daily (full 24h IST) and rolling monthly 4-week chart data accurately', async () => {
    const adminUser = createMockUser('admin-stats-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('admin-stats-1', 'admin');

    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffsetMs);
    const earlyMorningIstUtc = new Date(
      Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 1, 30, 0) - istOffsetMs
    );
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockDailyDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              gte: vi.fn().mockReturnValue({
                lte: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'ord-early',
                      order_number: 'CAF-EARLY-1',
                      total: 6000,
                      payment_status: 'paid',
                      payment_method: 'razorpay',
                      order_stage: 'COLLECTED',
                      order_status: 'completed',
                      created_at: earlyMorningIstUtc.toISOString(),
                      paid_at: earlyMorningIstUtc.toISOString(),
                      customer_id: 'u1',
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
            eq: vi.fn().mockResolvedValue({ count: 3, error: null }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDailyDb as any);

    const dailyRes = await app.request('/api/v1/admin/reports/stats?range=daily', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(dailyRes.status).toBe(200);
    const dailyBody = await dailyRes.json();
    expect(dailyBody.data.chart_data).toHaveLength(8);
    expect(dailyBody.data.chart_data[0].label).toBe('12am');
    expect(dailyBody.data.chart_data[0].totalRevenue).toBe(60);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockMonthlyDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              gte: vi.fn().mockReturnValue({
                lte: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'ord-prev',
                      order_number: 'CAF-PREV-2',
                      total: 15000,
                      payment_status: 'paid',
                      payment_method: 'razorpay',
                      order_stage: 'COLLECTED',
                      order_status: 'completed',
                      created_at: twoWeeksAgo.toISOString(),
                      paid_at: twoWeeksAgo.toISOString(),
                      customer_id: 'u2',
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
            eq: vi.fn().mockResolvedValue({ count: 3, error: null }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockMonthlyDb as any);

    const monthlyRes = await app.request('/api/v1/admin/reports/stats?range=monthly', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(monthlyRes.status).toBe(200);
    const monthlyBody = await monthlyRes.json();
    expect(monthlyBody.data.chart_data).toHaveLength(4);
    const totalChartSum = monthlyBody.data.chart_data.reduce((s: number, d: any) => s + d.totalRevenue, 0);
    expect(totalChartSum).toBe(150);
  });

  it('GET /api/v1/admin/reports/export?range=monthly queries trailing 30 IST days instead of month-1st cutoff', async () => {
    const adminUser = createMockUser('admin-export-m1', 'admin@campus.edu');
    const adminProfile = createMockProfile('admin-export-m1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    let capturedGteIso = '';
    const prevMonthOrderDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    const mockMonthlyExportDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              gte: vi.fn((_col: string, val: string) => {
                capturedGteIso = val;
                return {
                  lte: vi.fn().mockReturnValue({
                    order: vi.fn().mockResolvedValue({
                      data: [
                        {
                          id: 'ord-m1',
                          order_number: 'CAF-PREV-10',
                          customer_id: 'cust-m1',
                          total: 4000,
                          payment_method: 'razorpay',
                          payment_status: 'paid',
                          paid_at: prevMonthOrderDate,
                          created_at: prevMonthOrderDate,
                          order_items: [{ item_name: 'Samosa', quantity: 2 }],
                        },
                      ],
                      error: null,
                    }),
                  }),
                };
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockResolvedValue({
              data: [{ id: 'cust-m1', display_name: 'Student A', account_type: 'student' }],
              error: null,
            }),
          }),
        };
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockMonthlyExportDb as any);

    const res = await app.request('/api/v1/admin/reports/export?range=monthly', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(res.status).toBe(200);
    const diffDays = (Date.now() - new Date(capturedGteIso).getTime()) / (24 * 60 * 60 * 1000);
    expect(diffDays).toBeGreaterThanOrEqual(28);
    expect(diffDays).toBeLessThanOrEqual(31);

    const wb = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1 });
    expect(rows[1]![0]).toBe('CAF-PREV-10');
    expect(rows[rows.length - 1]![4]).toBe(40);
  });

  it('Prevents staff from changing track_inventory or editing stock on Unlimited items while allowing stock edits in Stock mode', async () => {
    const staffUser = createMockUser('staff-inv-1', 'staff-inv@campus.edu');
    const staffProfile = createMockProfile('staff-inv-1', 'staff');

    const mockUnlimitedItemDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'item-unlim', stock_quantity: 0, track_inventory: false, low_stock_threshold: 5, is_available: true },
              error: null,
            }),
          }),
        }),
      }),
    };

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValue({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockUnlimitedItemDb as any);

    const toggleModeRes = await app.request('/api/v1/admin/inventory/item-unlim', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ track_inventory: true }),
    });
    expect(toggleModeRes.status).toBe(403);

    const editUnlimitedStockRes = await app.request('/api/v1/admin/inventory/item-unlim', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock_quantity: 20 }),
    });
    expect(editUnlimitedStockRes.status).toBe(403);

    const mockStockItemDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'item-stock', stock_quantity: 5, track_inventory: true, low_stock_threshold: 5, is_available: true },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: 'item-stock', name: 'Dosa', price: 45, stock_quantity: 12, low_stock_threshold: 5, track_inventory: true, is_available: true },
                error: null,
              }),
            }),
          }),
        }),
        insert: vi.fn().mockResolvedValue({ error: null }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockStockItemDb as any);

    const editTrackedStockRes = await app.request('/api/v1/admin/inventory/item-stock', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer staff-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stock_quantity: 12 }),
    });
    expect(editTrackedStockRes.status).toBe(200);
  });

  it('GET /api/v1/admin/reports/today-sales-sheet aggregates today sold items, counts, unit rates, and total income', async () => {
    const adminUser = createMockUser('admin-sheet-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('admin-sheet-1', 'admin');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const mockSheetDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          gte: vi.fn().mockReturnValue({
            lte: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'o1',
                    total: 11000,
                    payment_status: 'paid',
                    payment_method: 'razorpay',
                    created_at: new Date().toISOString(),
                    order_items: [
                      { item_name: 'Masala Dosa', unit_price: 4500, quantity: 2, line_total: 9000 },
                      { item_name: 'Tea', unit_price: 1000, quantity: 2, line_total: 2000 },
                    ],
                  },
                  {
                    id: 'o2',
                    total: 4500,
                    payment_status: 'unpaid',
                    payment_method: 'pay_later',
                    created_at: new Date().toISOString(),
                    order_items: [{ item_name: 'Masala Dosa', unit_price: 4500, quantity: 1, line_total: 4500 }],
                  },
                  {
                    id: 'o3',
                    total: 5000,
                    payment_status: 'unpaid',
                    payment_method: 'razorpay',
                    created_at: new Date().toISOString(),
                    order_items: [{ item_name: 'Abandoned Item', unit_price: 5000, quantity: 1, line_total: 5000 }],
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockSheetDb as any);

    const res = await app.request('/api/v1/admin/reports/today-sales-sheet', {
      headers: { Authorization: 'Bearer admin-token' },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.orders_count).toBe(2);
    expect(body.data.items).toHaveLength(2);
    expect(body.data.items[0]).toEqual({
      item_name: 'Masala Dosa',
      count: 3,
      unit_price: 4500,
      total_rate: 13500,
    });
    expect(body.data.items[1]).toEqual({
      item_name: 'Tea',
      count: 2,
      unit_price: 1000,
      total_rate: 2000,
    });
    expect(body.data.total_income_paise).toBe(15500);
  });

  it('GET /api/v1/admin/reports/sales-sheet filters multi-date IST selection accurately', async () => {
    const devUser = createMockUser('dev-sheet-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-sheet-1', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    const mockMultiDateDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          gte: vi.fn().mockReturnValue({
            lte: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 'd1',
                    payment_status: 'paid',
                    payment_method: 'razorpay',
                    created_at: '2026-12-03T06:00:00.000Z',
                    order_items: [{ item_name: 'Biriyani', unit_price: 9000, quantity: 2, line_total: 18000 }],
                  },
                  {
                    id: 'd2',
                    payment_status: 'paid',
                    payment_method: 'razorpay',
                    created_at: '2026-12-04T06:00:00.000Z',
                    order_items: [{ item_name: 'Skipped Day Item', unit_price: 5000, quantity: 5, line_total: 25000 }],
                  },
                  {
                    id: 'd3',
                    payment_status: 'paid',
                    payment_method: 'razorpay',
                    created_at: '2026-12-05T06:00:00.000Z',
                    order_items: [{ item_name: 'Biriyani', unit_price: 9000, quantity: 1, line_total: 9000 }],
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockMultiDateDb as any);

    const res = await app.request('/api/v1/admin/reports/sales-sheet?mode=dates&dates=2026-12-03,2026-12-05', {
      headers: { Authorization: 'Bearer dev-token' },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.mode).toBe('dates');
    expect(body.data.orders_count).toBe(2);
    expect(body.data.items).toEqual([
      {
        item_name: 'Biriyani',
        count: 3,
        unit_price: 9000,
        total_rate: 27000,
      },
    ]);
    expect(body.data.total_income_paise).toBe(27000);
  });

  it('Enforces stock mode mutations strictly on /admin/menu and blocks them on /admin/inventory', async () => {
    const devUser = createMockUser('dev-mode-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-mode-1', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    const mockInvDb = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'item-1', track_inventory: false, stock_quantity: 0, low_stock_threshold: 5, is_available: true },
              error: null,
            }),
          }),
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockInvDb as any);

    const invRes = await app.request('/api/v1/admin/inventory/item-1', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer dev-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ track_inventory: true, stock_quantity: 10 }),
    });
    expect(invRes.status).toBe(403);

    const staffUser = createMockUser('staff-mode-1', 'staff@campus.edu');
    const staffProfile = createMockProfile('staff-mode-1', 'staff');
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: staffUser,
      profile: staffProfile,
    });
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockInvDb as any);

    const staffMenuRes = await app.request('/api/v1/admin/menu/item-1', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer staff-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ track_inventory: true }),
    });
    expect(staffMenuRes.status).toBe(403);
  });

  it('Persists notify_update flag in app download configuration', async () => {
    const devUser = createMockUser('dev-apk-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-apk-1', 'developer');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    let storedConfig: any = null;
    const mockApkDb = {
      from: vi.fn().mockReturnValue({
        upsert: vi.fn().mockImplementation((payload: any) => {
          storedConfig = payload.value;
          return Promise.resolve({ error: null });
        }),
      }),
    };
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockApkDb as any);

    const patchRes = await app.request('/api/v1/admin/system/download-config', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer dev-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        latest_version: '1.2.0',
        latest_apk_url: 'https://example.com/cafeteria-1.2.0.apk',
        latest_channel: 'stable',
        notify_update: true,
      }),
    });

    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.data.notify_update).toBe(true);
    expect(storedConfig?.notify_update).toBe(true);
  });
});
