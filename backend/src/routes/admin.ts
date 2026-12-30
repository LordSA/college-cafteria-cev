import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireDeveloper, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import { sendEmail } from '../lib/mailer';
import { getQrExpiryConfig, normalizeQrExpiryConfig } from '../utils/orderExpiry';
import { getAppDownloadConfig, normalizeAppDownloadConfig } from '../utils/appDownloadConfig';
import { getOtaUpdateConfig, normalizeOtaUpdateConfig } from '../utils/otaConfig';
import { getStorageProvider } from '../lib/storage';
import {
  getNotificationAnnouncements,
  getNotificationConfig,
  normalizeAnnouncementsList,
  normalizeNotificationConfig,
} from '../utils/notificationConfig';
import { fetchAllRazorpayPayments } from '../lib/razorpay';
import {
  collectDeveloperAndAdminEmails,
  generateMultiSheetWorkbook,
  readMonthlyArchiveStatus,
  resolveWorkbookTimeframe,
  runMonthEndArchiveAndPurge,
  shiftYearMonth,
} from '../lib/monthlyWorkbook';

const OptionalHttpUrlSchema = z
  .string()
  .max(1000)
  .refine(
    (val) => {
      const trimmed = val.trim();
      if (!trimmed) return true;
      return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/');
    },
    'URL must be empty or start with https://, http://, or /'
  );

const PreviousReleaseSchema = z.object({
  id: z.string().max(80).optional().default(''),
  version: z.string().max(60),
  apk_url: OptionalHttpUrlSchema,
  channel: z.enum(['stable', 'pre_release', 'beta', 'unstable']).default('stable'),
  file_size: z.string().max(40).optional().default(''),
  notes: z.string().max(500).optional().default(''),
});

const AppDownloadConfigSchema = z.object({
  latest_version: z.string().min(1, 'Latest version is required').max(60),
  latest_apk_url: OptionalHttpUrlSchema.optional().default(''),
  latest_channel: z.enum(['stable', 'pre_release', 'beta', 'unstable']).default('stable'),
  latest_size: z.string().max(40).optional().default(''),
  latest_notes: z.string().max(500).optional().default(''),
  notify_update: z.boolean().optional().default(false),
  previous_releases: z.array(PreviousReleaseSchema).max(20).optional().default([]),
  google_play_url: OptionalHttpUrlSchema.optional().default(''),
  app_store_url: OptionalHttpUrlSchema.optional().default(''),
});

const QrExpiryConfigSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(['daily_cutoff', 'duration_hours']),
  cutoff_time: z.string().regex(/^\d{2}:\d{2}$/, 'Cutoff time must be HH:MM').default('22:00'),
  duration_hours: z.number().int().min(1).max(168).default(12),
});

const RoleUpdateSchema = z.object({
  role: z.enum(['developer', 'admin', 'recharge', 'staff', 'printer', 'customer']),
});

const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  display_name: z.string().optional(),
  account_type: z.enum(['student', 'staff_t']).default('student'),
  app_role: z.enum(['developer', 'admin', 'recharge', 'staff', 'printer', 'customer']).default('customer'),
});

const UpdateUserSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  display_name: z.string().optional(),
  account_type: z.enum(['student', 'staff_t']).optional(),
  app_role: z.enum(['developer', 'admin', 'recharge', 'staff', 'printer', 'customer']).optional(),
});

const CreateAdminSchema = z.object({
  user_id: z.string().uuid().optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  display_name: z.string().optional(),
  role: z.enum(['developer', 'admin', 'recharge', 'staff', 'printer']).default('admin'),
});

export const adminRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

adminRouter.use('*', requireAuth);

adminRouter.get('/me', requireRole(['developer', 'admin', 'recharge', 'staff', 'printer']), (c) => {
  const user = c.get('user');
  const profile = c.get('profile');

  return c.json(
    {
      success: true,
      data: {
        admin: user,
        profile,
        message: 'Administrator privileges confirmed',
      },
    },
    200
  );
});

adminRouter.get('/users', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: users, error } = await adminClient
    .from('profiles')
    .select('id, display_name, app_role, account_type, created_at, updated_at')
    .order('created_at', { ascending: false });

  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  let results = users || [];

  if (results.length > 0 && adminClient.auth?.admin?.listUsers) {
    try {
      const { data: userList } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
      if (userList?.users) {
        const emailMap = new Map<string, string>();
        for (const u of userList.users) {
          if (u.id && u.email) {
            emailMap.set(u.id, u.email);
          }
        }
        results = results.map((p: any) => ({
          ...p,
          email: emailMap.get(p.id) || p.email || null,
        }));
      }
    } catch {}
  }

  return c.json({
    success: true,
    data: results,
  });
});

