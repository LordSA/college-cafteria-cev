WITH ranked AS (
  SELECT
    oi.id,
    ROW_NUMBER() OVER (
      PARTITION BY oi.order_id, oi.menu_item_id, oi.item_name, oi.unit_price, oi.quantity, oi.line_total
      ORDER BY oi.created_at ASC, oi.id ASC
    ) AS rn
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
)
DELETE FROM public.order_items oi
USING ranked r
WHERE oi.id = r.id
  AND r.rn > 1;

WITH ranked_menu AS (
  SELECT
    oi.id,
    ROW_NUMBER() OVER (
      PARTITION BY oi.order_id, oi.menu_item_id
      ORDER BY oi.created_at ASC, oi.id ASC
    ) AS rn
  FROM public.order_items oi
  WHERE oi.menu_item_id IS NOT NULL
)
DELETE FROM public.order_items oi
USING ranked_menu rm
WHERE oi.id = rm.id
  AND rm.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_items_order_menu_item
  ON public.order_items (order_id, menu_item_id)
  WHERE menu_item_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.insert_order_items_once(
  p_order_id uuid,
  p_items jsonb
)
RETURNS SETOF public.order_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_count integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_order_id::text));

  SELECT COUNT(*) INTO v_existing_count
  FROM public.order_items
  WHERE order_id = p_order_id;

  IF v_existing_count = 0 AND jsonb_typeof(p_items) = 'array' AND jsonb_array_length(p_items) > 0 THEN
    INSERT INTO public.order_items (
      order_id,
      menu_item_id,
      item_name,
      unit_price,
      quantity,
      line_total
    )
    SELECT
      p_order_id,
      NULLIF(elem->>'menu_item_id', '')::uuid,
      COALESCE(elem->>'item_name', 'Item'),
      COALESCE((elem->>'unit_price')::integer, 0),
      GREATEST(1, COALESCE((elem->>'quantity')::integer, 1)),
      COALESCE((elem->>'line_total')::integer, 0)
    FROM jsonb_array_elements(p_items) AS elem
    ON CONFLICT (order_id, menu_item_id) WHERE menu_item_id IS NOT NULL DO NOTHING;
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.order_items
  WHERE order_id = p_order_id
  ORDER BY created_at ASC, id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.insert_order_items_once(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.insert_order_items_once(uuid, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
