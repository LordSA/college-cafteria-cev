import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient, verifySupabaseToken } from '../lib/supabase';
import { getPublicImageUrl, getStorageProvider } from '../lib/storage';

function extractR2RelativeKey(imageKey: string | null | undefined, env?: Env): string | null {
  if (!imageKey) return null;
  if (!imageKey.startsWith('http://') && !imageKey.startsWith('https://')) {
    return imageKey.startsWith('/') ? imageKey.slice(1) : imageKey;
  }
  const publicBase = env?.R2_PUBLIC_URL?.replace(/\/+$/, '');
  if (publicBase && imageKey.startsWith(`${publicBase}/`)) {
    return imageKey.slice(publicBase.length + 1);
  }
  return null;
}

async function deleteObsoleteFoodImage(imageKey: string | null | undefined, env: Env): Promise<void> {
  const relativeKey = extractR2RelativeKey(imageKey, env);
  if (!relativeKey || !relativeKey.startsWith('food/')) return;
  try {
    const provider = getStorageProvider(env);
    await provider.deleteObject(env.R2_BUCKET_NAME || 'cafeteriacev', relativeKey);
  } catch {}
}

const MenuItemCreateSchema = z.object({
  category_id: z.string().uuid('Invalid category ID format'),
  name: z.string().min(1, 'Item name is required').max(150),
  description: z.string().max(1000).optional().nullable(),
  price: z.number().int().min(0, 'Price must be a positive integer in paise'),
  image_key: z.string().max(300).optional().nullable(),
  is_available: z.boolean().default(true),
  track_inventory: z.boolean().default(false),
  low_stock_threshold: z.number().int().min(0).max(10000).default(5),
});

const MenuItemUpdateSchema = z.object({
  category_id: z.string().uuid().optional(),
  name: z.string().min(1).max(150).optional(),
  description: z.string().max(1000).optional().nullable(),
  price: z.number().int().min(0).optional(),
  image_key: z.string().max(300).optional().nullable(),
  is_available: z.boolean().optional(),
  is_archived: z.boolean().optional(),
  track_inventory: z.boolean().optional(),
  low_stock_threshold: z.number().int().min(0).max(10000).optional(),
});

export const publicMenuRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

export const adminMenuRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

async function resolveCallerIdentity(c: any): Promise<{ userId: string | null; sessionId: string | null }> {
  let userId: string | null = null;
  const authHeader = c.req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token) {
      try {
        const verifyRes = await verifySupabaseToken(token, c.env);
        if (verifyRes.success && verifyRes.user) {
          userId = verifyRes.user.id;
        }
      } catch {}
    }
  }
  const sessionId = c.req.header('x-session-id')?.trim() || c.req.query('session_id')?.trim() || null;
  return { userId, sessionId };
}

publicMenuRouter.get('/', async (c) => {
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

  const categoryId = c.req.query('category_id');
  const search = c.req.query('search');
  const { userId, sessionId } = await resolveCallerIdentity(c);

  try {
    if (typeof adminClient.rpc === 'function') {
      await adminClient.rpc('cleanup_expired_cart_locks');
    }
  } catch {}

  let query = adminClient
    .from('menu_items')
    .select('*, categories(name)')
    .eq('is_archived', false)
    .order('name', { ascending: true });

  if (categoryId) {
    query = query.eq('category_id', categoryId);
  }

  if (search) {
    query = query.ilike('name', `%${search}%`);
  }

  const { data, error } = await query;

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const otherLockedByItem: Record<string, number> = {};
  const totalLockedByItem: Record<string, number> = {};

  try {
    const { data: lockRows } = await adminClient
      .from('cart_item_locks')
      .select('menu_item_id, user_id, session_id, quantity')
      .gt('expires_at', new Date().toISOString());

    if (Array.isArray(lockRows)) {
      for (const lock of lockRows as any[]) {
        const itemId = lock?.menu_item_id;
        const qty = Number(lock?.quantity || 0);
        if (!itemId || qty <= 0) continue;
        totalLockedByItem[itemId] = (totalLockedByItem[itemId] || 0) + qty;
        const isCallerLock =
          Boolean(userId && lock.user_id === userId) ||
          Boolean(sessionId && lock.session_id === sessionId);
        if (!isCallerLock) {
          otherLockedByItem[itemId] = (otherLockedByItem[itemId] || 0) + qty;
        }
      }
    }
  } catch {}

  const enriched = (data || []).map((item: any) => {
    const rawStock = Number(item.stock_quantity ?? 0);
    const otherLocked = otherLockedByItem[item.id] || 0;
    const totalLocked = totalLockedByItem[item.id] || 0;
    return {
      ...item,
      category_name: item.categories?.name,
      image_url: item.image_key ? getPublicImageUrl(item.image_key, c.env) : null,
      other_locked_quantity: otherLocked,
      locked_quantity: totalLocked,
      available_stock: item.track_inventory ? Math.max(0, rawStock - totalLocked) : rawStock,
    };
  });

  return c.json({ success: true, data: enriched });
});

adminMenuRouter.use('*', requireAuth);
adminMenuRouter.use('*', requireRole(['developer', 'admin', 'staff']));