adminRouter.patch(
  '/users/:id/role',
  requireDeveloper,
  zValidator('json', RoleUpdateSchema),
  async (c) => {
    const targetUserId = c.req.param('id');
    const { role } = c.req.valid('json');
    const adminClient = getSupabaseAdminClient(c.env);

    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const { data: userProfile, error: fetchErr } = await adminClient
      .from('profiles')
      .select('id, app_role')
      .eq('id', targetUserId)
      .maybeSingle();

    if (fetchErr || !userProfile) {
      return c.json(
        { success: false, error: { code: 'USER_NOT_FOUND', message: 'Target user not found' } },
        404
      );
    }

    const { data: rpcResult, error: rpcErr } = await adminClient.rpc('set_user_role', {
      p_target_user_id: targetUserId,
      p_role: role,
    });

    if (rpcErr) {
      const { data: updatedDirect, error: updateErr } = await adminClient
        .from('profiles')
        .update({ app_role: role, updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
        .select('id, display_name, app_role')
        .single();

      if (updateErr) {
        return c.json(
          { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
          500
        );
      }

      return c.json({
        success: true,
        data: updatedDirect,
      });
    }

    return c.json({
      success: true,
      data: rpcResult,
    });
  }
);

adminRouter.get('/diagnostics', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const [
    { count: totalUsers },
    { count: totalOrders },
    { count: totalMenuItems },
    { count: totalPayments },
    { count: webhookEventsCount },
  ] = await Promise.all([
    adminClient.from('profiles').select('*', { count: 'exact', head: true }),
    adminClient.from('orders').select('*', { count: 'exact', head: true }),
    adminClient.from('menu_items').select('*', { count: 'exact', head: true }),
    adminClient.from('payments').select('*', { count: 'exact', head: true }),
    adminClient.from('payment_webhook_events').select('*', { count: 'exact', head: true }),
  ]);

  return c.json({
    success: true,
    data: {
      timestamp: new Date().toISOString(),
      counts: {
        users: totalUsers || 0,
        orders: totalOrders || 0,
        menu_items: totalMenuItems || 0,
        payments: totalPayments || 0,
        webhook_events: webhookEventsCount || 0,
      },
      configuration: {
        payment_provider: c.env.PAYMENT_PROVIDER || 'razorpay',
        payment_mode: c.env.PAYMENT_MODE || 'test',
        razorpay_configured: Boolean(c.env.RAZORPAY_KEY_ID && c.env.RAZORPAY_KEY_SECRET),
        webhook_configured: Boolean(c.env.RAZORPAY_WEBHOOK_SECRET),
        smtp_configured: Boolean(
          c.env.SMTP_HOST?.trim() &&
          c.env.SMTP_USER?.trim() &&
          c.env.SMTP_PASS?.trim() &&
          c.env.SMTP_FROM?.trim()
        ),
        smtp_host: c.env.SMTP_HOST?.trim() || null,
        smtp_port: c.env.SMTP_PORT?.trim() || '587',
        developer_email_target: c.env.DEVELOPER_EMAIL?.trim() || c.env.SMTP_USER?.trim() || null,
      },
    },
  });
});

adminRouter.post('/users', requireDeveloper, zValidator('json', CreateUserSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { email, password, display_name, account_type, app_role } = c.req.valid('json');

  const { data: authData, error: authErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      display_name: display_name || email.split('@')[0],
      account_type,
      app_role,
    },
  });

  if (authErr || !authData?.user) {
    return c.json(
      { success: false, error: { code: 'CREATE_FAILED', message: authErr?.message || 'Failed to create user' } },
      400
    );
  }

  const userId = authData.user.id;
  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .upsert({
      id: userId,
      email,
      display_name: display_name || email.split('@')[0],
      account_type,
      app_role,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (profErr) {
    return c.json(
      { success: false, error: { code: 'PROFILE_FAILED', message: profErr.message } },
      500
    );
  }

  return c.json(
    {
      success: true,
      data: profile,
      message: 'User created successfully',
    },
    201
  );
});

adminRouter.patch('/users/:id', requireDeveloper, zValidator('json', UpdateUserSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const targetId = c.req.param('id');
  const payload = c.req.valid('json');

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: existing, error: fetchErr } = await adminClient
    .from('profiles')
    .select('id, app_role, account_type, email')
    .eq('id', targetId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User not found' } },
      404
    );
  }

  if (existing.app_role === 'developer' && payload.app_role && payload.app_role !== 'developer') {
    const { count } = await adminClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('app_role', 'developer');
    if ((count || 0) <= 1) {
      return c.json(
        { success: false, error: { code: 'FORBIDDEN', message: 'Cannot demote the last developer' } },
        400
      );
    }
  }

  const profileUpdate: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (payload.display_name !== undefined) profileUpdate.display_name = payload.display_name.trim();
  if (payload.email !== undefined) profileUpdate.email = payload.email.trim().toLowerCase();
  if (payload.account_type !== undefined) profileUpdate.account_type = payload.account_type;
  if (payload.app_role !== undefined) profileUpdate.app_role = payload.app_role;

  const { data: updatedProfile, error: updateErr } = await adminClient
    .from('profiles')
    .update(profileUpdate)
    .eq('id', targetId)
    .select('*')
    .single();

  if (updateErr) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: updateErr.message } },
      500
    );
  }

  if (adminClient.auth?.admin?.updateUserById) {
    const authUpdate: Record<string, any> = {};
    if (payload.email) {
      authUpdate.email = payload.email.trim().toLowerCase();
      authUpdate.email_confirm = true;
    }
    if (payload.password) {
      authUpdate.password = payload.password;
    }
    if (payload.display_name || payload.account_type || payload.app_role) {
      authUpdate.user_metadata = {
        ...(payload.display_name ? { display_name: payload.display_name.trim() } : {}),
        ...(payload.account_type ? { account_type: payload.account_type } : {}),
        ...(payload.app_role ? { app_role: payload.app_role } : {}),
      };
    }

    if (Object.keys(authUpdate).length > 0) {
      try {
        await adminClient.auth.admin.updateUserById(targetId, authUpdate);
      } catch {}
    }
  }

  return c.json({
    success: true,
    data: updatedProfile,
    message: 'User details updated successfully',
  });
});

