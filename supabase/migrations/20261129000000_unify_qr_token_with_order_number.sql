UPDATE public.orders
SET qr_verification_token = order_number,
    updated_at = now()
WHERE order_number IS NOT NULL
  AND (
    qr_verification_token IS NOT NULL
    OR payment_status = 'paid'
    OR payment_method = 'pay_later'
  )
  AND qr_verification_token IS DISTINCT FROM order_number;

CREATE OR REPLACE FUNCTION public.generate_qr_token()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN 'CAF-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
END;
$$;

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
  v_order_ist_date date;
  v_now_ist timestamp;
BEGIN
  IF p_qr_token IS NULL OR trim(p_qr_token) = '' THEN
    RAISE EXCEPTION 'ERR_INVALID_QR_TOKEN: QR verification token is required';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE qr_verification_token = trim(p_qr_token)
     OR order_number = trim(p_qr_token)
     OR id::text = trim(p_qr_token)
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

  v_now_ist := timezone('Asia/Kolkata', now());
  v_order_ist_date := (timezone('Asia/Kolkata', v_order.created_at))::date;
  IF v_now_ist > (v_order_ist_date::timestamp + interval '22 hours') THEN
    v_is_expired := true;
  END IF;

  IF v_order.payment_status != 'paid' AND v_order.payment_method != 'pay_later' THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order has not been paid yet';
  ELSIF COALESCE(v_order.order_stage, 'ORDER_PLACED') = 'COLLECTED' OR v_order.order_status IN ('COLLECTED', 'completed') OR v_order.qr_consumed_at IS NOT NULL THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order already collected';
  ELSIF v_is_expired THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order pickup pass expired at 10:00 PM IST. Uncollected meal closed.';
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
