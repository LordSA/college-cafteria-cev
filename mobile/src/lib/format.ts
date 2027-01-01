import type { Order } from '@/types/api';

export function formatRupeesFromPaise(paise: number | undefined | null, decimals = 0): string {
  const val = Number(paise || 0) / 100;
  return val.toFixed(decimals);
}

export function formatWalletBalanceFromPaise(paise: number | undefined | null): string {
  const raw = Number(paise || 0);
  return (raw / 100).toFixed(raw % 100 === 0 ? 0 : 2);
}

export function formatPickupCode(orderNumber?: string | null): string {
  const clean = String(orderNumber || '').trim();
  const parts = clean.split('-');
  if (parts.length >= 3) {
    return `No. ${parts[parts.length - 1]}`;
  }
  return clean;
}

export function resolveOrderStage(order: Order): 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED' {
  if (order.order_stage === 'ORDER_PLACED' || order.order_stage === 'COLLECTED' || order.order_stage === 'CANCELLED') {
    return order.order_stage;
  }
  const s = String(order.order_status || order.status || '').toLowerCase();
  if (s === 'cancelled') return 'CANCELLED';
  if (s === 'completed' || s === 'collected') return 'COLLECTED';
  return 'ORDER_PLACED';
}

export function formatShortOrderDate(createdAt: string): string {
  const d = new Date(createdAt);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function getPaymentLabel(method?: string | null): string {
  if (method === 'wallet') return 'Cafeteria Wallet';
  if (method === 'pay_later') return 'Pay Later';
  return 'Online Payment';
}