adminRouter.delete('/users/:id', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const targetId = c.req.param('id');
  const currentUser = c.get('user');

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  if (targetId === currentUser.id) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Cannot delete your own account' } },
      400
    );
  }

  const { data: targetProfile } = await adminClient
    .from('profiles')
    .select('id, app_role')
    .eq('id', targetId)
    .maybeSingle();

  if (targetProfile?.app_role === 'developer') {
    const { count } = await adminClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('app_role', 'developer');
    if ((count || 0) <= 1) {
      return c.json(
        { success: false, error: { code: 'FORBIDDEN', message: 'Cannot delete the only developer' } },
        400
      );
    }
  }

  if (adminClient.auth?.admin?.deleteUser) {
    try {
      await adminClient.auth.admin.deleteUser(targetId);
    } catch {}
  }

  await adminClient.from('profiles').delete().eq('id', targetId);

  return c.json({
    success: true,
    message: 'User account removed successfully',
  });
});

adminRouter.post('/admins', requireDeveloper, zValidator('json', CreateAdminSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const payload = c.req.valid('json');

  if (payload.user_id) {
    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update({
        app_role: payload.role,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payload.user_id)
      .select('*')
      .single();

    if (updErr || !updated) {
      return c.json(
        { success: false, error: { code: 'ASSIGN_FAILED', message: updErr?.message || 'User not found' } },
        400
      );
    }

    if (adminClient.auth?.admin?.updateUserById) {
      try {
        await adminClient.auth.admin.updateUserById(payload.user_id, {
          user_metadata: { app_role: payload.role },
        });
      } catch {}
    }

    return c.json({
      success: true,
      data: updated,
      message: `Assigned ${payload.role.toUpperCase()} authority to user`,
    });
  }

  if (!payload.email || !payload.password) {
    return c.json(
      { success: false, error: { code: 'VALIDATION_ERROR', message: 'Email and password required for new admin' } },
      400
    );
  }

  const { data: authData, error: authErr } = await adminClient.auth.admin.createUser({
    email: payload.email,
    password: payload.password,
    email_confirm: true,
    user_metadata: {
      display_name: payload.display_name || payload.email.split('@')[0],
      app_role: payload.role,
      account_type: 'staff_t',
    },
  });

  if (authErr || !authData?.user) {
    return c.json(
      { success: false, error: { code: 'CREATE_FAILED', message: authErr?.message || 'Failed to create admin user' } },
      400
    );
  }

  const { data: newProfile, error: pErr } = await adminClient
    .from('profiles')
    .upsert({
      id: authData.user.id,
      email: payload.email,
      display_name: payload.display_name || payload.email.split('@')[0],
      app_role: payload.role,
      account_type: 'staff_t',
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (pErr) {
    return c.json(
      { success: false, error: { code: 'PROFILE_ERROR', message: pErr.message } },
      500
    );
  }

  return c.json(
    {
      success: true,
      data: newProfile,
      message: `Created new ${payload.role.toUpperCase()} admin successfully`,
    },
    201
  );
});

adminRouter.get('/system/health', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const startTime = Date.now();

  let dbOk = false;
  let dbLatency = 0;
  if (adminClient) {
    const t0 = Date.now();
    const { error } = await adminClient.from('profiles').select('id').limit(1);
    dbLatency = Date.now() - t0;
    dbOk = !error;
  }

  let rzpOk = false;
  let rzpLatency = 0;
  let rzpStatus = 'unconfigured';
  if (c.env.RAZORPAY_KEY_ID && c.env.RAZORPAY_KEY_SECRET) {
    const t0 = Date.now();
    try {
      const basic = btoa(`${c.env.RAZORPAY_KEY_ID}:${c.env.RAZORPAY_KEY_SECRET}`);
      const res = await fetch('https://api.razorpay.com/v1/payments?count=1', {
        headers: { Authorization: `Basic ${basic}` },
      });
      rzpLatency = Date.now() - t0;
      rzpOk = res.ok;
      rzpStatus = res.ok ? 'connected' : `HTTP ${res.status}`;
    } catch (e: any) {
      rzpLatency = Date.now() - t0;
      rzpStatus = e.message;
    }
  }

  const smtpConfigured = Boolean(c.env.SMTP_HOST && c.env.SMTP_USER && c.env.SMTP_PASS);

  return c.json({
    success: true,
    data: {
      timestamp: new Date().toISOString(),
      total_response_time_ms: Date.now() - startTime,
      services: {
        api_root: { status: 'healthy', latency_ms: 1 },
        database: { status: dbOk ? 'healthy' : 'unreachable', latency_ms: dbLatency },
        razorpay_gateway: {
          status: rzpOk ? 'healthy' : c.env.RAZORPAY_KEY_ID ? 'degraded' : 'unconfigured',
          configured: Boolean(c.env.RAZORPAY_KEY_ID),
          message: rzpStatus,
          latency_ms: rzpLatency,
        },
        storage_provider: {
          provider: (c.env.STORAGE_PROVIDER || 'r2').toLowerCase(),
          bucket: c.env.R2_BUCKET_NAME || null,
          public_url: c.env.R2_PUBLIC_URL || null,
          status:
            c.env.R2_ACCOUNT_ID &&
            c.env.R2_ACCESS_KEY_ID &&
            c.env.R2_SECRET_ACCESS_KEY &&
            c.env.R2_BUCKET_NAME
              ? 'configured'
              : 'unconfigured',
        },
        smtp_mailer: {
          configured: smtpConfigured,
          host: c.env.SMTP_HOST || null,
          port: c.env.SMTP_PORT || '587',
          user: c.env.SMTP_USER || null,
          from: c.env.SMTP_FROM || c.env.SMTP_USER || null,
          developer_email: c.env.DEVELOPER_EMAIL || c.env.SMTP_USER || null,
          status: smtpConfigured ? 'ready' : 'unconfigured',
        },
      },
      env: {
        environment: c.env.ENVIRONMENT || 'development',
        payment_mode: c.env.PAYMENT_MODE || 'test',
        payment_provider: c.env.PAYMENT_PROVIDER || 'razorpay',
      },
    },
  });
});

adminRouter.get('/system/payments', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const search = c.req.query('search')?.trim().toLowerCase() || '';

  let razorpayPayments: any[] = [];
  let rzpError: string | null = null;

  if (c.env.RAZORPAY_KEY_ID && c.env.RAZORPAY_KEY_SECRET) {
    try {
      const rzpRes = await fetchAllRazorpayPayments(c.env, { maxRecords: 300 });
      razorpayPayments = rzpRes.items || [];
    } catch (e: any) {
      rzpError = e?.message || 'Failed to fetch Razorpay payments';
    }
  } else {
    rzpError = 'Razorpay credentials not set';
  }

  let dbPayments: any[] = [];
  let webhooks: any[] = [];

  if (adminClient) {
    const [pRes, wRes] = await Promise.all([
      adminClient
        .from('payments')
        .select('*, orders(order_number, total, customer_id, payment_method, payment_status, order_stage, profiles(display_name, email))')
        .order('created_at', { ascending: false })
        .limit(200),
      adminClient
        .from('payment_webhook_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    dbPayments = (pRes.data || []).map((row: any) => {
      const ord = Array.isArray(row.orders) ? row.orders[0] : row.orders;
      const prof = ord?.profiles ? (Array.isArray(ord.profiles) ? ord.profiles[0] : ord.profiles) : null;
      return {
        ...row,
        order_number: ord?.order_number || null,
        customer_name: prof?.display_name || null,
        customer_email: prof?.email || null,
        order_stage: ord?.order_stage || null,
      };
    });
    webhooks = wRes.data || [];
  }

  if (search) {
    razorpayPayments = razorpayPayments.filter((p: any) =>
      [
        p.id,
        p.order_id,
        p.email,
        p.contact,
        p.vpa,
        p.method,
        p.status,
        p.notes?.order_number,
        p.notes?.customer_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search))
    );

    dbPayments = dbPayments.filter((p: any) =>
      [
        p.id,
        p.order_number,
        p.customer_name,
        p.customer_email,
        p.razorpay_payment_id,
        p.razorpay_order_id,
        p.payment_method,
        p.status,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search))
    );

    webhooks = webhooks.filter((w: any) =>
      [w.id, w.event_id, w.event_type, w.razorpay_payment_id, w.razorpay_order_id, w.status]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search))
    );
  }

  const rzpCapturedTotalPaise = razorpayPayments
    .filter((p: any) => p.status === 'captured')
    .reduce((sum: number, p: any) => sum + Math.max(0, Number(p.amount || 0) - Number(p.amount_refunded || 0)), 0);

  return c.json({
    success: true,
    data: {
      razorpay_gateway_payments: razorpayPayments,
      razorpay_captured_total_paise: rzpCapturedTotalPaise,
      razorpay_error: rzpError,
      database_payments: dbPayments,
      webhook_events: webhooks,
    },
  });
});

