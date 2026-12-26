export interface Env {
  ENVIRONMENT?: string;
  CUSTOMER_APP_URL?: string;
  ALLOWED_ORIGINS?: string;
  STORAGE_PROVIDER?: 'supabase' | 'r2';
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_JWT_SECRET?: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_URL?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  PAYMENT_PROVIDER?: string;
  PAYMENT_MODE?: 'test' | 'live' | string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_FROM?: string;
  DEVELOPER_EMAIL?: string;
  WALLET_QR_SECRET?: string;
}

export interface SupportTicket {
  id: string;
  ticket_number: string;
  user_id?: string | null;
  name: string;
  email: string;
  type: 'bug' | 'complaint' | 'feedback' | 'inquiry' | 'other';
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  developer_notes?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type StorageProviderType = 'supabase' | 'r2';
export type AccountType = 'student' | 'staff_t';
export type StaffApprovalStatus = 'not_requested' | 'pending' | 'approved' | 'rejected';
export type AppRole = 'customer' | 'developer' | 'admin' | 'recharge' | 'staff' | 'printer';
export type AdminRole = 'developer' | 'admin' | 'recharge' | 'staff' | 'printer';

export interface UserProfile {
  id: string;
  display_name: string | null;
  avatar_key: string | null;
  account_type: AccountType;
  requested_account_type: AccountType;
  approved_account_type: AccountType;
  staff_approval_status: StaffApprovalStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  app_role: AppRole;
  phone?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  email_confirmed_at?: string | null;
}

export interface AuthContextVariables {
  user: AuthenticatedUser;
  profile: UserProfile;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItem {
  id: string;
  category_id: string;
  category_name?: string;
  name: string;
  description: string | null;
  price: number;
  image_key: string | null;
  image_url?: string | null;
  is_available: boolean;
  is_archived: boolean;
  track_inventory: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  created_at: string;
  updated_at: string;
}

export type OrderStage = 'ORDER_PLACED' | 'READY_TO_PICK' | 'COLLECTED' | 'CANCELLED';
export type OrderStatus = OrderStage | 'pending' | 'confirmed' | 'preparing' | 'ready_for_pickup' | 'completed' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentMethod = 'razorpay' | 'pay_later' | 'wallet' | 'counter_cash';

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  created_at: string;
}

export interface Order {
  id: string;
  customer_id: string;
  order_number: string;
  order_stage: OrderStage;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method?: PaymentMethod;
  paid_at?: string | null;
  qr_verification_token?: string | null;
  qr_consumed_at?: string | null;
  collected_at?: string | null;
  collected_by?: string | null;
  subtotal: number;
  total: number;
  idempotency_key?: string | null;
  confirmed_at?: string | null;
  preparing_at?: string | null;
  ready_at?: string | null;
  completed_at?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  pay_later_settled_at?: string | null;
  pay_later_settled_via?: string | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface Payment {
  id: string;
  order_id: string;
  customer_id: string;
  razorpay_order_id: string;
  razorpay_payment_id?: string | null;
  razorpay_signature?: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  payment_method: string;
  error_code?: string | null;
  error_description?: string | null;
  captured_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentWebhookEvent {
  id: string;
  event_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  status: 'received' | 'processed' | 'ignored' | 'failed';
  processed_at?: string | null;
  error_message?: string | null;
  created_at: string;
}

export interface InventoryLog {
  id: string;
  menu_item_id: string;
  quantity_change: number;
  reason: 'order_placed' | 'order_cancelled' | 'manual_adjustment' | 'restock' | 'daily_reset';
  order_id?: string | null;
  actor_id?: string | null;
  created_at: string;
}

export type WalletEntryType =
  | 'topup_store_cash'
  | 'topup_friend_razorpay'
  | 'topup_self_razorpay'
  | 'order_debit'
  | 'order_refund';

export type WalletSourceChannel =
  | 'store_cash'
  | 'razorpay_friend'
  | 'razorpay_self'
  | 'canteen_order'
  | 'order_refund';

export interface WalletAccount {
  user_id: string;
  balance_paise: number;
  total_topped_up_paise: number;
  total_spent_paise: number;
  total_refunded_paise: number;
  created_at: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: string;
  wallet_user_id: string;
  entry_type: WalletEntryType;
  direction: 'credit' | 'debit';
  amount_paise: number;
  balance_before_paise: number;
  balance_after_paise: number;
  source_channel: WalletSourceChannel;
  actor_user_id?: string | null;
  order_id?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  reference_code?: string | null;
  note?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}
