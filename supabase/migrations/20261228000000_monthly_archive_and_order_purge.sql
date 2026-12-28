-- Migration: 20261228000000_monthly_archive_and_order_purge.sql
-- Preserve payment & wallet ledger rows when archiving old monthly orders, and add atomic purge RPC

-- 1. Change public.payments.order_id foreign key from ON DELETE CASCADE to ON DELETE SET NULL
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.payments'::regclass
      AND contype = 'f'
      AND confrelid = 'public.orders'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.payments DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_order_id_fkey
  FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

-- 2. Allow ON DELETE SET NULL on public.wallet_transactions(order_id) when old archived orders are pruned,
-- while keeping all financial, balance, identity, and timestamp columns strictly immutable.
CREATE OR REPLACE FUNCTION public.prevent_wallet_tx_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.order_id IS NOT NULL
     AND NEW.order_id IS NULL
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.wallet_user_id IS NOT DISTINCT FROM OLD.wallet_user_id
     AND NEW.entry_type IS NOT DISTINCT FROM OLD.entry_type
     AND NEW.direction IS NOT DISTINCT FROM OLD.direction
     AND NEW.amount_paise IS NOT DISTINCT FROM OLD.amount_paise
     AND NEW.balance_before_paise IS NOT DISTINCT FROM OLD.balance_before_paise
     AND NEW.balance_after_paise IS NOT DISTINCT FROM OLD.balance_after_paise
     AND NEW.source_channel IS NOT DISTINCT FROM OLD.source_channel
     AND NEW.actor_user_id IS NOT DISTINCT FROM OLD.actor_user_id
     AND NEW.razorpay_order_id IS NOT DISTINCT FROM OLD.razorpay_order_id
     AND NEW.razorpay_payment_id IS NOT DISTINCT FROM OLD.razorpay_payment_id
     AND NEW.reference_code IS NOT DISTINCT FROM OLD.reference_code
     AND NEW.note IS NOT DISTINCT FROM OLD.note
     AND NEW.metadata IS NOT DISTINCT FROM OLD.metadata
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ERR_IMMUTABLE_LEDGER: wallet_transactions is append-only and cannot be modified or deleted';
END;
$$;

-- 3. Service-role atomic order purge RPC for archived previous months (preserves unpaid pay_later dues)
CREATE OR REPLACE FUNCTION public.purge_orders_in_window(
  p_start_utc timestamptz,
  p_end_utc timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_count integer := 0;
  v_preserved_count integer := 0;
BEGIN
  IF p_start_utc IS NULL OR p_end_utc IS NULL OR p_start_utc > p_end_utc THEN
    RAISE EXCEPTION 'ERR_INVALID_WINDOW: Valid UTC start and end bounds are required';
  END IF;

  SELECT COUNT(*)::integer INTO v_preserved_count
  FROM public.orders
  WHERE created_at >= p_start_utc
    AND created_at <= p_end_utc
    AND payment_method = 'pay_later'
    AND payment_status != 'paid';

  WITH deleted AS (
    DELETE FROM public.orders
    WHERE created_at >= p_start_utc
      AND created_at <= p_end_utc
      AND NOT (payment_method = 'pay_later' AND payment_status != 'paid')
    RETURNING id
  )
  SELECT COUNT(*)::integer INTO v_deleted_count FROM deleted;

  RETURN jsonb_build_object(
    'deleted_orders_count', v_deleted_count,
    'preserved_unpaid_pay_later_count', v_preserved_count,
    'window_start', p_start_utc,
    'window_end', p_end_utc
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_orders_in_window(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_orders_in_window(timestamptz, timestamptz) TO service_role;

NOTIFY pgrst, 'reload schema';