adminRouter.post('/system/test-email', requireDeveloper, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const to = body.to || c.env.DEVELOPER_EMAIL || c.env.SMTP_USER;

  if (!to) {
    return c.json(
      { success: false, error: { code: 'VALIDATION_ERROR', message: 'Target email address required' } },
      400
    );
  }

  const result = await sendEmail(c.env, {
    to,
    subject: '[Cafteria CEV] SMTP Diagnostic Verification Test',
    text: `This is a diagnostic verification email from Cafteria CEV Developer Portal.\nTimestamp: ${new Date().toISOString()}\nHost: ${c.env.SMTP_HOST}\nPort: ${c.env.SMTP_PORT || '587'}`,
    html: `
      <div style="font-family: sans-serif; padding: 20px; border: 1px solid #eeeeee; border-radius: 12px;">
        <h2 style="color: #F47721;">SMTP Diagnostic Verification Test</h2>
        <p>This email confirms that the Cafteria SMTP mail delivery pipeline is working correctly.</p>
        <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
        <p><strong>SMTP Host:</strong> ${c.env.SMTP_HOST}</p>
        <p><strong>SMTP Port:</strong> ${c.env.SMTP_PORT || '587'}</p>
      </div>
    `,
  });

  return c.json({
    success: result.success,
    data: result,
    message: result.success
      ? `Test email dispatched to ${to}`
      : `Test email dispatch failed: ${result.error}`,
  });
});

