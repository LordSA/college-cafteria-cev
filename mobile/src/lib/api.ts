import { getAppEnv } from './env';
import type {
  ApiResponse,
  Category,
  DownloadConfigPayload,
  FriendQrVerifyResponse,
  MenuItem,
  NotificationFeedResponse,
  Order,
  PaymentMethod,
  PendingPayLaterSummary,
  RazorpayOrderPayload,
  StoreStatus,
  UserProfile,
  WalletSummary,
} from '../types/api';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string | null;
  sessionId?: string | null;
  body?: Record<string, unknown>;
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { apiUrl } = getAppEnv();
  if (!apiUrl) {
    return {
      success: false,
      error: { code: 'ENV_MISSING', message: 'API URL is not configured.' },
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.sessionId) {
    headers['x-session-id'] = options.sessionId;
  }

  try {
    const res = await fetch(`${apiUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!json || typeof json !== 'object') {
      return {
        success: false,
        error: {
          code: `HTTP_${res.status}`,
          message: `Unexpected server response (${res.status})`,
        },
      };
    }
    return json as ApiResponse<T>;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network request failed';
    return {
      success: false,
      error: { code: 'NETWORK_ERROR', message },
    };
  }
}

export async function fetchStoreStatus(): Promise<StoreStatus> {
  const res = await apiRequest<StoreStatus>('/api/v1/store-status');
  if (res.success && res.data) {
    return res.data;
  }
  return { is_open: true, message: null };
}

export async function fetchCategories(): Promise<Category[]> {
  const res = await apiRequest<Category[]>('/api/v1/categories');
  if (res.success && Array.isArray(res.data)) {
    return res.data;
  }
  return [];
}

export async function fetchMenu(
  sessionId: string,
  token?: string | null,
  categoryId?: string | null,
  search?: string
): Promise<MenuItem[]> {
  const params = new URLSearchParams();
  if (categoryId) params.set('category_id', categoryId);
  if (search && search.trim()) params.set('search', search.trim());
  const qs = params.toString();
  const res = await apiRequest<MenuItem[]>(`/api/v1/menu${qs ? `?${qs}` : ''}`, {
    token,
    sessionId,
  });
  if (res.success && Array.isArray(res.data)) {
    return res.data;
  }
  return [];
}

export async function fetchMyProfile(token: string): Promise<UserProfile | null> {
  const res = await apiRequest<UserProfile | { profile?: UserProfile }>('/api/v1/auth/me', {
    token,
  });
  if (!res.success || !res.data) return null;
  const nested = (res.data as { profile?: UserProfile }).profile;
  return nested ?? (res.data as UserProfile);
}

export async function updateMyProfile(
  token: string,
  payload: { display_name?: string; phone?: string | null }
): Promise<ApiResponse<UserProfile>> {
  return apiRequest<UserProfile>('/api/v1/auth/me/profile', {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export async function lockCartItem(
  sessionId: string,
  token: string | null,
  menuItemId: string,
  quantity: number
): Promise<ApiResponse<{ expires_at?: string }>> {
  return apiRequest('/api/v1/cart/lock', {
    method: 'POST',
    token,
    sessionId,
    body: { menu_item_id: menuItemId, quantity, session_id: sessionId },
  });
}

export async function unlockCartItem(
  sessionId: string,
  token: string | null,
  menuItemId: string
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/v1/cart/unlock', {
    method: 'POST',
    token,
    sessionId,
    body: { menu_item_id: menuItemId, session_id: sessionId },
  });
}

export async function releaseAllCartLocks(
  sessionId: string,
  token: string | null
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/v1/cart/release-all', {
    method: 'POST',
    token,
    sessionId,
    body: { session_id: sessionId },
  });
}

export async function pauseCartTimer(
  sessionId: string,
  token: string | null,
  remainingSeconds: number
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/v1/cart/pause', {
    method: 'POST',
    token,
    sessionId,
    body: { session_id: sessionId, remaining_seconds: remainingSeconds },
  });
}

export async function resumeCartTimer(
  sessionId: string,
  token: string | null
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/v1/cart/resume', {
    method: 'POST',
    token,
    sessionId,
    body: { session_id: sessionId },
  });
}

export async function createOrder(
  token: string,
  payload: {
    items: Array<{ menu_item_id: string; quantity: number }>;
    payment_method: PaymentMethod;
    idempotency_key: string;
    session_id: string;
  }
): Promise<ApiResponse<Order & Partial<RazorpayOrderPayload>>> {
  return apiRequest('/api/v1/orders', {
    method: 'POST',
    token,
    sessionId: payload.session_id,
    body: payload as unknown as Record<string, unknown>,
  });
}

export async function verifyOrderPayment(
  token: string,
  payload: {
    order_id?: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }
): Promise<ApiResponse<Order>> {
  return apiRequest('/api/v1/orders/verify-payment', {
    method: 'POST',
    token,
    body: payload as unknown as Record<string, unknown>,
  });
}

export async function fetchMyOrders(token: string): Promise<Order[]> {
  const res = await apiRequest<Order[]>('/api/v1/orders/me', { token });
  if (res.success && Array.isArray(res.data)) {
    return res.data;
  }
  return [];
}

export async function fetchOrderReceipt(
  token: string,
  orderId: string
): Promise<ApiResponse<Order>> {
  return apiRequest<Order>(`/api/v1/orders/${encodeURIComponent(orderId)}/receipt`, { token });
}

export async function fetchWalletSummary(token: string): Promise<WalletSummary | null> {
  const res = await apiRequest<WalletSummary>('/api/v1/wallet/me', { token });
  return res.success && res.data ? res.data : null;
}

export async function refreshWalletQr(token: string): Promise<string | null> {
  const res = await apiRequest<{ qr_token?: string }>('/api/v1/wallet/qr', {
    method: 'POST',
    token,
    body: {},
  });
  return res.success && res.data?.qr_token ? res.data.qr_token : null;
}

export async function verifyFriendQr(
  token: string,
  qrToken: string
): Promise<ApiResponse<FriendQrVerifyResponse>> {
  return apiRequest<FriendQrVerifyResponse>('/api/v1/wallet/friend/verify-qr', {
    method: 'POST',
    token,
    body: { qr_token: qrToken },
  });
}

export async function createFriendTopupOrder(
  token: string,
  qrToken: string,
  amountPaise: number
): Promise<ApiResponse<RazorpayOrderPayload>> {
  return apiRequest<RazorpayOrderPayload>('/api/v1/wallet/friend/create-order', {
    method: 'POST',
    token,
    body: { qr_token: qrToken, amount_paise: amountPaise },
  });
}

export async function fetchPayLaterPending(
  token: string
): Promise<PendingPayLaterSummary | null> {
  const res = await apiRequest<PendingPayLaterSummary>('/api/v1/orders/pay-later/pending', {
    token,
  });
  return res.success && res.data ? res.data : null;
}

export async function initiatePayLaterSettlement(
  token: string,
  amountInr: number
): Promise<ApiResponse<RazorpayOrderPayload>> {
  return apiRequest<RazorpayOrderPayload>('/api/v1/orders/pay-later/initiate-settlement', {
    method: 'POST',
    token,
    body: { amount: amountInr },
  });
}

export async function verifyPayLaterSettlement(
  token: string,
  payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }
): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/v1/orders/pay-later/verify-settlement', {
    method: 'POST',
    token,
    body: payload as unknown as Record<string, unknown>,
  });
}

export async function fetchNotificationFeed(
  token: string,
  appVersion?: string
): Promise<NotificationFeedResponse | null> {
  const params = new URLSearchParams({ t: String(Date.now()) });
  if (appVersion) {
    params.set('app_version', appVersion);
  }
  const res = await apiRequest<NotificationFeedResponse>(
    `/api/v1/notifications/feed?${params.toString()}`,
    { token }
  );
  return res.success && res.data ? res.data : null;
}

export async function fetchDownloadConfig(): Promise<DownloadConfigPayload | null> {
  const res = await apiRequest<DownloadConfigPayload>(
    `/api/v1/store-status/download-config?t=${Date.now()}`
  );
  return res.success && res.data ? res.data : null;
}
