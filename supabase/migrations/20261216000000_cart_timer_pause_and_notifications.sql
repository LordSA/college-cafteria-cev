CREATE OR REPLACE FUNCTION public.lock_cart_item(
  p_menu_item_id uuid,
  p_quantity integer,
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_other_locks integer := 0;
  v_available integer;
  v_existing_expiry timestamptz;
  v_expires_at timestamptz;
BEGIN
  PERFORM public.cleanup_expired_cart_locks();

  IF p_user_id IS NULL AND (p_session_id IS NULL OR trim(p_session_id) = '') THEN
    RAISE EXCEPTION 'ERR_NO_IDENTIFIER: Either user_id or session_id must be provided';
  END IF;

  SELECT * INTO v_item
  FROM public.menu_items
  WHERE id = p_menu_item_id
  FOR UPDATE;

  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ITEM_NOT_FOUND: Menu item does not exist';
  END IF;

  IF NOT v_item.is_available THEN
    RAISE EXCEPTION 'ERR_ITEM_UNAVAILABLE: Item is not available';
  END IF;

  IF p_user_id IS NOT NULL AND p_session_id IS NOT NULL THEN
    DELETE FROM public.cart_item_locks
    WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id AND (user_id IS NULL OR user_id = p_user_id);
  END IF;

  IF v_item.track_inventory THEN
    SELECT COALESCE(SUM(quantity), 0) INTO v_other_locks
    FROM public.cart_item_locks
    WHERE menu_item_id = p_menu_item_id
      AND expires_at > now()
      AND (p_user_id IS NULL OR user_id IS DISTINCT FROM p_user_id)
      AND (p_session_id IS NULL OR session_id IS DISTINCT FROM p_session_id);

    v_available := GREATEST(0, v_item.stock_quantity - v_other_locks);

    IF p_quantity > v_available THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Only % items remaining in stock (available: %)', v_item.stock_quantity, v_available;
    END IF;
  ELSE
    v_available := 999;
  END IF;

  SELECT MIN(expires_at) INTO v_existing_expiry
  FROM public.cart_item_locks
  WHERE expires_at > now()
    AND (
      (p_user_id IS NOT NULL AND user_id = p_user_id)
      OR (p_session_id IS NOT NULL AND session_id = p_session_id)
    );

  IF v_existing_expiry IS NOT NULL THEN
    v_expires_at := v_existing_expiry;
  ELSE
    v_expires_at := now() + interval '5 minutes';
  END IF;

  IF p_quantity > 0 THEN
    IF p_user_id IS NOT NULL THEN
      INSERT INTO public.cart_item_locks (user_id, session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_user_id, p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (user_id, menu_item_id)
      DO UPDATE SET
        quantity = p_quantity,
        session_id = COALESCE(EXCLUDED.session_id, public.cart_item_locks.session_id),
        expires_at = v_expires_at,
        updated_at = now();
    ELSE
      INSERT INTO public.cart_item_locks (session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (session_id, menu_item_id)
      DO UPDATE SET
        quantity = p_quantity,
        expires_at = v_expires_at,
        updated_at = now();
    END IF;
  ELSE
    IF p_user_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
    END IF;
    IF p_session_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'menu_item_id', p_menu_item_id,
    'quantity', p_quantity,
    'expires_at', v_expires_at,
    'available_stock', v_available
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.pause_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hold_until timestamptz := now() + interval '15 minutes';
  v_updated integer := 0;
BEGIN
  UPDATE public.cart_item_locks
  SET expires_at = GREATEST(expires_at, v_hold_until),
      updated_at = now()
  WHERE expires_at > now()
    AND (
      (p_user_id IS NOT NULL AND user_id = p_user_id)
      OR (p_session_id IS NOT NULL AND trim(p_session_id) != '' AND session_id = p_session_id)
    );

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'paused', true,
    'updated_count', v_updated,
    'held_until', v_hold_until
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resume_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_remaining_seconds integer DEFAULT 300
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clamped_secs integer := LEAST(300, GREATEST(1, COALESCE(p_remaining_seconds, 300)));
  v_resumed_until timestamptz := now() + make_interval(secs => v_clamped_secs);
  v_updated integer := 0;
BEGIN
  UPDATE public.cart_item_locks
  SET expires_at = v_resumed_until,
      updated_at = now()
  WHERE expires_at > now()
    AND (
      (p_user_id IS NOT NULL AND user_id = p_user_id)
      OR (p_session_id IS NOT NULL AND trim(p_session_id) != '' AND session_id = p_session_id)
    );

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'resumed', true,
    'updated_count', v_updated,
    'expires_at', v_resumed_until
  );
END;
$$;

INSERT INTO public.store_settings (key, value)
VALUES (
  'app_notification_config',
  '{"enabled": true, "android_push_enabled": true, "poll_interval_seconds": 20, "types": {"order_updates": true, "canteen_status": true, "app_updates": true, "pay_later_dues": true, "announcements": true}}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.store_settings (key, value)
VALUES ('app_notification_announcements', '[]'::jsonb)
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