const CustomEmailSchema = z.object({
  to: z.string().trim().min(3, 'Recipient email is required').max(1000),
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  message: z.string().trim().min(1, 'Message body is required').max(50000),
  is_html: z.boolean().optional().default(false),
});

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

adminRouter.post(
  '/system/send-custom-email',
  requireDeveloper,
  zValidator('json', CustomEmailSchema),
  async (c) => {
    const { to, subject, message, is_html } = c.req.valid('json');
    const htmlBody = is_html
      ? message
      : `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5e4; border-radius: 16px; background-color: #ffffff; color: #1c1917; font-size: 14px; line-height: 1.65;">${escapeHtmlText(message).replace(/\r?\n/g, '<br />')}</div>`;

    const plainText = is_html
      ? message.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || subject
      : message;

    const result = await sendEmail(c.env, {
      to,
      subject,
      text: plainText,
      html: htmlBody,
    });

    if (!result.success) {
      return c.json(
        {
          success: false,
          error: { code: 'EMAIL_SEND_FAILED', message: result.error || 'Failed to send custom email' },
        },
        502
      );
    }

    return c.json({
      success: true,
      data: result,
      message: `Email sent to ${to}`,
    });
  }
);

adminRouter.get('/system/qr-expiry', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const config = await getQrExpiryConfig(adminClient);
  return c.json({
    success: true,
    data: config,
  });
});

