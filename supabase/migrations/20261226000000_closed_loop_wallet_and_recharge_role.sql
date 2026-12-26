-- Migration: 20261226000000_closed_loop_wallet_and_recharge_role.sql
-- Closed-loop Cafeteria CEV Wallet, Immutable Ledger, Atomic Debit/Credit/Refund RPCs, and retail -> recharge Role Rename

-- 1. Rename existing "retail" role to "recharge" cleanly
UPDATE public.profiles
SET app_role = 'recharge',
    updated_at = now()
WHERE app_role = 'retail';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'recharge', 'staff', 'printer'));

CREATE OR REPLACE FUNCTION public.is_recharge_operator()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND app_role IN ('developer', 'admin', 'recharge')
  );
$$;

CREATE OR REPLACE FUNCTION public.set_user_role(
  p_target_user_id uuid,
  p_new_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
BEGIN
  SELECT app_role INTO v_caller_role
  FROM public.profiles
  WHERE id = (SELECT auth.uid());

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'recharge', 'staff', 'printer') THEN
    RAISE EXCEPTION 'ERR_INVALID_ROLE: Role % is not recognized', p_new_role;
  END IF;

  UPDATE public.profiles
  SET app_role = p_new_role,
      updated_at = now()
  WHERE id = p_target_user_id;

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'app_role', p_new_role,
    'updated_at', now()
  );
END;
$$;

-- 2. Extend public.payments to support wallet top-up tracking (order_id nullable)
ALTER TABLE public.payments ALTER COLUMN order_id DROP NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'order';

