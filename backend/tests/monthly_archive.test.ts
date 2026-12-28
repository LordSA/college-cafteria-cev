import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import * as mailerLib from '../src/lib/mailer';
import { runMonthEndArchiveAndPurge } from '../src/lib/monthlyWorkbook';
import type { AuthenticatedUser, UserProfile } from '../src/types/env';

function createMockUser(id: string, email: string): AuthenticatedUser {
  return { id, email, email_confirmed_at: '2026-12-28T00:00:00Z' };
}

function createMockProfile(id: string, role: UserProfile['app_role'], email: string): UserProfile {
  return {
    id,
    email,
    display_name: `User ${role}`,
    avatar_key: null,
    account_type: 'student',
    requested_account_type: 'student',
    approved_account_type: 'student',
    staff_approval_status: 'not_requested',
    reviewed_by: null,
    reviewed_at: null,
    app_role: role,
    created_at: '2026-12-28T00:00:00Z',
    updated_at: '2026-12-28T00:00:00Z',
  };
}

function createQueryChain(rowsOrRow: any) {
  const result = { data: rowsOrRow, error: null };
  const chain: any = {
    select: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    order: vi.fn(() => chain),
    range: vi.fn(() => Promise.resolve({ data: Array.isArray(rowsOrRow) ? rowsOrRow : [], error: null })),
    maybeSingle: vi.fn(() => Promise.resolve({ data: Array.isArray(rowsOrRow) ? rowsOrRow[0] ?? null : rowsOrRow, error: null })),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('Monthly Multi-Sheet Workbook, Mail Dispatch & Month-End DB Purge', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Allows only developer to download multi-sheet XLSX workbook excluding user directory/logs sheets', async () => {
    const adminUser = createMockUser('adm-1', 'admin@campus.edu');
    const adminProfile = createMockProfile('adm-1', 'admin', 'admin@campus.edu');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: adminUser,
      profile: adminProfile,
    });

    const forbiddenRes = await app.request('/api/v1/admin/system/payments-workbook?mode=month&month=2026-12', {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(forbiddenRes.status).toBe(403);

    const devUser = createMockUser('dev-1', 'dev@campus.edu');
    const devProfile = createMockProfile('dev-1', 'developer', 'dev@campus.edu');

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: devUser,
      profile: devProfile,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return createQueryChain([
            {
              id: 'ord-1',
              order_number: 'CAF-261215-ABCD',
              order_stage: 'COLLECTED',
              order_status: 'COLLECTED',
              payment_status: 'paid',
              payment_method: 'razorpay',
              subtotal: 6000,
              total: 6000,
              razorpay_order_id: 'order_rzp_1',
              razorpay_payment_id: 'pay_rzp_1',
              created_at: '2026-12-15T06:00:00.000Z',
              paid_at: '2026-12-15T06:00:05.000Z',
              collected_at: '2026-12-15T06:15:00.000Z',
              order_items: [
                { id: 'oi-1', item_name: 'Biriyani', unit_price: 6000, quantity: 1, line_total: 6000 },
              ],
            },
            {
              id: 'ord-2',
              order_number: 'CAF-261216-EFGH',
              order_stage: 'ORDER_PLACED',
              order_status: 'ORDER_PLACED',
              payment_status: 'unpaid',
              payment_method: 'pay_later',
              subtotal: 3000,
              total: 3000,
              created_at: '2026-12-16T07:00:00.000Z',
              order_items: [
                { id: 'oi-2', item_name: 'Meals', unit_price: 3000, quantity: 1, line_total: 3000 },
              ],
            },
          ]);
        }
        if (table === 'payments') {
          return createQueryChain([
            {
              id: 'p-1',
              order_id: 'ord-1',
              razorpay_order_id: 'order_rzp_1',
              razorpay_payment_id: 'pay_rzp_1',
              amount: 6000,
              currency: 'INR',
              status: 'captured',
              payment_method: 'razorpay',
              purpose: 'order',
              fee: 142,
              tax: 25,
              created_at: '2026-12-15T06:00:05.000Z',
              captured_at: '2026-12-15T06:00:05.000Z',
            },
          ]);
        }
        if (table === 'wallet_transactions') {
          return createQueryChain([
            {
              id: 'wt-1',
              entry_type: 'topup_store_cash',
              direction: 'credit',
              amount_paise: 10000,
              balance_before_paise: 0,
              balance_after_paise: 10000,
              source_channel: 'store_cash',
              reference_code: 'CASH-261215-XY12',
              note: 'Counter topup',
              created_at: '2026-12-15T05:00:00.000Z',
            },
          ]);
        }
        return createQueryChain([]);
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request('/api/v1/admin/system/payments-workbook?mode=month&month=2026-12', {
      headers: { Authorization: 'Bearer dev-token' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );

    const arrayBuf = await res.arrayBuffer();
    const wb = XLSX.read(new Uint8Array(arrayBuf), { type: 'array' });
    expect(wb.SheetNames).toEqual([
      'Summary',
      'Order Logs',
      'Item Sales',
      'Payment Logs',
      'Wallet Ledger',
      'Pay Later',
    ]);
    expect(wb.SheetNames).not.toContain('Users');
    expect(wb.SheetNames).not.toContain('Webhook Logs');

    const orderRows = XLSX.utils.sheet_to_json(wb.Sheets['Order Logs']!) as any[];
    expect(orderRows).toHaveLength(2);
    expect(orderRows[0]['Order No']).toBe('CAF-261215-ABCD');
  });

  it('Emails developer and admin roles and purges ONLY previous month of ended month after email succeeds', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        deleted_orders_count: 14,
        preserved_unpaid_pay_later_count: 2,
      },
      error: null,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              })),
            })),
            upsert: upsertMock,
          };
        }
        if (table === 'profiles') {
          return createQueryChain([
            { id: 'dev-1', email: 'dev@cev.ac.in', app_role: 'developer' },
            { id: 'adm-1', email: 'admin@cev.ac.in', app_role: 'admin' },
          ]);
        }
        if (table === 'orders' || table === 'payments' || table === 'wallet_transactions') {
          return createQueryChain([]);
        }
        return createQueryChain([]);
      }),
      rpc: rpcMock,
    };

    const sendSpy = vi.spyOn(mailerLib, 'sendEmail').mockResolvedValue({
      success: true,
      messageId: '250 OK',
    });

    const res = await runMonthEndArchiveAndPurge({
      adminClient: mockDb,
      env: { DEVELOPER_EMAIL: 'extra-dev@cev.ac.in' } as any,
      referenceNowUtc: new Date('2026-12-31T18:35:00.000Z'),
    });

    expect(res.skipped).toBe(false);
    expect(res.endedMonthKey).toBe('2026-12');
    expect(res.purgedMonthKey).toBe('2026-11');
    expect(res.deletedOrdersCount).toBe(14);
    expect(res.preservedPayLaterCount).toBe(2);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const emailArg = sendSpy.mock.calls[0]![1];
    expect(emailArg.to).toContain('dev@cev.ac.in');
    expect(emailArg.to).toContain('admin@cev.ac.in');
    expect(emailArg.to).toContain('extra-dev@cev.ac.in');
    expect(emailArg.attachments?.[0]?.filename).toBe('cafeteria-cev-ledger-2026-12.xlsx');

    expect(rpcMock).toHaveBeenCalledWith(
      'purge_orders_in_window',
      expect.objectContaining({
        p_start_utc: '2026-10-31T18:30:00.000Z',
        p_end_utc: '2026-11-30T18:29:59.999Z',
      })
    );
  });

  it('Does NOT delete previous month orders if SMTP email delivery fails', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const rpcMock = vi.fn();

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              })),
            })),
            upsert: upsertMock,
          };
        }
        if (table === 'profiles') {
          return createQueryChain([
            { id: 'dev-1', email: 'dev@cev.ac.in', app_role: 'developer' },
          ]);
        }
        return createQueryChain([]);
      }),
      rpc: rpcMock,
    };

    vi.spyOn(mailerLib, 'sendEmail').mockResolvedValue({
      success: false,
      error: 'SMTP connection refused',
    });

    const res = await runMonthEndArchiveAndPurge({
      adminClient: mockDb,
      env: {} as any,
      referenceNowUtc: new Date('2026-12-31T18:35:00.000Z'),
    });

    expect(res.error).toBe('SMTP connection refused');
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