adminRouter.patch('/system/qr-expiry', requireDeveloper, zValidator('json', QrExpiryConfigSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const payload = c.req.valid('json');
  const nextConfig = normalizeQrExpiryConfig(payload);

  const { error } = await adminClient
    .from('store_settings')
    .upsert({
      key: 'qr_expiry_config',
      value: nextConfig,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    });

  if (error) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: nextConfig,
    message: 'QR expiration configuration updated',
  });
});

adminRouter.get('/system/download-config', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const config = await getAppDownloadConfig(adminClient);
  return c.json({
    success: true,
    data: config,
  });
});

adminRouter.patch('/system/download-config', requireDeveloper, zValidator('json', AppDownloadConfigSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const payload = c.req.valid('json');
  const now = new Date().toISOString();
  const nextConfig = normalizeAppDownloadConfig({
    ...payload,
    updated_at: now,
  });

  const { error } = await adminClient
    .from('store_settings')
    .upsert({
      key: 'app_download_config',
      value: nextConfig,
      updated_at: now,
      updated_by: user.id,
    });

  if (error) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: nextConfig,
    message: 'App download configuration updated',
  });
});

const OtaBundleEntrySchema = z.object({
  id: z.string().max(80).optional().default(''),
  ota_version: z.string().max(60),
  bundle_url: OptionalHttpUrlSchema,
  sha256: z.string().max(128).optional().default(''),
  size_bytes: z.number().int().min(0).optional().default(0),
  min_native_version: z.string().max(40).optional().default('1.0.0'),
  notes: z.string().max(500).optional().default(''),
  published_at: z.string().max(80).optional().default(''),
});

const OtaUpdateConfigSchema = z.object({
  enabled: z.boolean(),
  ota_version: z.string().min(1, 'OTA version is required').max(60),
  bundle_url: OptionalHttpUrlSchema.optional().default(''),
  sha256: z.string().max(128).optional().default(''),
  size_bytes: z.number().int().min(0).optional().default(0),
  min_native_version: z.string().max(40).optional().default('1.0.0'),
  apply_mode: z.enum(['next_launch', 'prompt_reload']).optional().default('next_launch'),
  notes: z.string().max(500).optional().default(''),
  previous_bundles: z.array(OtaBundleEntrySchema).max(15).optional().default([]),
});

adminRouter.get('/system/ota-config', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const config = await getOtaUpdateConfig(adminClient);
  return c.json({
    success: true,
    data: config,
  });
});

function extractOtaObjectKey(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const idx = trimmed.indexOf('ota/customer/');
  if (idx === -1) return null;
  const clean = trimmed.slice(idx).split('?')[0]?.split('#')[0] || '';
  if (!clean.startsWith('ota/customer/') || !clean.endsWith('.zip') || clean.includes('..')) {
    return null;
  }
  return clean;
}