CREATE INDEX IF NOT EXISTS idx_payments_purpose_created ON public.payments(purpose, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_target_user ON public.payments(target_user_id, created_at DESC);

-- 3. Update public.orders & public.inventory_logs to support wallet payments and cancelled paid order wallet refunds
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('razorpay', 'pay_later', 'wallet', 'counter_cash'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_status_check;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS chk_orders_order_status;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN ('ORDER_PLACED', 'READY_TO_PICK', 'COLLECTED', 'cancelled', 'pending', 'confirmed', 'preparing', 'ready_for_pickup', 'completed'));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_stage_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_stage_check
  CHECK (order_stage IN ('ORDER_PLACED', 'READY_TO_PICK', 'COLLECTED', 'CANCELLED'));

ALTER TABLE public.inventory_logs DROP CONSTRAINT IF EXISTS inventory_logs_reason_check;
ALTER TABLE public.inventory_logs DROP CONSTRAINT IF EXISTS chk_inventory_logs_reason;
ALTER TABLE public.inventory_logs
  ADD CONSTRAINT inventory_logs_reason_check
  CHECK (reason IN ('order_placed', 'order_cancelled', 'manual_adjustment', 'restock', 'daily_reset'));

-- 4. Wallet balance snapshot table (integer paise only)
CREATE TABLE IF NOT EXISTS public.wallets (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance_paise bigint NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  total_topped_up_paise bigint NOT NULL DEFAULT 0 CHECK (total_topped_up_paise >= 0),
  total_spent_paise bigint NOT NULL DEFAULT 0 CHECK (total_spent_paise >= 0),
  total_refunded_paise bigint NOT NULL DEFAULT 0 CHECK (total_refunded_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Immutable, append-only wallet transaction ledger
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_user_id uuid NOT NULL REFERENCES public.wallets(user_id) ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('topup_store_cash', 'topup_friend_razorpay', 'topup_self_razorpay', 'order_debit', 'order_refund')),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  balance_before_paise bigint NOT NULL CHECK (balance_before_paise >= 0),
  balance_after_paise bigint NOT NULL CHECK (balance_after_paise >= 0),
  source_channel text NOT NULL CHECK (source_channel IN ('store_cash', 'razorpay_friend', 'razorpay_self', 'canteen_order', 'order_refund')),
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  razorpay_order_id text,
  razorpay_payment_id text,
  reference_code text,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created ON public.wallet_transactions(wallet_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_actor_created ON public.wallet_transactions(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_type_created ON public.wallet_transactions(entry_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_rzp_order ON public.wallet_transactions(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_tx_razorpay_payment ON public.wallet_transactions(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_tx_order_entry ON public.wallet_transactions(order_id, entry_type) WHERE order_id IS NOT NULL AND entry_type IN ('order_debit', 'order_refund');

CREATE OR REPLACE FUNCTION public.prevent_wallet_tx_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'ERR_IMMUTABLE_LEDGER: wallet_transactions is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_wallet_tx_mutation ON public.wallet_transactions;
CREATE TRIGGER trg_prevent_wallet_tx_mutation
  BEFORE UPDATE OR DELETE ON public.wallet_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_wallet_tx_mutation();

-- 6. RLS Policies for Wallets & Transactions
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own wallet" ON public.wallets;
CREATE POLICY "Users can view own wallet"
  ON public.wallets
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_recharge_operator());

DROP POLICY IF EXISTS "Users can view own wallet transactions" ON public.wallet_transactions;
CREATE POLICY "Users can view own wallet transactions"
  ON public.wallet_transactions
  FOR SELECT
  TO authenticated
  USING (
    wallet_user_id = (SELECT auth.uid())
    OR actor_user_id = (SELECT auth.uid())
    OR public.is_recharge_operator()
  );

-- 7. Atomic Wallet RPCs (service_role only)
CREATE OR REPLACE FUNCTION public.credit_wallet_atomic(
  p_target_user_id uuid,
  p_amount_paise bigint,
  p_entry_type text,
  p_source_channel text,
  p_actor_user_id uuid DEFAULT NULL,
  p_order_id uuid DEFAULT NULL,
  p_razorpay_order_id text DEFAULT NULL,
  p_razorpay_payment_id text DEFAULT NULL,
  p_reference_code text DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.wallets;
  v_existing_tx public.wallet_transactions;
  v_new_tx public.wallet_transactions;
  v_before bigint;
  v_after bigint;
BEGIN
  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_USER: Target user ID is required';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'ERR_INVALID_AMOUNT: Credit amount must be positive';
  END IF;
  IF p_entry_type NOT IN ('topup_store_cash', 'topup_friend_razorpay', 'topup_self_razorpay', 'order_refund') THEN
    RAISE EXCEPTION 'ERR_INVALID_ENTRY_TYPE: Invalid credit entry type %', p_entry_type;
  END IF;

  INSERT INTO public.wallets (user_id, balance_paise)
  VALUES (p_target_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = p_target_user_id
  FOR UPDATE;

  IF p_razorpay_payment_id IS NOT NULL AND trim(p_razorpay_payment_id) != '' THEN
    SELECT * INTO v_existing_tx
    FROM public.wallet_transactions
    WHERE razorpay_payment_id = trim(p_razorpay_payment_id)
    LIMIT 1;
    IF v_existing_tx.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'already_processed', true,
        'balance_paise', v_wallet.balance_paise,
        'transaction', row_to_json(v_existing_tx)
      );
    END IF;
  END IF;

  IF p_order_id IS NOT NULL AND p_entry_type = 'order_refund' THEN
    SELECT * INTO v_existing_tx
    FROM public.wallet_transactions
    WHERE order_id = p_order_id AND entry_type = 'order_refund'
    LIMIT 1;
    IF v_existing_tx.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'already_processed', true,
        'balance_paise', v_wallet.balance_paise,
        'transaction', row_to_json(v_existing_tx)
      );
    END IF;
  END IF;

  v_before := v_wallet.balance_paise;
  v_after := v_before + p_amount_paise;

  UPDATE public.wallets
  SET balance_paise = v_after,
      total_topped_up_paise = total_topped_up_paise + CASE WHEN p_entry_type != 'order_refund' THEN p_amount_paise ELSE 0 END,
      total_refunded_paise = total_refunded_paise + CASE WHEN p_entry_type = 'order_refund' THEN p_amount_paise ELSE 0 END,
      updated_at = now()
  WHERE user_id = p_target_user_id;

  INSERT INTO public.wallet_transactions (
    wallet_user_id,
    entry_type,
    direction,
    amount_paise,
    balance_before_paise,
    balance_after_paise,
    source_channel,
    actor_user_id,
    order_id,
    razorpay_order_id,
    razorpay_payment_id,
    reference_code,
    note,
    metadata
  )
  VALUES (
    p_target_user_id,
    p_entry_type,
    'credit',
    p_amount_paise,
    v_before,
    v_after,
    p_source_channel,
    p_actor_user_id,
    p_order_id,
    NULLIF(trim(COALESCE(p_razorpay_order_id, '')), ''),
    NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), ''),
    p_reference_code,
    p_note,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING * INTO v_new_tx;

  RETURN jsonb_build_object(
    'already_processed', false,
    'balance_paise', v_after,
    'transaction', row_to_json(v_new_tx)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.debit_wallet_for_order(
  p_user_id uuid,
  p_order_id uuid,
  p_amount_paise bigint,
  p_reference_code text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.wallets;
  v_existing_tx public.wallet_transactions;
  v_new_tx public.wallet_transactions;
  v_before bigint;
  v_after bigint;
BEGIN
  IF p_user_id IS NULL OR p_order_id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_PARAMS: User ID and Order ID are required';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'ERR_INVALID_AMOUNT: Debit amount must be positive';
  END IF;

  INSERT INTO public.wallets (user_id, balance_paise)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT * INTO v_existing_tx
  FROM public.wallet_transactions
  WHERE order_id = p_order_id AND entry_type = 'order_debit'
  LIMIT 1;

  IF v_existing_tx.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'balance_paise', v_wallet.balance_paise,
      'transaction', row_to_json(v_existing_tx)
    );
  END IF;

  IF v_wallet.balance_paise < p_amount_paise THEN
    RAISE EXCEPTION 'ERR_INSUFFICIENT_WALLET_BALANCE: Available wallet balance is insufficient (% < %)', v_wallet.balance_paise, p_amount_paise;
  END IF;

  v_before := v_wallet.balance_paise;
  v_after := v_before - p_amount_paise;

  UPDATE public.wallets
  SET balance_paise = v_after,
      total_spent_paise = total_spent_paise + p_amount_paise,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.wallet_transactions (
    wallet_user_id,
    entry_type,
    direction,
    amount_paise,
    balance_before_paise,
    balance_after_paise,
    source_channel,
    actor_user_id,
    order_id,
    reference_code,
    note
  )
  VALUES (
    p_user_id,
    'order_debit',
    'debit',
    p_amount_paise,
    v_before,
    v_after,
    'canteen_order',
    p_user_id,
    p_order_id,
    p_reference_code,
    COALESCE(p_note, 'Cafeteria CEV Order Payment')
  )
  RETURNING * INTO v_new_tx;

  RETURN jsonb_build_object(
    'already_processed', false,
    'balance_paise', v_after,
    'transaction', row_to_json(v_new_tx)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_paid_order_to_wallet(
  p_order_id uuid,
  p_actor_user_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_item record;
  v_stock integer;
  v_refund_res jsonb;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order not found';
  END IF;

  IF v_order.order_status = 'cancelled' OR v_order.order_stage = 'CANCELLED' THEN
    RAISE EXCEPTION 'ERR_ALREADY_CANCELLED: Order has already been cancelled';
  END IF;

  IF v_order.order_status = 'completed' OR v_order.order_stage = 'COLLECTED' THEN
    RAISE EXCEPTION 'ERR_ALREADY_COLLECTED: Collected orders cannot be cancelled or refunded';
  END IF;

  IF v_order.payment_status != 'paid' THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_PAID: Only paid orders can be cancelled and refunded to wallet';
  END IF;

  UPDATE public.orders
  SET order_status = 'cancelled',
      order_stage = 'CANCELLED',
      payment_status = 'refunded',
      cancelled_at = now(),
      cancelled_by = p_actor_user_id,
      cancellation_reason = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Cancelled & refunded to wallet'),
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  FOR v_item IN
    SELECT menu_item_id, quantity
    FROM public.order_items
    WHERE order_id = p_order_id AND menu_item_id IS NOT NULL
  LOOP
    SELECT stock_quantity INTO v_stock
    FROM public.menu_items
    WHERE id = v_item.menu_item_id AND track_inventory = true
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_item.quantity,
          is_available = true,
          updated_at = now()
      WHERE id = v_item.menu_item_id;

      INSERT INTO public.inventory_logs (
        menu_item_id,
        quantity_change,
        reason,
        order_id,
        actor_id
      )
      VALUES (
        v_item.menu_item_id,
        v_item.quantity,
        'order_cancelled',
        p_order_id,
        p_actor_user_id
      );
    END IF;
  END LOOP;

  SELECT public.credit_wallet_atomic(
    v_order.customer_id,
    v_order.total,
    'order_refund',
    'order_refund',
    p_actor_user_id,
    p_order_id,
    NULL,
    NULL,
    v_order.order_number,
    COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Refund for cancelled order #' || v_order.order_number),
    jsonb_build_object('original_payment_method', v_order.payment_method)
  ) INTO v_refund_res;

  RETURN jsonb_build_object(
    'order', row_to_json(v_order),
    'wallet_balance_paise', (v_refund_res->>'balance_paise')::bigint,
    'transaction', v_refund_res->'transaction'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_atomic(uuid, bigint, text, text, uuid, uuid, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_atomic(uuid, bigint, text, text, uuid, uuid, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.debit_wallet_for_order(uuid, uuid, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.debit_wallet_for_order(uuid, uuid, bigint, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.cancel_paid_order_to_wallet(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_paid_order_to_wallet(uuid, uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
