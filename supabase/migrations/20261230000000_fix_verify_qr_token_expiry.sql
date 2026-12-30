CREATE OR REPLACE FUNCTION public.verify_qr_token(
  p_qr_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_customer record;
  v_items jsonb;
  v_is_eligible boolean;
  v_ineligibility_reason text;
  v_is_expired boolean := false;
  v_order_ist timestamp;
  v_order_ist_date date;
  v_expiry_date date;
  v_now_ist timestamp;
  v_config jsonb;
  v_enabled boolean := true;
  v_mode text := 'daily_cutoff';
  v_cutoff_time text := '22:00';
  v_cutoff_parts text[];
  v_cutoff_hour integer := 22;
  v_cutoff_minute integer := 0;
  v_duration_hours integer := 12;
BEGIN
  IF p_qr_token IS NULL OR trim(p_qr_token) = '' THEN
    RAISE EXCEPTION 'ERR_INVALID_QR_TOKEN: QR verification token is required';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE qr_verification_token = trim(p_qr_token)
     OR order_number = trim(p_qr_token)
     OR id::text = trim(p_qr_token)
  ORDER BY
    CASE
      WHEN COALESCE(order_stage, 'ORDER_PLACED') != 'COLLECTED'
       AND order_status NOT IN ('COLLECTED', 'completed')
       AND qr_consumed_at IS NULL THEN 0
      ELSE 1
    END,
    created_at DESC
  LIMIT 1;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_QR_TOKEN: Order with provided QR verification token was not found';
  END IF;

  SELECT id, display_name, account_type INTO v_customer
  FROM public.profiles
  WHERE id = v_order.customer_id;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', oi.id,
      'item_name', oi.item_name,
      'unit_price', oi.unit_price,
      'quantity', oi.quantity,
      'line_total', oi.line_total
    )
  ) INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  SELECT value INTO v_config
  FROM public.store_settings
  WHERE key = 'qr_expiry_config';

  IF v_config IS NOT NULL THEN
    v_enabled := COALESCE((v_config->>'enabled')::boolean, true);
    v_mode := COALESCE(v_config->>'mode', 'daily_cutoff');
    v_cutoff_time := COALESCE(v_config->>'cutoff_time', '22:00');
    v_duration_hours := COALESCE((v_config->>'duration_hours')::integer, 12);
  END IF;

  IF v_enabled THEN
    IF v_mode = 'duration_hours' THEN
      IF now() > (v_order.created_at + make_interval(hours => GREATEST(1, v_duration_hours))) THEN
        v_is_expired := true;
      END IF;
    ELSE
      v_cutoff_parts := string_to_array(v_cutoff_time, ':');
      IF array_length(v_cutoff_parts, 1) >= 2 THEN
        v_cutoff_hour := LEAST(23, GREATEST(0, COALESCE(v_cutoff_parts[1]::integer, 22)));
        v_cutoff_minute := LEAST(59, GREATEST(0, COALESCE(v_cutoff_parts[2]::integer, 0)));
      END IF;
      v_now_ist := timezone('Asia/Kolkata', now());
      v_order_ist := timezone('Asia/Kolkata', v_order.created_at);
      v_order_ist_date := v_order_ist::date;
      IF v_order_ist::time >= make_time(v_cutoff_hour, v_cutoff_minute, 0) THEN
        v_expiry_date := v_order_ist_date + 1;
      ELSE
        v_expiry_date := v_order_ist_date;
      END IF;
      IF v_now_ist > (v_expiry_date::timestamp + make_interval(hours => v_cutoff_hour, mins => v_cutoff_minute)) THEN
        v_is_expired := true;
      END IF;
    END IF;
  END IF;

  IF v_order.payment_status != 'paid' AND v_order.payment_method != 'pay_later' THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order has not been paid yet';
  ELSIF COALESCE(v_order.order_stage, 'ORDER_PLACED') = 'COLLECTED' OR v_order.order_status IN ('COLLECTED', 'completed') OR v_order.qr_consumed_at IS NOT NULL THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order already collected';
  ELSIF v_is_expired THEN
    v_is_eligible := false;
    IF v_mode = 'duration_hours' THEN
      v_ineligibility_reason := format('Order pickup pass expired after %s hours.', v_duration_hours);
    ELSE
      v_ineligibility_reason := format('Order pickup pass expired at %s IST. Uncollected meal closed.', v_cutoff_time);
    END IF;
  ELSE
    v_is_eligible := true;
    v_ineligibility_reason := NULL;
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_stage', COALESCE(v_order.order_stage, 'ORDER_PLACED'),
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'total', v_order.total,
    'subtotal', v_order.subtotal,
    'paid_at', v_order.paid_at,
    'ready_at', v_order.ready_at,
    'collected_at', v_order.collected_at,
    'collected_by', v_order.collected_by,
    'qr_verification_token', COALESCE(v_order.qr_verification_token, v_order.order_number),
    'qr_consumed_at', v_order.qr_consumed_at,
    'created_at', v_order.created_at,
    'is_expired', v_is_expired,
    'customer', jsonb_build_object(
      'id', v_order.customer_id,
      'display_name', COALESCE(v_customer.display_name, 'Customer'),
      'account_type', COALESCE(v_customer.account_type, 'student')
    ),
    'items', COALESCE(v_items, '[]'::jsonb),
    'is_eligible_for_collection', v_is_eligible,
    'ineligibility_reason', v_ineligibility_reason
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