adminMenuRouter.get('/', async (c) => {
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
    .from('menu_items')
    .select('*, categories(name)')
    .order('created_at', { ascending: false });

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const enriched = (data || []).map((item: any) => ({
    ...item,
    category_name: item.categories?.name,
    image_url: item.image_key ? getPublicImageUrl(item.image_key, c.env) : null,
  }));

  return c.json({ success: true, data: enriched });
});

adminMenuRouter.post(
  '/',
  zValidator('json', MenuItemCreateSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const profile = c.get('profile');
    const canChangeStockMode = profile?.app_role === 'developer' || profile?.app_role === 'admin';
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
    if (payload.track_inventory && !canChangeStockMode) {
      return c.json(
        {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Only administrators can set inventory stock mode' },
        },
        403
      );
    }

    const insertPayload = {
      ...payload,
      is_available: payload.track_inventory ? false : payload.is_available,
    };

    const { data, error } = await adminClient
      .from('menu_items')
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      return c.json(
        { success: false, error: { code: 'INSERT_FAILED', message: error.message } },
        500
      );
    }

    return c.json(
      {
        success: true,
        data: {
          ...data,
          image_url: data.image_key ? getPublicImageUrl(data.image_key, c.env) : null,
        },
      },
      201
    );
  }
);

adminMenuRouter.patch(
  '/:id',
  zValidator('json', MenuItemUpdateSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const profile = c.get('profile');
    const canChangeStockMode = profile?.app_role === 'developer' || profile?.app_role === 'admin';
    const id = c.req.param('id');
    const payload = c.req.valid('json');

    if (!adminClient) {
      return c.json(
        {
          success: false,
          error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' },
        },
        500
      );
    }

    const updateFields: Record<string, any> = {
      ...payload,
      updated_at: new Date().toISOString(),
    };

    if (payload.track_inventory !== undefined) {
      if (!canChangeStockMode) {
        const { data: existingItem, error: existingErr } = await adminClient
          .from('menu_items')
          .select('id, track_inventory')
          .eq('id', id)
          .maybeSingle();

        if (existingErr) {
          return c.json(
            { success: false, error: { code: 'QUERY_FAILED', message: existingErr.message } },
            500
          );
        }

        if (!existingItem) {
          return c.json(
            { success: false, error: { code: 'NOT_FOUND', message: 'Menu item not found' } },
            404
          );
        }

        const currentTrack = Boolean(existingItem.track_inventory);
        if (payload.track_inventory !== currentTrack) {
          return c.json(
            {
              success: false,
              error: { code: 'FORBIDDEN', message: 'Only administrators can change inventory stock mode' },
            },
            403
          );
        }
      } else if (payload.track_inventory === true && payload.is_available === undefined) {
        const { data: existingItem } = await adminClient
          .from('menu_items')
          .select('id, stock_quantity')
          .eq('id', id)
          .maybeSingle();

        if (existingItem && Number(existingItem.stock_quantity ?? 0) === 0) {
          updateFields.is_available = false;
        }
      }
    }

    let previousImageKey: string | null = null;
    if (payload.image_key !== undefined) {
      const { data: currentItem } = await adminClient
        .from('menu_items')
        .select('image_key')
        .eq('id', id)
        .maybeSingle();
      if (currentItem?.image_key && currentItem.image_key !== payload.image_key) {
        previousImageKey = currentItem.image_key;
      }
    }

    const { data, error } = await adminClient
      .from('menu_items')
      .update(updateFields)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
        500
      );
    }

    if (!data) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Menu item not found' } },
        404
      );
    }

    if (previousImageKey) {
      await deleteObsoleteFoodImage(previousImageKey, c.env);
    }

    return c.json({
      success: true,
      data: {
        ...data,
        image_url: data.image_key ? getPublicImageUrl(data.image_key, c.env) : null,
      },
    });
  }
);

adminMenuRouter.delete('/:id', requireRole(['developer', 'admin', 'staff']), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const id = c.req.param('id');
  const permanent = c.req.query('permanent') === 'true';

  if (!adminClient) {
    return c.json(
      {
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' },
      },
      500
    );
  }

  if (permanent) {
    const { data, error } = await adminClient
      .from('menu_items')
      .delete()
      .eq('id', id)
      .select()
      .maybeSingle();

    if (error) {
      return c.json(
        { success: false, error: { code: 'DELETE_FAILED', message: error.message } },
        500
      );
    }

    if (!data) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'Menu item not found' } },
        404
      );
    }

    if (data.image_key) {
      await deleteObsoleteFoodImage(data.image_key, c.env);
    }

    return c.json({
      success: true,
      message: 'Menu item permanently removed successfully',
      data,
    });
  }

  const { data, error } = await adminClient
    .from('menu_items')
    .update({ is_archived: true, is_available: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .maybeSingle();

  if (error) {
    return c.json(
      { success: false, error: { code: 'DELETE_FAILED', message: error.message } },
      500
    );
  }

  if (!data) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Menu item not found' } },
      404
    );
  }

  return c.json({
    success: true,
    message: 'Menu item archived successfully',
    data,
  });
});
