import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, AuthContextVariables } from '../types/env';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSupabaseAdminClient } from '../lib/supabase';
import { verifyWalletQrToken } from '../lib/walletQr';
import {
  WALLET_POLICY,
  creditWalletAtomic,
  getOrCreateWalletBalance,
} from '../lib/walletLedger';

const VerifyStoreQrSchema = z.object({
  qr_token: z.string().min(8, 'Student Store QR token is required').max(500),
});

const StoreCashRechargeSchema = z.object({
  qr_token: z.string().min(8, 'Student Store QR token is required').max(500),
  amount_paise: z
    .number()
    .int('Recharge amount must be a whole integer in paise')
    .min(
      WALLET_POLICY.MIN_STORE_RECHARGE_PAISE,
      `Minimum store cash recharge is ₹${(WALLET_POLICY.MIN_STORE_RECHARGE_PAISE / 100).toFixed(0)}`
    )
    .max(
      WALLET_POLICY.MAX_STORE_RECHARGE_PAISE,
      `Maximum single recharge is ₹${(WALLET_POLICY.MAX_STORE_RECHARGE_PAISE / 100).toFixed(0)}`
    ),
  note: z.string().max(240).optional().nullable(),
});

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstDayBounds(dateParam: string): { startIso: string; endIso: string } | null {
  const trimmed = dateParam.trim().toLowerCase();
  let year: number;
  let monthIdx: number;
  let day: number;

  if (trimmed === 'today') {
    const nowIst = new Date(Date.now() + IST_OFFSET_MS);
    year = nowIst.getUTCFullYear();
    monthIdx = nowIst.getUTCMonth();
    day = nowIst.getUTCDate();
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) return null;
    year = Number(match[1]);
    monthIdx = Number(match[2]) - 1;
    day = Number(match[3]);
  }

  const startMs = Date.UTC(year, monthIdx, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000 - 1;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export const adminWalletRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

adminWalletRouter.use('*', requireAuth);
adminWalletRouter.use('*', requireRole(['developer', 'admin', 'recharge']));

adminWalletRouter.post('/verify-store-qr', zValidator('json', VerifyStoreQrSchema), async (c) => {
  const { qr_token } = c.req.valid('json');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const verified = await verifyWalletQrToken({
    rawToken: qr_token,
    expectedMode: 'store',
    env: c.env,
  });

  if (!verified.ok) {
    return c.json(
      { success: false, error: { code: verified.code, message: verified.message } },
      verified.status as 400
    );
  }

  const { data: studentProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, display_name, email, phone, account_type, avatar_key, app_role')
    .eq('id', verified.userId)
    .maybeSingle();

  if (profErr || !studentProfile) {
    return c.json(
      { success: false, error: { code: 'STUDENT_NOT_FOUND', message: 'Student profile not found' } },
      404
    );
  }

  try {
    const wallet = await getOrCreateWalletBalance(adminClient, studentProfile.id);
    const { data: recentTx } = await adminClient
      .from('wallet_transactions')
      .select('id, entry_type, direction, amount_paise, balance_after_paise, source_channel, reference_code, note, created_at')
      .eq('wallet_user_id', studentProfile.id)
      .order('created_at', { ascending: false })
      .limit(6);

    return c.json({
      success: true,
      data: {
        qr_token: verified.normalizedToken,
        expires_at: new Date(verified.expiresAt * 1000).toISOString(),
        student: {
          id: studentProfile.id,
          display_name:
            studentProfile.display_name ||
            (studentProfile.email ? studentProfile.email.split('@')[0] : 'Student'),
          email: studentProfile.email || null,
          phone: studentProfile.phone || null,
          account_type: studentProfile.account_type || 'student',
          avatar_key: studentProfile.avatar_key || null,
          balance_paise: wallet.balance_paise,
        },
        recent_transactions: recentTx || [],
      },
    });
  } catch (err: any) {
    return c.json(
      { success: false, error: { code: 'WALLET_LOOKUP_FAILED', message: err?.message || 'Failed to inspect student wallet' } },
      500
    );
  }
});

adminWalletRouter.post('/recharge', zValidator('json', StoreCashRechargeSchema), async (c) => {
  const operator = c.get('user');
  const operatorProfile = c.get('profile');
  const { qr_token, amount_paise, note } = c.req.valid('json');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const verified = await verifyWalletQrToken({
    rawToken: qr_token,
    expectedMode: 'store',
    env: c.env,
  });

  if (!verified.ok) {
    return c.json(
      { success: false, error: { code: verified.code, message: verified.message } },
      verified.status as 400
    );
  }

  const { data: studentProfile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, display_name, email, phone, account_type')
    .eq('id', verified.userId)
    .maybeSingle();

  if (profErr || !studentProfile) {
    return c.json(
      { success: false, error: { code: 'STUDENT_NOT_FOUND', message: 'Student profile not found' } },
      404
    );
  }

  const dateTag = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const referenceCode = `CASH-${dateTag}-${randomSuffix}`;
  const operatorName = operatorProfile?.display_name || operator.email || 'Operator';

  try {
    const result = await creditWalletAtomic(adminClient, {
      targetUserId: studentProfile.id,
      amountPaise: amount_paise,
      entryType: 'topup_store_cash',
      sourceChannel: 'store_cash',
      actorUserId: operator.id,
      referenceCode,
      note: note?.trim() || `Offline cash recharge by ${operatorName}`,
      metadata: {
        operator_role: operatorProfile?.app_role || 'recharge',
        operator_name: operatorName,
      },
    });

    return c.json(
      {
        success: true,
        data: {
          student: {
            id: studentProfile.id,
            display_name:
              studentProfile.display_name ||
              (studentProfile.email ? studentProfile.email.split('@')[0] : 'Student'),
            email: studentProfile.email || null,
            account_type: studentProfile.account_type || 'student',
            balance_paise: result.balancePaise,
          },
          balance_paise: result.balancePaise,
          transaction: result.transaction,
          reference_code: referenceCode,
        },
      },
      201
    );
  } catch (err: any) {
    return c.json(
      { success: false, error: { code: 'RECHARGE_FAILED', message: err?.message || 'Failed to credit wallet' } },
      500
    );
  }
});

adminWalletRouter.get('/recharges', async (c) => {
  const adminClient = getSupabaseAdminClient(c.env);
  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const dateParam = c.req.query('date') || 'today';
  const sourceParam = c.req.query('source') || 'all';
  const search = c.req.query('search')?.trim().toLowerCase() || '';
  const limit = Math.min(200, Math.max(1, parseInt(c.req.query('limit') || '100', 10) || 100));

  let query = adminClient
    .from('wallet_transactions')
    .select('*')
    .in('entry_type', ['topup_store_cash', 'topup_friend_razorpay', 'topup_self_razorpay'])
    .order('created_at', { ascending: false })
    .limit(limit);

  if (sourceParam === 'store_cash') {
    query = query.eq('entry_type', 'topup_store_cash');
  } else if (sourceParam === 'online') {
    query = query.in('entry_type', ['topup_friend_razorpay', 'topup_self_razorpay']);
  }

  if (dateParam !== 'all') {
    const bounds = getIstDayBounds(dateParam);
    if (!bounds) {
      return c.json(
        { success: false, error: { code: 'INVALID_DATE', message: 'Expected date as "today", "all", or YYYY-MM-DD' } },
        400
      );
    }
    query = query.gte('created_at', bounds.startIso).lte('created_at', bounds.endIso);
  }

  const { data: rows, error } = await query;
  if (error) {
    return c.json(
      { success: false, error: { code: 'QUERY_FAILED', message: error.message } },
      500
    );
  }

  const userIds = Array.from(
    new Set(
      (rows || []).flatMap((r: any) => [r.wallet_user_id, r.actor_user_id]).filter(Boolean)
    )
  );
  const profileMap = new Map<string, { display_name?: string; email?: string; app_role?: string }>();
  if (userIds.length > 0) {
    try {
      const { data: profiles } = await adminClient
        .from('profiles')
        .select('id, display_name, email, app_role')
        .in('id', userIds);
      for (const p of profiles || []) {
        profileMap.set(p.id, p);
      }
    } catch {}
  }

  const enriched = (rows || [])
    .map((r: any) => {
      const targetProf = profileMap.get(r.wallet_user_id);
      const actorProf = r.actor_user_id ? profileMap.get(r.actor_user_id) : null;
      const studentName =
        targetProf?.display_name || (targetProf?.email ? targetProf.email.split('@')[0] : 'Student');
      const actorName =
        actorProf?.display_name || (actorProf?.email ? actorProf.email.split('@')[0] : 'System');
      return {
        ...r,
        student_name: studentName,
        student_email: targetProf?.email || null,
        actor_name: actorName,
      };
    })
    .filter((r: any) => {
      if (!search) return true;
      return [
        r.student_name,
        r.student_email,
        r.actor_name,
        r.reference_code,
        r.razorpay_payment_id,
        r.note,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search));
    });

  const storeCashTotalPaise = enriched
    .filter((r: any) => r.entry_type === 'topup_store_cash')
    .reduce((sum: number, r: any) => sum + Number(r.amount_paise || 0), 0);

  const onlineTopupTotalPaise = enriched
    .filter((r: any) => r.entry_type !== 'topup_store_cash')
    .reduce((sum: number, r: any) => sum + Number(r.amount_paise || 0), 0);

  return c.json({
    success: true,
    data: {
      date: dateParam,
      count: enriched.length,
      store_cash_total_paise: storeCashTotalPaise,
      online_topup_total_paise: onlineTopupTotalPaise,
      total_intake_paise: storeCashTotalPaise + onlineTopupTotalPaise,
      items: enriched,
    },
  });
});
