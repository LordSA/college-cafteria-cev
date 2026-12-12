CREATE OR REPLACE FUNCTION public.reset_daily_category_stock()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
  v_reset_count integer := 0;
  v_today_ist text;
  v_setting_row RECORD;
  v_last_reset text;
BEGIN
  v_today_ist := to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM-DD');

  SELECT value INTO v_setting_row
  FROM public.store_settings
  WHERE key = 'canteen_status'
  FOR UPDATE;

  v_last_reset := COALESCE(v_setting_row.value->>'last_daily_reset_date', '');

  IF v_last_reset = v_today_ist THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_reset', true,
      'reset_count', 0,
      'date_ist', v_today_ist,
      'timestamp', now()
    );
  END IF;

  FOR v_item IN
    SELECT m.id, m.stock_quantity, m.track_inventory
    FROM public.menu_items m
    JOIN public.categories c ON m.category_id = c.id
    WHERE c.daily_reset = true
      AND c.is_active = true
      AND m.is_archived = false
  LOOP
    IF v_item.track_inventory = true THEN
      IF v_item.stock_quantity > 0 THEN
        INSERT INTO public.inventory_logs (menu_item_id, quantity_change, reason, created_at)
        VALUES (v_item.id, -v_item.stock_quantity, 'daily_reset', now());
      END IF;

      UPDATE public.menu_items
      SET stock_quantity = 0,
          is_available = false,
          track_inventory = true,
          updated_at = now()
      WHERE id = v_item.id;
    ELSE
      UPDATE public.menu_items
      SET is_available = true,
          track_inventory = false,
          updated_at = now()
      WHERE id = v_item.id;
    END IF;

    v_reset_count := v_reset_count + 1;
  END LOOP;

  UPDATE public.store_settings
  SET value = jsonb_set(
        jsonb_set(COALESCE(value, '{}'::jsonb), '{last_daily_reset_date}', to_jsonb(v_today_ist)),
        '{last_daily_reset_at}',
        to_jsonb(now()::text)
      ),
      updated_at = now()
  WHERE key = 'canteen_status';

  RETURN jsonb_build_object(
    'success', true,
    'already_reset', false,
    'reset_count', v_reset_count,
    'date_ist', v_today_ist,
    'timestamp', now()
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
