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
  type: 'order' | 'settlement';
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