adminRouter.patch(
  '/system/ota-config',
  requireDeveloper,
  zValidator('json', OtaUpdateConfigSchema),
  async (c) => {
    const adminClient = getSupabaseAdminClient(c.env);
    const user = c.get('user');
    if (!adminClient) {
      return c.json(
        { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
        500
      );
    }

    const payload = c.req.valid('json');
    if (payload.enabled && (!payload.bundle_url.trim() || !/^[a-fA-F0-9]{64}$/.test(payload.sha256.trim()))) {
      return c.json(
        {
          success: false,
          error: {
            code: 'INVALID_OTA_BUNDLE',
            message: 'Enabling OTA requires a valid bundle URL and 64-character SHA-256 checksum.',
          },
        },
        400
      );
    }

    const prevConfig = await getOtaUpdateConfig(adminClient);

    const now = new Date().toISOString();
    const nextConfig = normalizeOtaUpdateConfig({
      ...payload,
      updated_at: now,
    });

    const { error } = await adminClient
      .from('store_settings')
      .upsert({
        key: 'ota_update_config',
        value: nextConfig,
        updated_at: now,
        updated_by: user.id,
      });

    if (error) {
      return c.json(
        { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
        500
      );
    }

    const prevKeys = new Set<string>();
    const nextKeys = new Set<string>();

    const prevActiveKey = extractOtaObjectKey(prevConfig.bundle_url);
    if (prevActiveKey) prevKeys.add(prevActiveKey);
    for (const item of prevConfig.previous_bundles) {
      const k = extractOtaObjectKey(item.bundle_url);
      if (k) prevKeys.add(k);
    }

    const nextActiveKey = extractOtaObjectKey(nextConfig.bundle_url);
    if (nextActiveKey) nextKeys.add(nextActiveKey);
    for (const item of nextConfig.previous_bundles) {
      const k = extractOtaObjectKey(item.bundle_url);
      if (k) nextKeys.add(k);
    }

    const keysToDelete = Array.from(prevKeys).filter((k) => !nextKeys.has(k));
    let removedR2Count = 0;
    if (keysToDelete.length > 0) {
      try {
        const provider = getStorageProvider(c.env);
        const bucket = c.env.R2_BUCKET_NAME || 'cafeteriacev';
        const results = await Promise.allSettled(
          keysToDelete.map((key) => provider.deleteObject(bucket, key))
        );
        removedR2Count = results.filter((r) => r.status === 'fulfilled' && r.value).length;
      } catch {}
    }

    return c.json({
      success: true,
      data: nextConfig,
      removed_r2_keys_count: removedR2Count,
      message:
        removedR2Count > 0
          ? `OTA update configuration saved and ${removedR2Count} old R2 bundle(s) deleted`
          : 'OTA update configuration saved',
    });
  }
);

adminRouter.post('/system/ota-upload', requireDeveloper, async (c) => {
  try {
    const formData = await c.req.formData();
    const fileEntry = formData.get('file');
    const rawVersion = String(formData.get('ota_version') || '1.0.0').trim();

    if (!fileEntry || typeof fileEntry === 'string') {
      return c.json(
        { success: false, error: { code: 'MISSING_FILE', message: 'A .zip web bundle file is required' } },
        400
      );
    }

    const file = fileEntry as unknown as {
      size: number;
      type?: string;
      name?: string;
      arrayBuffer: () => Promise<ArrayBuffer>;
    };

    const maxBytes = 50 * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      return c.json(
        { success: false, error: { code: 'INVALID_BUNDLE_SIZE', message: 'OTA bundle must be between 1 byte and 50 MB' } },
        400
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const hasZipSignature =
      bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    if (!hasZipSignature) {
      return c.json(
        { success: false, error: { code: 'INVALID_ZIP_FILE', message: 'Uploaded file must be a valid PKZIP archive' } },
        400
      );
    }

    const digestBuffer = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = Array.from(new Uint8Array(digestBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const safeVersion = rawVersion.replace(/[^a-zA-Z0-9._-]/g, '_') || '1.0.0';
    const objectKey = `ota/customer/${safeVersion}-${sha256.slice(0, 12)}.zip`;

    const provider = getStorageProvider(c.env);
    if (!provider.putObject) {
      return c.json(
        { success: false, error: { code: 'UNSUPPORTED', message: 'Storage provider cannot store OTA bundles' } },
        500
      );
    }

    const uploaded = await provider.putObject({
      objectKey,
      body: bytes,
      contentType: 'application/zip',
      cacheControl: 'public, max-age=31536000, immutable',
    });

    if (!uploaded) {
      return c.json(
        { success: false, error: { code: 'UPLOAD_FAILED', message: 'Failed to upload OTA bundle to R2' } },
        500
      );
    }

    const publicBase = (c.env.R2_PUBLIC_URL || '').replace(/\/+$/, '');
    const bundleUrl = publicBase
      ? `${publicBase}/${objectKey}`
      : `/api/v1/store-status/ota-bundle/${objectKey}`;

    return c.json({
      success: true,
      data: {
        object_key: objectKey,
        bundle_url: bundleUrl,
        sha256,
        size_bytes: bytes.length,
        ota_version: rawVersion,
      },
    });
  } catch (err: any) {
    return c.json(
      { success: false, error: { code: 'UPLOAD_FAILED', message: err?.message || 'OTA bundle upload failed' } },
      500
    );
  }
});

const NotificationConfigSchema = z.object({
  enabled: z.boolean().default(true),
  android_push_enabled: z.boolean().default(true),
  poll_interval_seconds: z.number().int().min(10).max(300).default(20),
  types: z.object({
    order_updates: z.boolean().default(true),
    canteen_status: z.boolean().default(true),
    app_updates: z.boolean().default(true),
    pay_later_dues: z.boolean().default(true),
    announcements: z.boolean().default(true),
  }),
});

const AnnouncementCreateSchema = z.object({
  title: z.string().min(2).max(120),
  message: z.string().min(2).max(600),
  severity: z.enum(['info', 'offer', 'urgent']).default('info'),
});

adminRouter.get('/system/notification-config', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const [config, announcements] = await Promise.all([
    getNotificationConfig(adminClient),
    getNotificationAnnouncements(adminClient),
  ]);

  return c.json({
    success: true,
    data: {
      config,
      announcements,
    },
  });
});

adminRouter.patch('/system/notification-config', requireDeveloper, zValidator('json', NotificationConfigSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const payload = c.req.valid('json');
  const now = new Date().toISOString();
  const nextConfig = normalizeNotificationConfig({
    ...payload,
    updated_at: now,
  });

  const { error } = await adminClient
    .from('store_settings')
    .upsert({
      key: 'app_notification_config',
      value: nextConfig,
      updated_at: now,
      updated_by: user.id,
    });

  if (error) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: nextConfig,
    message: 'Customer notification settings updated',
  });
});

adminRouter.post('/system/notifications/announcements', requireDeveloper, zValidator('json', AnnouncementCreateSchema), async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const payload = c.req.valid('json');
  const current = await getNotificationAnnouncements(adminClient);
  const now = new Date().toISOString();

  const nextEntry = {
    id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: payload.title.trim(),
    message: payload.message.trim(),
    severity: payload.severity,
    active: true,
    created_at: now,
    created_by: user.email || user.id,
  };

  const nextList = normalizeAnnouncementsList([nextEntry, ...current]);

  const { error } = await adminClient
    .from('store_settings')
    .upsert({
      key: 'app_notification_announcements',
      value: nextList,
      updated_at: now,
      updated_by: user.id,
    });

  if (error) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: {
      created: nextEntry,
      announcements: nextList,
    },
    message: 'Announcement published to customer app',
  });
});

