export type AccountType = 'student' | 'faculty' | 'staff' | 'staff_t' | 'staff_nt' | string;

export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  phone: string | null;
  avatar_key: string | null;
  account_type: AccountType | null;
  approved_account_type?: AccountType | null;
  app_role?: string | null;
}

export interface StoreStatus {
  is_open: boolean;
  message: string | null;
  qr_expiry_config?: Record<string, unknown> | null;
  updated_at?: string | null;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MenuItem {
  id: string;
  category_id: string | null;
  category_name?: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  image_key?: string | null;
  is_available: boolean;
  track_inventory: boolean;
  stock_quantity: number;
  other_locked_quantity?: number;
  locked_quantity?: number;
  available_stock?: number;
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
}

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'preparing'
  | 'ready'
  | 'collected'
  | 'cancelled'
  | 'expired'
  | string;

export type PaymentMethod = 'wallet' | 'razorpay' | 'pay_later';

export interface OrderItem {
  id?: string;
  menu_item_id: string;
  item_name?: string;
  name?: string;
  quantity: number;
  unit_price: number;
  line_total?: number;
  total_price?: number;
}

export interface Order {
  id: string;
  order_number: string;
  status: OrderStatus;
  order_status?: string;
  order_stage?: 'ORDER_PLACED' | 'COLLECTED' | 'CANCELLED' | string;
  payment_status?: string | null;
  payment_method?: PaymentMethod | string | null;
  total_amount: number;
  subtotal?: number;
  total?: number;
  created_at: string;
  paid_at?: string | null;
  collected_at?: string | null;
  qr_verification_token?: string | null;
  qr_expires_at?: string | null;
  is_expired?: boolean;
  server_now?: string | null;
  items?: OrderItem[];
  order_items?: OrderItem[];
}

export interface RazorpayOrderPayload {
  order_id: string;
  order_number?: string;
  razorpay_order_id: string;
  razorpay_key_id?: string;
  key_id?: string;
  amount: number;
  currency?: string;
}

export interface PendingPayLaterSummary {
  total_pending: number;
  order_count: number;
  orders: Order[];
}

export interface WalletTransaction {
  id: string;
  type: string;
  direction?: 'credit' | 'debit' | string;
  amount_paise: number;
  balance_after_paise?: number;
  description?: string | null;
  created_at: string;
}

export interface WalletSummary {
  wallet: {
    balance_paise: number;
    balance_inr: number;
  };
  qr_token: string;
  transactions: WalletTransaction[];
}

export interface FriendQrVerifyResponse {
  qr_token: string;
  target_user: {
    id: string;
    display_name: string | null;
    account_type?: string | null;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

export type NotificationCategory =
  | 'order_updates'
  | 'canteen_status'
  | 'app_updates'
  | 'pay_later_dues'
  | 'announcements';

export interface NotificationFeedItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  severity: 'info' | 'offer' | 'urgent';
  route: string;
  created_at: string;
}

export interface CustomerNotificationConfig {
  enabled: boolean;
  android_push_enabled: boolean;
  poll_interval_seconds: number;
  types: Record<NotificationCategory, boolean>;
}

export interface NotificationFeedResponse {
  config: CustomerNotificationConfig;
  items: NotificationFeedItem[];
}

export interface DownloadConfigPayload {
  latest_version?: string;
  latest_apk_url?: string;
  google_play_url?: string;
  latest_channel?: string;
  latest_size?: string;
  latest_notes?: string;
  notify_update?: boolean;
}
