import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import { getQrExpiryConfig } from '../utils/orderExpiry';
import { DEFAULT_APP_DOWNLOAD_CONFIG, getAppDownloadConfig } from '../utils/appDownloadConfig';
import {
  DEFAULT_OTA_UPDATE_CONFIG,
  compareSemverCore,
  getOtaUpdateConfig,
} from '../utils/otaConfig';
import { getStorageProvider } from '../lib/storage';

const StoreStatusUpdateSchema = z.object({
  is_open: z.boolean(),
  message: z.string().max(300).optional(),
});

export const publicStoreStatusRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

export const adminStoreStatusRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

publicStoreStatusRouter.get('/', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      {
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' },
      },
      500
    );
  }

  const { data, error } = await adminClient
    .from('store_settings')
    .select('*')
    .eq('key', 'canteen_status')
    .maybeSingle();

  if (error && error.code !== 'PGRST116') {
    return c.json({
      success: true,
      data: {
        is_open: true,
        message: 'Canteen is open for orders',
        updated_at: new Date().toISOString(),
      },
    });
  }

  const settingValue = (data?.value as Record<string, any>) || {};
  const isOpen = settingValue.is_open !== undefined ? Boolean(settingValue.is_open) : true;
  const message = settingValue.message || (isOpen ? 'Canteen is open for orders' : 'We are currently closed.');

  try {
    const nowIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    if ((settingValue.last_daily_reset_date || '') !== nowIst) {
      await adminClient.rpc('reset_daily_category_stock');
    }
  } catch {}

  const qrExpiryConfig = await getQrExpiryConfig(adminClient);

  return c.json({
    success: true,
    data: {
      is_open: isOpen,
      message,
      qr_expiry_config: qrExpiryConfig,
      updated_at: data?.updated_at || new Date().toISOString(),
    },
  });
});

publicStoreStatusRouter.get('/download-config', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json({
      success: true,
      data: DEFAULT_APP_DOWNLOAD_CONFIG,
    });
  }

  const config = await getAppDownloadConfig(adminClient);
  return c.json({
    success: true,
    data: config,
  });
});

publicStoreStatusRouter.get('/ota-manifest', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const adminClient = getSupabaseAdminClient(c.env);
  const nativeVersion = (c.req.query('native_version') || '').trim();

  const config = adminClient
    ? await getOtaUpdateConfig(adminClient)
    : { ...DEFAULT_OTA_UPDATE_CONFIG };

  const compatible =
    !nativeVersion ||
    !config.min_native_version ||
    compareSemverCore(nativeVersion, config.min_native_version) >= 0;

  let resolvedBundleUrl = config.bundle_url;
  const otaIdx = resolvedBundleUrl.indexOf('ota/customer/');
  if (otaIdx !== -1) {
    try {
      const origin = new URL(c.req.url).origin;
      const otaKey = resolvedBundleUrl.slice(otaIdx).split('?')[0]?.split('#')[0] || '';
      if (otaKey.startsWith('ota/customer/') && otaKey.endsWith('.zip') && !otaKey.includes('..')) {
        resolvedBundleUrl = `${origin}/api/v1/store-status/ota-bundle/${otaKey}`;
      }
    } catch {}
  } else if (resolvedBundleUrl.startsWith('/')) {
    try {
      const origin = new URL(c.req.url).origin;
      resolvedBundleUrl = `${origin}${resolvedBundleUrl}`;
    } catch {}
  }

  const updateAvailable = Boolean(
    config.enabled &&
      compatible &&
      resolvedBundleUrl &&
      config.sha256 &&
      config.ota_version
  );

  return c.json({
    success: true,
    data: {
      enabled: config.enabled,
      update_available: updateAvailable,
      compatible,
      ota_version: config.ota_version,
      bundle_url: updateAvailable ? resolvedBundleUrl : '',
      sha256: updateAvailable ? config.sha256 : '',
      size_bytes: updateAvailable ? config.size_bytes : 0,
      min_native_version: config.min_native_version,
      apply_mode: config.apply_mode,
      notes: config.notes,
      updated_at: config.updated_at || null,
    },
  });
});

publicStoreStatusRouter.get('/ota-bundle/*', async (c) => {
  const prefix = '/api/v1/store-status/ota-bundle/';
  const pathname = new URL(c.req.url).pathname;
  const rawKey = pathname.startsWith(prefix) ? decodeURIComponent(pathname.slice(prefix.length)) : '';
  const cleanKey = rawKey.replace(/^\/+/, '');

  if (
    !cleanKey ||
    !cleanKey.startsWith('ota/') ||
    !cleanKey.endsWith('.zip') ||
    cleanKey.includes('..')
  ) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'OTA bundle not found' } },
      404
    );
  }

  try {
    const provider = getStorageProvider(c.env);
    if (!provider.getObject) {
      return c.json(
        { success: false, error: { code: 'UNSUPPORTED', message: 'Storage retrieval unavailable' } },
        500
      );
    }

    const object = await provider.getObject(cleanKey);
    if (!object || !object.body) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'OTA bundle not found' } },
        404
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', 'application/zip');
    headers.set('Cache-Control', object.cacheControl || 'public, max-age=31536000, immutable');
    if (object.etag) headers.set('ETag', object.etag);
    if (typeof object.contentLength === 'number') {
      headers.set('Content-Length', String(object.contentLength));
    }

    return new Response(object.body as any, { status: 200, headers });
  } catch {
    return c.json(
      { success: false, error: { code: 'BUNDLE_FETCH_FAILED', message: 'Failed to retrieve OTA bundle' } },
      500
    );
  }
});

adminStoreStatusRouter.use('*', requireAuth);
adminStoreStatusRouter.use('*', requireRole(['developer', 'admin', 'staff']));

adminStoreStatusRouter.get('/', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      {
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' },
      },
      500
    );
  }

  const { data } = await adminClient
    .from('store_settings')
    .select('*')
    .eq('key', 'canteen_status')
    .maybeSingle();

  const settingValue = (data?.value as Record<string, any>) || {};
  const isOpen = settingValue.is_open !== undefined ? Boolean(settingValue.is_open) : true;
  const message = settingValue.message || (isOpen ? 'Canteen is open for orders' : 'We are currently closed.');

  return c.json({
    success: true,
    data: {
      is_open: isOpen,
      message,
      last_daily_reset_date: settingValue.last_daily_reset_date || '',
      updated_at: data?.updated_at || new Date().toISOString(),
    },
  });
});

adminStoreStatusRouter.patch(
  '/',
  zValidator('json', StoreStatusUpdateSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const user = c.get('user');

    if (!adminClient) {
      return c.json(
        {
          success: false,
          error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' },
        },
        500
      );
    }

    const payload = c.req.valid('json');

    const { data: existing } = await adminClient
      .from('store_settings')
      .select('value')
      .eq('key', 'canteen_status')
      .maybeSingle();

    const existingValue = (existing?.value as Record<string, any>) || {};
    const nextValue = {
      ...existingValue,
      is_open: payload.is_open,
      message: payload.message || (payload.is_open ? 'Canteen is open for orders' : 'We are currently closed.'),
    };

    const { data, error } = await adminClient
      .from('store_settings')
      .upsert({
        key: 'canteen_status',
        value: nextValue,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .select()
      .single();

    if (error) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        is_open: nextValue.is_open,
        message: nextValue.message,
        updated_at: data.updated_at,
      },
    });
  }
);
