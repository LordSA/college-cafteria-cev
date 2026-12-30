import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';
import { isOrderQrExpired } from '../src/utils/orderExpiry';

describe('OTA Web Bundle Config & Manifest Endpoints Suite', () => {
  const baseEnv = {
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test-key',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/v1/store-status/ota-manifest returns compatible update metadata and blocks older native versions', async () => {
    const validSha = 'a'.repeat(64);
    const savedOta = {
      enabled: true,
      ota_version: '1.4.3+5',
      bundle_url: '/api/v1/store-status/ota-bundle/ota/customer/1.4.3_5-aaaaaaaaaaaa.zip',
      sha256: validSha,
      size_bytes: 1024000,
      min_native_version: '1.4.3',
      apply_mode: 'next_launch',
      notes: 'UI speed polish',
      previous_bundles: [],
    };

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { value: savedOta, updated_at: '2026-12-30T00:00:00.000Z' },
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

    const compatRes = await app.request(
      '/api/v1/store-status/ota-manifest?native_version=1.4.3',
      { method: 'GET' },
      baseEnv
    );
    expect(compatRes.status).toBe(200);
    const compatBody = (await compatRes.json()) as any;
    expect(compatBody.success).toBe(true);
    expect(compatBody.data.compatible).toBe(true);
    expect(compatBody.data.update_available).toBe(true);
    expect(compatBody.data.ota_version).toBe('1.4.3+5');
    expect(compatBody.data.sha256).toBe(validSha);

    const oldRes = await app.request(
      '/api/v1/store-status/ota-manifest?native_version=1.4.0',
      { method: 'GET' },
      baseEnv
    );
    expect(oldRes.status).toBe(200);
    const oldBody = (await oldRes.json()) as any;
    expect(oldBody.data.compatible).toBe(false);
    expect(oldBody.data.update_available).toBe(false);
    expect(oldBody.data.bundle_url).toBe('');
  });

  it('PATCH /api/v1/admin/system/ota-config forbids non-developer admin and rejects invalid sha256 when enabled', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'admin-1', email: 'admin@campus.edu' } as any,
      profile: {
        id: 'admin-1',
        display_name: 'Admin User',
        account_type: 'student',
        app_role: 'admin',
      } as any,
    });

    const forbiddenRes = await app.request(
      '/api/v1/admin/system/ota-config',
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          enabled: true,
          ota_version: '1.4.3+2',
          bundle_url: '/api/v1/store-status/ota-bundle/ota/customer/test.zip',
          sha256: 'b'.repeat(64),
          size_bytes: 5000,
          min_native_version: '1.4.3',
        }),
      },
      baseEnv
    );
    expect(forbiddenRes.status).toBe(403);

    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'dev-1', email: 'dev@campus.edu' } as any,
      profile: {
        id: 'dev-1',
        display_name: 'Developer',
        account_type: 'student',
        app_role: 'developer',
      } as any,
    });

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue({
      from: vi.fn(),
    } as any);

    const invalidShaRes = await app.request(
      '/api/v1/admin/system/ota-config',
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer dev-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          enabled: true,
          ota_version: '1.4.3+2',
          bundle_url: '/api/v1/store-status/ota-bundle/ota/customer/test.zip',
          sha256: 'short-invalid',
          size_bytes: 5000,
          min_native_version: '1.4.3',
        }),
      },
      baseEnv
    );
    expect(invalidShaRes.status).toBe(400);
  });

  it('PATCH /api/v1/admin/system/ota-config saves valid developer OTA release config', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'dev-1', email: 'dev@campus.edu' } as any,
      profile: {
        id: 'dev-1',
        display_name: 'Developer',
        account_type: 'student',
        app_role: 'developer',
      } as any,
    });

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue({
      from: vi.fn().mockReturnValue({ upsert: upsertMock }),
    } as any);

    const okRes = await app.request(
      '/api/v1/admin/system/ota-config',
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer dev-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          enabled: true,
          ota_version: '1.4.3+9',
          bundle_url: '/api/v1/store-status/ota-bundle/ota/customer/1.4.3_9-cccc.zip',
          sha256: 'c'.repeat(64),
          size_bytes: 2048000,
          min_native_version: '1.4.3',
          apply_mode: 'prompt_reload',
          notes: 'Hotfix release',
        }),
      },
      baseEnv
    );

    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.enabled).toBe(true);
    expect(body.data.ota_version).toBe('1.4.3+9');
    expect(body.data.apply_mode).toBe('prompt_reload');
    expect(upsertMock).toHaveBeenCalledTimes(1);
  });

  it('isOrderQrExpired rolls same-day post-cutoff daily_cutoff orders forward by one IST day', () => {
    const config = {
      enabled: true,
      mode: 'daily_cutoff' as const,
      cutoff_time: '22:00',
      duration_hours: 12,
    };

    const preCutoffOrder = '2026-12-30T10:30:00.000Z';
    const postCutoffOrder = '2026-12-30T17:00:00.000Z';

    const beforeNextCutoff = new Date('2026-12-31T16:00:00.000Z');
    const afterNextCutoff = new Date('2026-12-31T16:35:00.000Z');

    expect(isOrderQrExpired(preCutoffOrder, beforeNextCutoff, config)).toBe(true);
    expect(isOrderQrExpired(postCutoffOrder, new Date('2026-12-30T17:15:00.000Z'), config)).toBe(false);
    expect(isOrderQrExpired(postCutoffOrder, beforeNextCutoff, config)).toBe(false);
    expect(isOrderQrExpired(postCutoffOrder, afterNextCutoff, config)).toBe(true);
  });

  it('POST /api/v1/admin/orders/:id/collect honors disabled qr_expiry_config instead of hardcoded 22:00 cutoff', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'staff-1', email: 'staff@campus.edu' } as any,
      profile: {
        id: 'staff-1',
        display_name: 'Staff Operator',
        avatar_key: null,
        account_type: 'admin',
        app_role: 'staff',
        created_at: '',
        updated_at: '',
      },
    });

    const rpcMock = vi.fn().mockResolvedValue({
      data: { id: 'ord-1', order_stage: 'COLLECTED', order_status: 'completed' },
      error: null,
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    created_at: '2026-12-20T05:00:00.000Z',
                    order_stage: 'ORDER_PLACED',
                    order_status: 'confirmed',
                    qr_consumed_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    value: {
                      enabled: false,
                      mode: 'daily_cutoff',
                      cutoff_time: '22:00',
                      duration_hours: 12,
                    },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
      rpc: rpcMock,
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/admin/orders/ord-1/collect',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer staff-token' },
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.order_stage).toBe('COLLECTED');
    expect(rpcMock).toHaveBeenCalledWith('confirm_order_collection', {
      p_order_id: 'ord-1',
      p_admin_id: 'staff-1',
    });
  });

  it('GET /api/v1/orders/:id returns server_now, is_expired, and qr_expiry_config', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'cust-1', email: 'student@campus.edu' } as any,
      profile: {
        id: 'cust-1',
        display_name: 'Student User',
        avatar_key: null,
        account_type: 'student',
        app_role: 'customer',
        created_at: '',
        updated_at: '',
      },
    });

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'ord-99',
                    customer_id: 'cust-1',
                    order_number: 'CAF-261230-0099',
                    created_at: '2026-12-29T05:00:00.000Z',
                    order_stage: 'ORDER_PLACED',
                    order_status: 'confirmed',
                    payment_status: 'paid',
                    subtotal: 4500,
                    total: 4500,
                    order_items: [
                      {
                        id: 'oi-1',
                        menu_item_id: 'm-1',
                        item_name: 'Mosambi Juice',
                        unit_price: 2500,
                        quantity: 1,
                        line_total: 2500,
                      },
                    ],
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    value: {
                      enabled: false,
                      mode: 'daily_cutoff',
                      cutoff_time: '22:00',
                      duration_hours: 12,
                    },
                  },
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
      '/api/v1/orders/ord-99',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer cust-token' },
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.is_expired).toBe(false);
    expect(typeof body.data.server_now).toBe('string');
    expect(body.data.qr_expiry_config).toEqual({
      enabled: false,
      mode: 'daily_cutoff',
      cutoff_time: '22:00',
      duration_hours: 12,
      timezone: 'Asia/Kolkata',
    });
  });
});
