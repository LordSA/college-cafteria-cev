CREATE OR REPLACE FUNCTION public.collect_order(
  p_order_id uuid,
  p_operator_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_collected_at timestamptz := now();
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_INPUT: Order ID is required';
  END IF;

  IF p_operator_id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_INPUT: Operator ID is required';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order % not found', p_order_id;
  END IF;

  IF COALESCE(v_order.order_stage, 'ORDER_PLACED') = 'COLLECTED'
     OR v_order.order_status IN ('COLLECTED', 'completed')
     OR v_order.qr_consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'ERR_ALREADY_COLLECTED: Order % has already been collected at %', v_order.order_number, v_order.collected_at;
  END IF;

  IF v_order.payment_status != 'paid' AND COALESCE(v_order.payment_method, '') != 'pay_later' THEN
    RAISE EXCEPTION 'ERR_ORDER_UNPAID: Cannot collect order % because payment status is "%"', v_order.order_number, v_order.payment_status;
  END IF;

  UPDATE public.orders
  SET order_stage = 'COLLECTED',
      order_status = 'COLLECTED',
      qr_consumed_at = v_collected_at,
      collected_at = v_collected_at,
      collected_by = p_operator_id,
      completed_at = v_collected_at,
      updated_at = v_collected_at
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_stage', 'COLLECTED',
    'order_status', 'COLLECTED',
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'qr_consumed_at', v_collected_at,
    'collected_at', v_collected_at,
    'collected_by', p_operator_id
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
