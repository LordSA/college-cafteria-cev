import { Hono } from 'hono';
import { createClient } from '@supabase/supabase-js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';

const ProfileUpdateSchema = z.object({
  display_name: z.string().min(1).max(100).optional(),
  avatar_key: z.string().max(300).optional().nullable(),
});

const GoogleIdTokenSchema = z.object({
  id_token: z.string().min(10, 'Google ID token is required'),
  nonce: z.string().max(256).optional(),
});

export const authRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

authRouter.use('*', async (c, next) => {
  if (c.req.method === 'POST' && c.req.path === '/api/v1/auth/google-id-token') {
    await next();
    return;
  }
  return requireAuth(c, next);
});

authRouter.post('/google-id-token', zValidator('json', GoogleIdTokenSchema), async (c) => {
  const { id_token, nonce } = c.req.valid('json');
  const supabaseUrl = c.env?.SUPABASE_URL;
  const supabaseKey = c.env?.SUPABASE_ANON_KEY || c.env?.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return c.json(
      { success: false, error: { code: 'AUTH_CONFIG_MISSING', message: 'Auth service unconfigured' } },
      500
    );
  }

  const authClient = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await authClient.auth.signInWithIdToken({
    provider: 'google',
    token: id_token,
    ...(nonce ? { nonce } : {}),
  });

  if (error || !data.session) {
    return c.json(
      {
        success: false,
        error: {
          code: 'GOOGLE_AUTH_FAILED',
          message: error?.message || 'Unable to verify Google token with Supabase',
        },
      },
      401
    );
  }

  return c.json(
    {
      success: true,
      data: {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        },
        user: data.user,
      },
    },
    200
  );
});

authRouter.get('/me', (c) => {
  const user = c.get('user');
  const profile = c.get('profile');

  return c.json(
    {
      success: true,
      data: {
        user,
        profile,
      },
    },
    200
  );
});

authRouter.patch('/me/profile', zValidator('json', ProfileUpdateSchema), async (c) => {
  const user = c.get('user');
  const payload = c.req.valid('json');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const updateFields: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (payload.display_name !== undefined) {
    updateFields.display_name = payload.display_name.trim();
  }

  if (payload.avatar_key !== undefined) {
    updateFields.avatar_key = payload.avatar_key ? payload.avatar_key.trim() : null;
  }

  const { data: updatedProfile, error: updateErr } = await adminClient
    .from('profiles')
    .update(updateFields)
    .eq('id', user.id)
    .select('*')
    .single();

  if (updateErr) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: updatedProfile,
  });
});
