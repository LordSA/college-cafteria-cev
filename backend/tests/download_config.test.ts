import { describe, it, expect, vi, beforeEach } from 'vitest';
import app from '../src/index';
import * as supabaseLib from '../src/lib/supabase';

describe('App Download Config Endpoints Suite', () => {
  const baseEnv = {
    SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test-key',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/v1/store-status/download-config returns configured APK releases and store URLs publicly', async () => {
    const savedConfig = {
      latest_version: '1.2.0',
      latest_apk_url: 'https://github.com/LordSA/college-canteen-cev/releases/download/v1.2.0/app.apk',
      latest_channel: 'stable',
      latest_size: '24 MB',
      latest_notes: 'Native checkout',
      previous_releases: [
        {
          id: 'rel-1',
          version: '1.0.0',
          apk_url: 'https://github.com/LordSA/college-canteen-cev/releases/download/v1.0.0/app.apk',
          channel: 'pre_release',
          file_size: '22 MB',
          notes: 'Initial release',
        },
      ],
      google_play_url: '',
      app_store_url: '',
    };

    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { value: savedConfig, updated_at: '2026-12-04T10:00:00.000Z' },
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

    const res = await app.request('/api/v1/store-status/download-config', { method: 'GET' }, baseEnv);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.latest_version).toBe('1.2.0');
    expect(body.data.latest_channel).toBe('stable');
    expect(body.data.previous_releases).toHaveLength(1);
    expect(body.data.google_play_url).toBe('');
    expect(body.data.app_store_url).toBe('');
  });

  it('PATCH /api/v1/admin/system/download-config forbids non-developer admin with 403', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'adm-1', email: 'admin@cev.ac.in' } as any,
      profile: { id: 'adm-1', app_role: 'admin', account_type: 'staff_t' } as any,
    });

    const res = await app.request(
      '/api/v1/admin/system/download-config',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({
          latest_version: '1.2.0',
          latest_apk_url: 'https://example.com/app.apk',
          latest_channel: 'stable',
        }),
      },
      baseEnv
    );

    expect(res.status).toBe(403);
  });

  it('PATCH /api/v1/admin/system/download-config allows developer to save releases and empty store URLs', async () => {
    vi.spyOn(supabaseLib, 'verifySupabaseToken').mockResolvedValueOnce({
      success: true,
      user: { id: 'dev-1', email: 'dev@cev.ac.in' } as any,
      profile: { id: 'dev-1', app_role: 'developer', account_type: 'staff_t' } as any,
    });

    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const mockDb = {
      from: vi.fn((table: string) => {
        if (table === 'store_settings') {
          return { upsert: upsertMock };
        }
        return {};
      }),
    };

    vi.spyOn(supabaseLib, 'getSupabaseAdminClient').mockReturnValue(mockDb as any);

    const res = await app.request(
      '/api/v1/admin/system/download-config',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer dev-token',
        },
        body: JSON.stringify({
          latest_version: '1.3.0',
          latest_apk_url: 'https://r2.cafeteria.cev.ac.in/app-v1.3.0.apk',
          latest_channel: 'pre_release',
          latest_size: '25 MB',
          latest_notes: 'Pre-release APK',
          previous_releases: [
            {
              id: 'old-1',
              version: '1.0.0',
              apk_url: 'https://r2.cafeteria.cev.ac.in/app-v1.0.0.apk',
              channel: 'unstable',
              file_size: '23 MB',
              notes: 'Experimental build',
            },
          ],
          google_play_url: '',
          app_store_url: 'https://apps.apple.com/app/cafeteria-cev',
        }),
      },
      baseEnv
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.latest_version).toBe('1.3.0');
    expect(body.data.latest_channel).toBe('pre_release');
    expect(body.data.previous_releases[0].channel).toBe('unstable');
    expect(body.data.app_store_url).toBe('https://apps.apple.com/app/cafeteria-cev');
    expect(upsertMock).toHaveBeenCalledOnce();
  });
});