adminRouter.delete('/system/notifications/announcements/:id', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  const targetId = c.req.param('id');
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const current = await getNotificationAnnouncements(adminClient);
  const nextList = current.filter((item) => item.id !== targetId);
  const now = new Date().toISOString();

  const { error } = await adminClient
    .from('store_settings')
    .upsert({
      key: 'app_notification_announcements',
      value: nextList,
      updated_at: now,
      updated_by: user.id,
    });

  if (error) {
    return c.json(
      { success: false, error: { code: 'UPDATE_FAILED', message: error.message } },
      500
    );
  }

  return c.json({
    success: true,
    data: nextList,
    message: 'Announcement removed',
  });
});

adminRouter.get('/system/payments-workbook', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const timeframe = resolveWorkbookTimeframe({
    mode: c.req.query('mode'),
    date: c.req.query('date'),
    month: c.req.query('month'),
    from: c.req.query('from'),
    to: c.req.query('to'),
  });

  if (!timeframe) {
    return c.json(
      {
        success: false,
        error: {
          code: 'INVALID_TIMEFRAME',
          message: 'Provide valid mode (day, month, week, range, all) and matching YYYY-MM-DD / YYYY-MM dates.',
        },
      },
      400
    );
  }

  try {
    const generated = await generateMultiSheetWorkbook({
      adminClient,
      startDate: timeframe.startDate,
      endDate: timeframe.endDate,
      periodLabel: timeframe.periodLabel,
      fileSlug: timeframe.fileSlug,
    });

    const binary = new Uint8Array(generated.buffer).buffer;
    return new Response(binary, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${generated.filename}"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: {
          code: 'WORKBOOK_EXPORT_FAILED',
          message: err?.message || 'Failed to generate multi-sheet workbook',
        },
      },
      500
    );
  }
});

adminRouter.get('/system/monthly-archive-status', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const istYear = istNow.getUTCFullYear();
  const istMonth = istNow.getUTCMonth() + 1;
  const ended = shiftYearMonth(istYear, istMonth, -1);
  const previousOfEnded = shiftYearMonth(istYear, istMonth, -2);

  const [status, recipients] = await Promise.all([
    readMonthlyArchiveStatus(adminClient),
    collectDeveloperAndAdminEmails(adminClient, c.env),
  ]);

  return c.json({
    success: true,
    data: {
      status,
      next_ended_month_key: ended.monthKey,
      next_purge_month_key: previousOfEnded.monthKey,
      recipients,
    },
  });
});

adminRouter.post('/system/monthly-archive-run', requireDeveloper, async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  let force = false;
  try {
    const body = await c.req.json();
    force = Boolean(body?.force);
  } catch {}

  const result = await runMonthEndArchiveAndPurge({
    adminClient,
    env: c.env,
    force,
  });

  if (result.error) {
    return c.json(
      { success: false, error: { code: 'MONTHLY_ARCHIVE_FAILED', message: result.error }, data: result },
      500
    );
  }

  return c.json({
    success: true,
    data: result,
  });
});
