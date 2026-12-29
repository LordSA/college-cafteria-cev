import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';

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
});
