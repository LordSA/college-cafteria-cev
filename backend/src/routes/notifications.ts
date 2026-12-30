import { Hono } from 'hono';
import type { Env, AuthContextVariables } from '../types/env';
import { getSupabaseAdminClient } from '../lib/supabase';
import { requireAuth } from '../middleware/auth';
import { getAppDownloadConfig } from '../utils/appDownloadConfig';
import { compareSemverCore } from '../utils/otaConfig';
import {
  DEFAULT_NOTIFICATION_CONFIG,
  getNotificationAnnouncements,
  getNotificationConfig,
} from '../utils/notificationConfig';

export const notificationsRouter = new Hono<{
  Bindings: Env;
  Variables: AuthContextVariables;
}>();

notificationsRouter.use('*', requireAuth);

export interface CustomerFeedNotification {
  id: string;
  category: 'order_updates' | 'canteen_status' | 'app_updates' | 'pay_later_dues' | 'announcements';
  title: string;
  message: string;
  severity: 'info' | 'offer' | 'urgent';
  route: string;
  created_at: string;
}

notificationsRouter.get('/feed', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const adminClient = getSupabaseAdminClient(c.env);

  if (!adminClient) {
    return c.json({
      success: true,
      data: {
        config: DEFAULT_NOTIFICATION_CONFIG,
        items: [],
      },
    });
  }

  const authUser = c.get('user');
  const authProfile = c.get('profile');
  const userId: string | null = authUser?.id || null;
  const accountType: string | null = authProfile?.account_type || null;

  const config = await getNotificationConfig(adminClient);
  if (!config.enabled) {
    return c.json({
      success: true,
      data: {
        config,
        items: [],
      },
    });
  }

  const items: CustomerFeedNotification[] = [];

  if (config.types.announcements) {
    const announcements = await getNotificationAnnouncements(adminClient);
    for (const ann of announcements) {
      if (!ann.active) continue;
      items.push({
        id: `ann:${ann.id}`,
        category: 'announcements',
        title: ann.title,
        message: ann.message,
        severity: ann.severity,
        route: '/',
        created_at: ann.created_at,
      });
    }
  }

  if (config.types.canteen_status) {
    try {
      const { data: statusRow } = await adminClient
        .from('store_settings')
        .select('value, updated_at')
        .eq('key', 'canteen_status')
        .maybeSingle();

      if (statusRow?.value && typeof statusRow.value === 'object') {
        const val = statusRow.value as Record<string, any>;
        const isOpen = val.is_open !== undefined ? Boolean(val.is_open) : true;
        const msg =
          typeof val.message === 'string' && val.message.trim()
            ? val.message.trim()
            : isOpen
              ? 'Canteen is open for orders.'
              : 'Canteen is currently closed.';
        const stamp = String(statusRow.updated_at || new Date().toISOString());
        items.push({
          id: `status:${isOpen ? 'open' : 'closed'}:${stamp.slice(0, 16)}`,
          category: 'canteen_status',
          title: isOpen ? 'Cafeteria CEV is Open' : 'Cafeteria CEV is Closed',
          message: msg,
          severity: isOpen ? 'info' : 'urgent',
          route: '/',
          created_at: stamp,
        });
      }
    } catch {}
  }

  if (config.types.app_updates) {
    try {
      const appVersion = (c.req.query('app_version') || c.req.query('native_version') || '').trim();
      const dlConfig = await getAppDownloadConfig(adminClient);
      const isOutdated = !appVersion || compareSemverCore(appVersion, dlConfig.latest_version) < 0;
      if (
        isOutdated &&
        dlConfig.notify_update &&
        (dlConfig.latest_apk_url?.trim() || dlConfig.google_play_url?.trim())
      ) {
        items.push({
          id: `apk:${dlConfig.latest_version}:${dlConfig.updated_at || ''}`,
          category: 'app_updates',
          title: `App Update v${dlConfig.latest_version} Available`,
          message:
            dlConfig.latest_notes?.trim() ||
            `Tap to update Cafeteria CEV to v${dlConfig.latest_version}.`,
          severity: 'offer',
          route: '/download',
          created_at: dlConfig.updated_at || new Date().toISOString(),
        });
      }
    } catch {}
  }

  if (userId && config.types.order_updates) {
    try {
      const istOffsetMs = 5.5 * 60 * 60 * 1000;
      const nowIst = new Date(Date.now() + istOffsetMs);
      const todayMidnightUtc = new Date(
        Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 0, 0, 0) - istOffsetMs
      );

      const { data: userOrders } = await adminClient
        .from('orders')
        .select('id, order_number, order_stage, order_status, payment_status, payment_method, total, updated_at, created_at')
        .eq('customer_id', userId)
        .gte('created_at', todayMidnightUtc.toISOString())
        .order('updated_at', { ascending: false })
        .limit(15);

      for (const ord of userOrders || []) {
        const isValid = ord.payment_status === 'paid' || ord.payment_method === 'pay_later';
        if (!isValid) continue;
        const stage =
          ord.order_stage === 'COLLECTED' || ord.order_status === 'COLLECTED' || ord.order_status === 'completed'
            ? 'COLLECTED'
            : ord.order_stage === 'READY_TO_PICK' || ord.order_status === 'READY_TO_PICK'
              ? 'READY_TO_PICK'
              : 'ORDER_PLACED';

        const title =
          stage === 'COLLECTED'
            ? `Order #${ord.order_number} Collected`
            : stage === 'READY_TO_PICK'
              ? `Order #${ord.order_number} Ready for Pickup`
              : `Order #${ord.order_number} Confirmed`;

        const message =
          stage === 'COLLECTED'
            ? 'Your meal order has been collected at the counter.'
            : stage === 'READY_TO_PICK'
              ? 'Show your QR token at the counter to collect your meal.'
              : `Order received (₹${((ord.total || 0) / 100).toFixed(2)}). Show QR token when ready.`;

        items.push({
          id: `order:${ord.id}:${stage}`,
          category: 'order_updates',
          title,
          message,
          severity: stage === 'READY_TO_PICK' ? 'offer' : 'info',
          route: `/orders/track/?id=${ord.id}`,
          created_at: ord.updated_at || ord.created_at,
        });
      }
    } catch {}
  }

  if (userId && accountType === 'staff_t' && config.types.pay_later_dues) {
    try {
      const { data: pendingOrders } = await adminClient
        .from('orders')
        .select('id, total, created_at')
        .eq('customer_id', userId)
        .eq('payment_method', 'pay_later')
        .in('payment_status', ['unpaid', 'pending'])
        .order('created_at', { ascending: false });

      if (pendingOrders && pendingOrders.length > 0) {
        const totalPending = pendingOrders.reduce((acc: number, row: any) => acc + Number(row.total || 0), 0);
        if (totalPending > 0) {
          const latestCreated = pendingOrders[0]?.created_at || new Date().toISOString();
          items.push({
            id: `paylater:${userId}:${totalPending}:${pendingOrders.length}`,
            category: 'pay_later_dues',
            title: `Faculty Pay Later Dues: ₹${(totalPending / 100).toFixed(2)}`,
            message: `You have ${pendingOrders.length} unsettled Pay Later order${pendingOrders.length === 1 ? '' : 's'}. Settle conveniently from your Profile.`,
            severity: 'urgent',
            route: '/profile',
            created_at: latestCreated,
          });
        }
      }
    } catch {}
  }

  items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return c.json({
    success: true,
    data: {
      config,
      items: items.slice(0, 40),
    },
  });
});
