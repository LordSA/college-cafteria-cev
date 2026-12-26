import { SITE_URL } from './siteConfig';
import {
  TAURI_LAST_PAYMENT_SESSION_KEY,
  TAURI_PAYMENT_EVENT,
  type TauriPaymentDeepLinkDetail,
} from './tauriAuth';

export interface PendingTauriCheckoutOrder {
  kind: 'order';
  orderId: string;
  orderNumber?: string;
  razorpayOrderId: string;
  payUrl: string;
  createdAt: number;
}

export interface PendingTauriSettlement {
  kind: 'settlement';
  razorpayOrderId: string;
  amountPaise: number;
  payUrl: string;
  createdAt: number;
}

export type PendingTauriPayment = PendingTauriCheckoutOrder | PendingTauriSettlement;

const PENDING_ORDER_KEY = 'cafteria_pending_tauri_order';
const PENDING_SETTLEMENT_KEY = 'cafteria_pending_tauri_settlement';
const MAX_PENDING_AGE_MS = 30 * 60 * 1000;

export function buildTauriPayUrl(params: {
  key: string;
  razorpayOrderId: string;
  orderId?: string;
  amountPaise?: number;
  orderNumber?: string;
  type: 'order' | 'settlement' | 'wallet_topup';
  prefill?: { name?: string; email?: string; contact?: string };
}): string {
  const q = new URLSearchParams();
  q.set('key', params.key);
  q.set('rzp_order', params.razorpayOrderId);
  q.set('type', params.type);
  q.set('source', 'app');
  if (params.orderId) q.set('order', params.orderId);
  if (params.amountPaise) q.set('amount', String(params.amountPaise));
  if (params.orderNumber) q.set('order_number', params.orderNumber);
  if (params.prefill?.name) q.set('name', params.prefill.name);
  if (params.prefill?.email) q.set('email', params.prefill.email);
  if (params.prefill?.contact) q.set('contact', params.prefill.contact);
  return `${SITE_URL}/pay/?${q.toString()}`;
}

export interface NativeRazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency?: string;
  name?: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
}

export type NativeRazorpayResult =
  | {
      status: 'success';
      razorpay_payment_id: string;
      razorpay_order_id: string;
      razorpay_signature: string;
    }
  | { status: 'cancelled' | 'failed' | 'unavailable'; code?: number; message?: string };

export async function openNativeRazorpayInApp(
  options: NativeRazorpayOptions
): Promise<NativeRazorpayResult> {
  if (typeof window === 'undefined') {
    return { status: 'unavailable', message: 'Window unavailable' };
  }

  const bridge = (window as any).AndroidRazorpay;
  if (!bridge || typeof bridge.open !== 'function') {
    return { status: 'unavailable', message: 'Native payment bridge unavailable' };
  }

  return new Promise<NativeRazorpayResult>((resolve) => {
    (window as any).__onNativeRazorpayResult = (res: any) => {
      delete (window as any).__onNativeRazorpayResult;
      if (
        res &&
        res.status === 'success' &&
        res.razorpay_payment_id &&
        res.razorpay_order_id &&
        res.razorpay_signature
      ) {
        resolve({
          status: 'success',
          razorpay_payment_id: String(res.razorpay_payment_id),
          razorpay_order_id: String(res.razorpay_order_id),
          razorpay_signature: String(res.razorpay_signature),
        });
        return;
      }

      const rawStatus = res?.status;
      const status: 'cancelled' | 'failed' | 'unavailable' =
        rawStatus === 'cancelled' || rawStatus === 'unavailable' ? rawStatus : 'failed';

      resolve({
        status,
        code: typeof res?.code === 'number' ? res.code : undefined,
        message: typeof res?.message === 'string' ? res.message : undefined,
      });
    };

    try {
      bridge.open(
        JSON.stringify({
          key: options.key,
          order_id: options.order_id,
          amount: options.amount,
          currency: options.currency || 'INR',
          name: options.name || 'Cafeteria CEV',
          description: options.description || '',
          prefill: options.prefill || {},
          theme: options.theme || { color: '#ff5e3a' },
        })
      );
    } catch (err: any) {
      delete (window as any).__onNativeRazorpayResult;
      resolve({
        status: 'unavailable',
        message: err?.message || 'Unable to invoke native Razorpay bridge',
      });
    }
  });
}

export async function openExternalPaymentUrl(url: string): Promise<void> {
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

function getStorageKey(kind: 'order' | 'settlement'): string {
  return kind === 'order' ? PENDING_ORDER_KEY : PENDING_SETTLEMENT_KEY;
}

export function savePendingTauriPayment(entry: PendingTauriPayment): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(entry.kind), JSON.stringify(entry));
  } catch {}
}

export function loadPendingTauriPayment<T extends PendingTauriPayment>(kind: T['kind']): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(kind));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    if (!parsed || typeof parsed.createdAt !== 'number') {
      window.localStorage.removeItem(getStorageKey(kind));
      return null;
    }
    if (Date.now() - parsed.createdAt > MAX_PENDING_AGE_MS) {
      window.localStorage.removeItem(getStorageKey(kind));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingTauriPayment(kind: 'order' | 'settlement'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getStorageKey(kind));
  } catch {}
}

export function consumeLastPaymentDeepLink(type: 'order' | 'settlement'): TauriPaymentDeepLinkDetail | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(TAURI_LAST_PAYMENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TauriPaymentDeepLinkDetail;
    if (parsed?.type !== type) return null;
    window.sessionStorage.removeItem(TAURI_LAST_PAYMENT_SESSION_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function subscribeTauriPaymentResume(
  type: 'order' | 'settlement',
  onCheck: (deepLinkDetail?: TauriPaymentDeepLinkDetail) => void
): () => void {
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      onCheck();
    }
  };
  const handleFocus = () => onCheck();
  const handleDeepLink = (ev: Event) => {
    const detail = (ev as CustomEvent<TauriPaymentDeepLinkDetail>).detail;
    if (!detail || detail.type === type) {
      consumeLastPaymentDeepLink(type);
      onCheck(detail);
    }
  };

  const pendingDeepLink = consumeLastPaymentDeepLink(type);
  if (pendingDeepLink) {
    onCheck(pendingDeepLink);
  }

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', handleFocus);
  window.addEventListener(TAURI_PAYMENT_EVENT, handleDeepLink);
  const pollTimer = window.setInterval(() => onCheck(), 3000);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener(TAURI_PAYMENT_EVENT, handleDeepLink);
    window.clearInterval(pollTimer);
  };
}
