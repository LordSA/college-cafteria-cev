-- =====================================================================
-- CAFTERIA — Complete Database Setup (Phases 1 through 4)
-- Paste this entire script into your Supabase SQL Editor and click "Run".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PROFILES & ROLES (Phase 2)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_key text,
  account_type text NOT NULL DEFAULT 'student' CHECK (account_type IN ('student', 'staff')),
  app_role text NOT NULL DEFAULT 'customer' CHECK (app_role IN ('customer', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_app_role ON public.profiles(app_role);
CREATE INDEX IF NOT EXISTS idx_profiles_account_type ON public.profiles(account_type);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS requested_account_type text DEFAULT 'student' CHECK (requested_account_type IN ('student', 'staff')),
  ADD COLUMN IF NOT EXISTS approved_account_type text DEFAULT 'student' CHECK (approved_account_type IN ('student', 'staff')),
  ADD COLUMN IF NOT EXISTS staff_approval_status text DEFAULT 'not_requested' CHECK (staff_approval_status IN ('not_requested', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id AND (p.email IS NULL OR p.email = '');

UPDATE public.profiles
SET requested_account_type = COALESCE(account_type, 'student'),
    approved_account_type = COALESCE(account_type, 'student'),
    staff_approval_status = CASE WHEN account_type = 'staff' THEN 'approved' ELSE 'not_requested' END
WHERE requested_account_type IS NULL OR staff_approval_status IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN requested_account_type SET NOT NULL,
  ALTER COLUMN approved_account_type SET NOT NULL,
  ALTER COLUMN staff_approval_status SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_staff_status ON public.profiles(staff_approval_status);
CREATE INDEX IF NOT EXISTS idx_profiles_approved_type ON public.profiles(approved_account_type);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_type text;
  v_approved_type text;
  v_status text;
BEGIN
  v_requested_type := COALESCE(NEW.raw_user_meta_data->>'account_type', 'student');
  IF v_requested_type NOT IN ('student', 'staff') THEN
    v_requested_type := 'student';
  END IF;

  IF v_requested_type = 'staff' THEN
    v_approved_type := 'student';
    v_status := 'pending';
  ELSE
    v_approved_type := 'student';
    v_status := 'not_requested';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    avatar_key,
    account_type,
    requested_account_type,
    approved_account_type,
    staff_approval_status,
    app_role,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NULL,
    v_approved_type,
    v_requested_type,
    v_approved_type,
    v_status,
    'customer',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.profiles;
DROP FUNCTION IF EXISTS public.protect_profile_roles();

CREATE OR REPLACE FUNCTION public.handle_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_updated_at ON public.profiles;
CREATE TRIGGER trg_profile_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_profile_updated_at();

-- ============================================================================
-- PAY LATER FEATURE
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('testing_wallet', 'counter_cash', 'razorpay', 'pay_later'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pay_later_settled_at timestamptz,
  ADD COLUMN IF NOT EXISTS pay_later_settled_via text;

CREATE INDEX IF NOT EXISTS idx_orders_pay_later ON public.orders(customer_id, payment_method, payment_status);

-- ============================================================================
-- CART ITEM LOCKS & 5-MINUTE RESERVATION SYSTEM
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cart_item_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id text,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_cart_locks_user_item UNIQUE (user_id, menu_item_id),
  CONSTRAINT uq_cart_locks_session_item UNIQUE (session_id, menu_item_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_item_locks_expiry ON public.cart_item_locks(expires_at);
CREATE INDEX IF NOT EXISTS idx_cart_item_locks_item ON public.cart_item_locks(menu_item_id);

ALTER TABLE public.cart_item_locks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow cart item locks access" ON public.cart_item_locks;
CREATE POLICY "Allow cart item locks access"
  ON public.cart_item_locks
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.cleanup_expired_cart_locks()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE l.expires_at < now()
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
  END LOOP;
END;
$$;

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
  v_existing_qty integer := 0;
  v_delta integer := 0;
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

  IF p_user_id IS NOT NULL THEN
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
  ELSE
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
  END IF;

  v_existing_qty := COALESCE(v_existing_qty, 0);
  v_delta := p_quantity - v_existing_qty;

  IF v_delta > 0 AND v_item.track_inventory THEN
    IF v_item.stock_quantity < v_delta THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Only % items remaining in stock', v_item.stock_quantity;
    END IF;

    UPDATE public.menu_items
    SET stock_quantity = stock_quantity - v_delta,
        updated_at = now()
    WHERE id = p_menu_item_id;
  ELSIF v_delta < 0 AND v_item.track_inventory THEN
    UPDATE public.menu_items
    SET stock_quantity = stock_quantity + ABS(v_delta),
        updated_at = now()
    WHERE id = p_menu_item_id;
  END IF;

  v_expires_at := now() + interval '5 minutes';

  IF p_quantity > 0 THEN
    IF p_user_id IS NOT NULL THEN
      INSERT INTO public.cart_item_locks (user_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_user_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (user_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    ELSE
      INSERT INTO public.cart_item_locks (session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (session_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    END IF;
  ELSE
    IF p_user_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
    ELSE
      DELETE FROM public.cart_item_locks WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
    END IF;
  END IF;

  SELECT stock_quantity INTO v_item.stock_quantity FROM public.menu_items WHERE id = p_menu_item_id;

  RETURN jsonb_build_object(
    'success', true,
    'menu_item_id', p_menu_item_id,
    'locked_quantity', p_quantity,
    'remaining_stock', v_item.stock_quantity,
    'expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_menu_item_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
  v_count integer := 0;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE (
      (p_user_id IS NOT NULL AND l.user_id = p_user_id) OR
      (p_session_id IS NOT NULL AND l.session_id = p_session_id)
    )
    AND (p_menu_item_id IS NULL OR l.menu_item_id = p_menu_item_id)
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'released_count', v_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_cart_locks() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.lock_cart_item(uuid, integer, uuid, text) TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.release_cart_locks(uuid, text, uuid) TO authenticated, service_role, anon;

-- ============================================================================
-- PHASE 5: PRODUCTION PAYMENTS, 4-TIER ROLES, TEACHER ID & DATABASE SECURITY
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS teacher_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_profiles_teacher_id'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT uq_profiles_teacher_id UNIQUE (teacher_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_teacher_id ON public.profiles(teacher_id) WHERE teacher_id IS NOT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text;

CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON public.orders(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id ON public.orders(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  razorpay_order_id text NOT NULL,
  razorpay_payment_id text,
  razorpay_signature text,
  amount integer NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  payment_method text NOT NULL DEFAULT 'razorpay',
  error_code text,
  error_description text,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payments_razorpay_order UNIQUE (razorpay_order_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_razorpay_payment ON public.payments(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  processed_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.payment_webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON public.payment_webhook_events(status);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own payments" ON public.payments;
CREATE POLICY "Customers can view own payments"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage payments" ON public.payments;
CREATE POLICY "Admins can manage payments"
  ON public.payments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Service role access for webhook events" ON public.payment_webhook_events;
CREATE POLICY "Service role access for webhook events"
  ON public.payment_webhook_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND app_role IN ('developer', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
BEGIN
  SELECT app_role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF auth.uid() = NEW.id AND (v_caller_role IS NULL OR v_caller_role NOT IN ('developer')) THEN
    IF NEW.app_role IS DISTINCT FROM OLD.app_role THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your app role';
    END IF;

    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your account type directly';
    END IF;

    IF NEW.approved_account_type IS DISTINCT FROM OLD.approved_account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter approved account type';
    END IF;

    IF NEW.staff_approval_status IS DISTINCT FROM OLD.staff_approval_status THEN
      IF NOT (OLD.staff_approval_status IN ('not_requested', 'rejected') AND NEW.staff_approval_status = 'pending') THEN
        RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff approval status';
      END IF;
    END IF;

    IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff review audit fields';
    END IF;
  END IF;

  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_fields();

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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff') THEN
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

GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, text) TO authenticated, service_role;

-- ============================================================================
-- RECONFIGURE ROLES AND ACCOUNT TYPES:
-- Customer: student, staff_t, guest
-- Admin: developer, admin, staff, retail, printer
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_requested_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_approved_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;

UPDATE public.profiles
SET account_type = 'staff_t'
WHERE account_type = 'staff';

UPDATE public.profiles
SET requested_account_type = 'staff_t'
WHERE requested_account_type = 'staff';

UPDATE public.profiles
SET approved_account_type = 'staff_t'
WHERE approved_account_type = 'staff';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_type_check
  CHECK (account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_requested_account_type_check
  CHECK (requested_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approved_account_type_check
  CHECK (approved_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_type text;
  v_approved_type text;
  v_status text;
BEGIN
  v_requested_type := COALESCE(NEW.raw_user_meta_data->>'account_type', 'student');

  IF v_requested_type = 'staff' OR v_requested_type = 'staff_t' THEN
    v_requested_type := 'staff_t';
    v_approved_type := 'student';
    v_status := 'pending';
  ELSIF v_requested_type = 'guest' THEN
    v_requested_type := 'guest';
    v_approved_type := 'guest';
    v_status := 'not_requested';
  ELSE
    v_requested_type := 'student';
    v_approved_type := 'student';
    v_status := 'not_requested';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    avatar_key,
    account_type,
    requested_account_type,
    approved_account_type,
    staff_approval_status,
    app_role,
    teacher_id,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NULL,
    v_approved_type,
    v_requested_type,
    v_approved_type,
    v_status,
    'customer',
    NEW.raw_user_meta_data->>'teacher_id',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      teacher_id = COALESCE(EXCLUDED.teacher_id, public.profiles.teacher_id),
      updated_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_staff_request(
  p_target_user_id uuid,
  p_decision text,
  p_admin_user_id uuid
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_profile public.profiles;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Administrator privileges required';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision: Must be approve or reject';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.profiles
    SET approved_account_type = 'staff_t',
        account_type = 'staff_t',
        staff_approval_status = 'approved',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  ELSE
    UPDATE public.profiles
    SET approved_account_type = 'student',
        account_type = 'student',
        staff_approval_status = 'rejected',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  END IF;

  RETURN v_updated_profile;
END;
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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer') THEN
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



ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND app_role = 'admin'
  );
$$;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own permitted profile" ON public.profiles;
CREATE POLICY "Users can update own permitted profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update profiles" ON public.profiles;
CREATE POLICY "Admins can update profiles"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.review_staff_request(
  p_target_user_id uuid,
  p_decision text,
  p_admin_user_id uuid
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_profile public.profiles;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Administrator privileges required';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision: Must be approve or reject';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.profiles
    SET approved_account_type = 'staff',
        account_type = 'staff',
        staff_approval_status = 'approved',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  ELSE
    UPDATE public.profiles
    SET approved_account_type = 'student',
        account_type = 'student',
        staff_approval_status = 'rejected',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  END IF;

  IF v_updated_profile.id IS NULL THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  RETURN v_updated_profile;
END;
$$;

-- ---------------------------------------------------------------------
-- 2. CATEGORIES & MENU ITEMS (Phase 3)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_active_sort ON public.categories(is_active, sort_order);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  price integer NOT NULL CHECK (price >= 0),
  image_key text,
  is_available boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  track_inventory boolean NOT NULL DEFAULT false,
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_menu_items_category ON public.menu_items(category_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_availability ON public.menu_items(is_available, is_archived);
CREATE INDEX IF NOT EXISTS idx_menu_items_inventory ON public.menu_items(track_inventory, stock_quantity);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active categories" ON public.categories;
CREATE POLICY "Public can view active categories"
  ON public.categories
  FOR SELECT
  TO public
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;
CREATE POLICY "Admins can manage categories"
  ON public.categories
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public can view non-archived menu items" ON public.menu_items;
CREATE POLICY "Public can view non-archived menu items"
  ON public.menu_items
  FOR SELECT
  TO public
  USING (is_archived = false OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage menu items" ON public.menu_items;
CREATE POLICY "Admins can manage menu items"
  ON public.menu_items
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------
-- 3. STORAGE BUCKETS (Phase 3)
-- ---------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'food-images',
  'food-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'profile-images',
  'profile-images',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Public can view food images" ON storage.objects;
CREATE POLICY "Public can view food images"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'food-images');

DROP POLICY IF EXISTS "Admins can upload food images" ON storage.objects;
CREATE POLICY "Admins can upload food images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'food-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can update food images" ON storage.objects;
CREATE POLICY "Admins can update food images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'food-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'food-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins can delete food images" ON storage.objects;
CREATE POLICY "Admins can delete food images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'food-images' AND public.is_admin());

DROP POLICY IF EXISTS "Users can view own profile images" ON storage.objects;
CREATE POLICY "Users can view own profile images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'profile-images'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Users can upload own profile image" ON storage.objects;
CREATE POLICY "Users can upload own profile image"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'profile-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own profile image" ON storage.objects;
CREATE POLICY "Users can update own profile image"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'profile-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'profile-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own profile image" ON storage.objects;
CREATE POLICY "Users can delete own profile image"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'profile-images'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- ---------------------------------------------------------------------
-- 4. ORDERS, ORDER ITEMS & INVENTORY (Phase 4)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_number text NOT NULL UNIQUE,
  order_status text NOT NULL DEFAULT 'pending' CHECK (order_status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'completed', 'cancelled')),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  subtotal integer NOT NULL CHECK (subtotal >= 0),
  total integer NOT NULL CHECK (total >= 0),
  idempotency_key text,
  cancellation_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  preparing_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_orders_customer_idempotency UNIQUE (customer_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(order_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_number ON public.orders(order_number);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  unit_price integer NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total integer NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

CREATE TABLE IF NOT EXISTS public.inventory_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  quantity_change integer NOT NULL,
  reason text NOT NULL CHECK (reason IN ('order_placed', 'order_cancelled', 'manual_adjustment', 'restock')),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_logs_item ON public.inventory_logs(menu_item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_order ON public.inventory_logs(order_id);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own orders" ON public.orders;
CREATE POLICY "Customers can view own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Customers can insert own orders" ON public.orders;
CREATE POLICY "Customers can insert own orders"
  ON public.orders
  FOR INSERT
  TO authenticated
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;
CREATE POLICY "Admins can update orders"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users can view relevant order items" ON public.order_items;
CREATE POLICY "Users can view relevant order items"
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND (o.customer_id = auth.uid() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Users can insert order items for own order" ON public.order_items;
CREATE POLICY "Users can insert order items for own order"
  ON public.order_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can manage order items" ON public.order_items;
CREATE POLICY "Admins can manage order items"
  ON public.order_items
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can view inventory logs" ON public.inventory_logs;
CREATE POLICY "Admins can view inventory logs"
  ON public.inventory_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert inventory logs" ON public.inventory_logs;
CREATE POLICY "Admins can insert inventory logs"
  ON public.inventory_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.generate_order_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date_prefix text;
  v_random_suffix text;
  v_candidate text;
  v_exists boolean;
BEGIN
  v_date_prefix := 'CAF-' || to_char(now(), 'YYMMDD') || '-';
  LOOP
    v_random_suffix := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    v_candidate := v_date_prefix || v_random_suffix;
    SELECT EXISTS (SELECT 1 FROM public.orders WHERE order_number = v_candidate) INTO v_exists;
    IF NOT v_exists THEN
      RETURN v_candidate;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.place_order(
  p_customer_id uuid,
  p_items jsonb,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order record;
  v_order_id uuid;
  v_order_number text;
  v_total integer := 0;
  v_item jsonb;
  v_menu_item record;
  v_req_item_id uuid;
  v_req_qty integer;
  v_line_total integer;
BEGIN
  IF current_user != 'service_role' AND auth.uid() != p_customer_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Caller cannot place order for this customer';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(p_idempotency_key) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = p_customer_id AND idempotency_key = p_idempotency_key;

    IF v_existing_order.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'order_status', v_existing_order.order_status,
        'payment_status', v_existing_order.payment_status,
        'subtotal', v_existing_order.subtotal,
        'total', v_existing_order.total,
        'created_at', v_existing_order.created_at,
        'is_idempotent_replay', true
      );
    END IF;
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ERR_EMPTY_CART: Order must contain at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    IF v_req_qty <= 0 THEN
      RAISE EXCEPTION 'ERR_INVALID_QUANTITY: Item quantity must be positive';
    END IF;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id
    FOR UPDATE;

    IF v_menu_item.id IS NULL OR v_menu_item.is_archived = true THEN
      RAISE EXCEPTION 'ERR_ITEM_NOT_FOUND: Menu item % not found or archived', v_req_item_id;
    END IF;

    IF v_menu_item.is_available = false THEN
      RAISE EXCEPTION 'ERR_ITEM_UNAVAILABLE: Menu item "%" is currently unavailable', v_menu_item.name;
    END IF;

    IF v_menu_item.track_inventory = true THEN
      IF v_menu_item.stock_quantity < v_req_qty THEN
        RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Item "%" only has % available', v_menu_item.name, v_menu_item.stock_quantity;
      END IF;
    END IF;

    v_total := v_total + (v_menu_item.price * v_req_qty);
  END LOOP;

  v_order_number := public.generate_order_number();

  INSERT INTO public.orders (
    customer_id,
    order_number,
    order_status,
    payment_status,
    subtotal,
    total,
    idempotency_key,
    created_at,
    updated_at
  )
  VALUES (
    p_customer_id,
    v_order_number,
    'pending',
    'unpaid',
    v_total,
    v_total,
    NULLIF(p_idempotency_key, ''),
    now(),
    now()
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id;

    v_line_total := v_menu_item.price * v_req_qty;

    INSERT INTO public.order_items (
      order_id,
      menu_item_id,
      item_name,
      unit_price,
      quantity,
      line_total,
      created_at
    )
    VALUES (
      v_order_id,
      v_menu_item.id,
      v_menu_item.name,
      v_menu_item.price,
      v_req_qty,
      v_line_total,
      now()
    );

    IF v_menu_item.track_inventory = true THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity - v_req_qty,
          is_available = CASE WHEN (stock_quantity - v_req_qty) <= 0 THEN false ELSE is_available END,
          updated_at = now()
      WHERE id = v_menu_item.id;

      INSERT INTO public.inventory_logs (
        menu_item_id,
        quantity_change,
        reason,
        order_id,
        actor_id,
        created_at
      )
      VALUES (
        v_menu_item.id,
        -v_req_qty,
        'order_placed',
        v_order_id,
        p_customer_id,
        now()
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
    'subtotal', v_total,
    'total', v_total,
    'created_at', now(),
    'is_idempotent_replay', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_order(
  p_order_id uuid,
  p_user_id uuid,
  p_reason text DEFAULT 'Customer requested cancellation'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_item record;
  v_is_admin boolean;
BEGIN
  v_is_admin := public.is_admin();

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order % does not exist', p_order_id;
  END IF;

  IF NOT v_is_admin AND v_order.customer_id != p_user_id THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: You do not have permission to cancel this order';
  END IF;

  IF v_order.order_status = 'cancelled' THEN
    RAISE EXCEPTION 'ERR_ALREADY_CANCELLED: Order is already cancelled';
  END IF;

  IF v_order.order_status = 'completed' THEN
    RAISE EXCEPTION 'ERR_ALREADY_COMPLETED: Completed orders cannot be cancelled';
  END IF;

  IF NOT v_is_admin AND v_order.order_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'ERR_CANNOT_CANCEL: Orders in "%" status can only be cancelled by canteen staff', v_order.order_status;
  END IF;

  UPDATE public.orders
  SET order_status = 'cancelled',
      cancellation_reason = p_reason,
      cancelled_at = now(),
      cancelled_by = p_user_id,
      updated_at = now()
  WHERE id = p_order_id;

  FOR v_item IN
    SELECT oi.menu_item_id, oi.quantity, mi.track_inventory, mi.name
    FROM public.order_items oi
    LEFT JOIN public.menu_items mi ON mi.id = oi.menu_item_id
    WHERE oi.order_id = p_order_id
  LOOP
    IF v_item.menu_item_id IS NOT NULL AND v_item.track_inventory = true THEN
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
        actor_id,
        created_at
      )
      VALUES (
        v_item.menu_item_id,
        v_item.quantity,
        'order_cancelled',
        p_order_id,
        p_user_id,
        now()
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', 'cancelled',
    'cancellation_reason', p_reason,
    'cancelled_at', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_inventory_stock(
  p_menu_item_id uuid,
  p_stock_quantity integer,
  p_low_stock_threshold integer,
  p_track_inventory boolean,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_stock integer;
  v_qty_change integer;
  v_item record;
BEGIN
  IF NOT public.is_admin() AND current_user != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Admin privileges required to adjust inventory';
  END IF;

  IF p_stock_quantity < 0 THEN
    RAISE EXCEPTION 'ERR_INVALID_STOCK: Stock quantity cannot be negative';
  END IF;

  SELECT * INTO v_item
  FROM public.menu_items
  WHERE id = p_menu_item_id
  FOR UPDATE;

  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ITEM_NOT_FOUND: Menu item % not found', p_menu_item_id;
  END IF;

  v_old_stock := v_item.stock_quantity;
  v_qty_change := p_stock_quantity - v_old_stock;

  UPDATE public.menu_items
  SET stock_quantity = p_stock_quantity,
      low_stock_threshold = p_low_stock_threshold,
      track_inventory = p_track_inventory,
      is_available = CASE WHEN p_track_inventory = true AND p_stock_quantity = 0 THEN false ELSE is_available END,
      updated_at = now()
  WHERE id = p_menu_item_id;

  IF v_qty_change != 0 THEN
    INSERT INTO public.inventory_logs (
      menu_item_id,
      quantity_change,
      reason,
      actor_id,
      created_at
    )
    VALUES (
      p_menu_item_id,
      v_qty_change,
      'manual_adjustment',
      p_actor_id,
      now()
    );
  END IF;

  RETURN jsonb_build_object(
    'id', p_menu_item_id,
    'stock_quantity', p_stock_quantity,
    'low_stock_threshold', p_low_stock_threshold,
    'track_inventory', p_track_inventory,
    'quantity_change', v_qty_change
  );
END;
$$;

-- ==============================================================================
-- PHASE 4.1: TESTING WALLET, QR ORDER VERIFICATION & ORDER COLLECTION
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallets_customer ON public.wallets(customer_id);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.wallets(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  transaction_type text NOT NULL CHECK (transaction_type IN ('credit', 'debit')),
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  reason text NOT NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_wallet ON public.wallet_transactions(wallet_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_customer ON public.wallet_transactions(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_order ON public.wallet_transactions(order_id);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'testing_wallet' CHECK (payment_method IN ('testing_wallet', 'counter_cash', 'razorpay')),
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS qr_verification_token text UNIQUE,
  ADD COLUMN IF NOT EXISTS collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS collected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_qr_token ON public.orders(qr_verification_token);
CREATE INDEX IF NOT EXISTS idx_orders_payment_method ON public.orders(payment_method);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own wallet" ON public.wallets;
CREATE POLICY "Customers can view own wallet"
  ON public.wallets
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage all wallets" ON public.wallets;
CREATE POLICY "Admins can manage all wallets"
  ON public.wallets
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Customers can view own transactions" ON public.wallet_transactions;
CREATE POLICY "Customers can view own transactions"
  ON public.wallet_transactions
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can insert transactions" ON public.wallet_transactions;
CREATE POLICY "Admins can insert transactions"
  ON public.wallet_transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.get_or_create_wallet(
  p_customer_id uuid
)
RETURNS public.wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.wallets;
BEGIN
  IF current_user != 'service_role' AND auth.uid() != p_customer_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Caller cannot access wallet for this customer';
  END IF;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE customer_id = p_customer_id;

  IF v_wallet.id IS NULL THEN
    INSERT INTO public.wallets (customer_id, balance, created_at, updated_at)
    VALUES (p_customer_id, 0, now(), now())
    ON CONFLICT (customer_id) DO UPDATE SET updated_at = now()
    RETURNING * INTO v_wallet;
  END IF;

  RETURN v_wallet;
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_wallet_balance(
  p_customer_id uuid,
  p_amount integer,
  p_type text,
  p_reason text,
  p_actor_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.wallets;
  v_new_balance integer;
  v_tx_id uuid;
BEGIN
  IF current_user != 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Admin privileges required to adjust wallet balance';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'ERR_INVALID_AMOUNT: Adjustment amount must be greater than zero';
  END IF;

  IF p_type NOT IN ('credit', 'debit') THEN
    RAISE EXCEPTION 'ERR_INVALID_TYPE: Transaction type must be credit or debit';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'ERR_REASON_REQUIRED: A valid reason is required for wallet adjustments';
  END IF;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  IF v_wallet.id IS NULL THEN
    INSERT INTO public.wallets (customer_id, balance, created_at, updated_at)
    VALUES (p_customer_id, 0, now(), now())
    RETURNING * INTO v_wallet;
  END IF;

  IF p_type = 'credit' THEN
    v_new_balance := v_wallet.balance + p_amount;
  ELSE
    IF v_wallet.balance < p_amount THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_FUNDS: Wallet balance (% paise) is insufficient for debit of % paise', v_wallet.balance, p_amount;
    END IF;
    v_new_balance := v_wallet.balance - p_amount;
  END IF;

  UPDATE public.wallets
  SET balance = v_new_balance,
      updated_at = now()
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_transactions (
    wallet_id,
    customer_id,
    amount,
    transaction_type,
    balance_after,
    reason,
    actor_id,
    created_at
  )
  VALUES (
    v_wallet.id,
    p_customer_id,
    p_amount,
    p_type,
    v_new_balance,
    trim(p_reason),
    p_actor_id,
    now()
  )
  RETURNING id INTO v_tx_id;

  RETURN jsonb_build_object(
    'wallet_id', v_wallet.id,
    'customer_id', p_customer_id,
    'previous_balance', v_wallet.balance,
    'new_balance', v_new_balance,
    'amount', p_amount,
    'transaction_type', p_type,
    'transaction_id', v_tx_id,
    'reason', trim(p_reason),
    'adjusted_at', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_qr_token()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_candidate text;
  v_exists boolean;
BEGIN
  LOOP
    v_candidate := 'CAF-QR-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 12));
    SELECT EXISTS (SELECT 1 FROM public.orders WHERE qr_verification_token = v_candidate) INTO v_exists;
    IF NOT v_exists THEN
      RETURN v_candidate;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.pay_order_with_wallet(
  p_customer_id uuid,
  p_items jsonb,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order record;
  v_order_id uuid;
  v_order_number text;
  v_qr_token text;
  v_total integer := 0;
  v_item jsonb;
  v_menu_item record;
  v_req_item_id uuid;
  v_req_qty integer;
  v_line_total integer;
  v_wallet public.wallets;
  v_new_balance integer;
BEGIN
  IF current_user != 'service_role' AND auth.uid() != p_customer_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Caller cannot place order for this customer';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(p_idempotency_key) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = p_customer_id AND idempotency_key = p_idempotency_key;

    IF v_existing_order.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'order_status', v_existing_order.order_status,
        'payment_status', v_existing_order.payment_status,
        'payment_method', v_existing_order.payment_method,
        'qr_verification_token', v_existing_order.qr_verification_token,
        'subtotal', v_existing_order.subtotal,
        'total', v_existing_order.total,
        'created_at', v_existing_order.created_at,
        'is_idempotent_replay', true
      );
    END IF;
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ERR_EMPTY_CART: Order must contain at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    IF v_req_qty <= 0 THEN
      RAISE EXCEPTION 'ERR_INVALID_QUANTITY: Item quantity must be positive';
    END IF;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id
    FOR UPDATE;

    IF v_menu_item.id IS NULL OR v_menu_item.is_archived = true THEN
      RAISE EXCEPTION 'ERR_ITEM_NOT_FOUND: Menu item % not found or archived', v_req_item_id;
    END IF;

    IF v_menu_item.is_available = false THEN
      RAISE EXCEPTION 'ERR_ITEM_UNAVAILABLE: Menu item "%" is currently unavailable', v_menu_item.name;
    END IF;

    IF v_menu_item.track_inventory = true THEN
      IF v_menu_item.stock_quantity < v_req_qty THEN
        RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Item "%" only has % available', v_menu_item.name, v_menu_item.stock_quantity;
      END IF;
    END IF;

    v_total := v_total + (v_menu_item.price * v_req_qty);
  END LOOP;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  IF v_wallet.id IS NULL THEN
    INSERT INTO public.wallets (customer_id, balance, created_at, updated_at)
    VALUES (p_customer_id, 0, now(), now())
    RETURNING * INTO v_wallet;
  END IF;

  IF v_wallet.balance < v_total THEN
    RAISE EXCEPTION 'ERR_INSUFFICIENT_FUNDS: Wallet balance of ₹% is insufficient for total ₹%',
      (v_wallet.balance::numeric / 100)::text,
      (v_total::numeric / 100)::text;
  END IF;

  v_new_balance := v_wallet.balance - v_total;
  v_order_number := public.generate_order_number();
  v_qr_token := public.generate_qr_token();

  INSERT INTO public.orders (
    customer_id,
    order_number,
    order_status,
    payment_status,
    payment_method,
    paid_at,
    qr_verification_token,
    subtotal,
    total,
    idempotency_key,
    confirmed_at,
    created_at,
    updated_at
  )
  VALUES (
    p_customer_id,
    v_order_number,
    'confirmed',
    'paid',
    'testing_wallet',
    now(),
    v_qr_token,
    v_total,
    v_total,
    NULLIF(p_idempotency_key, ''),
    now(),
    now(),
    now()
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id;

    v_line_total := v_menu_item.price * v_req_qty;

    INSERT INTO public.order_items (
      order_id,
      menu_item_id,
      item_name,
      unit_price,
      quantity,
      line_total,
      created_at
    )
    VALUES (
      v_order_id,
      v_menu_item.id,
      v_menu_item.name,
      v_menu_item.price,
      v_req_qty,
      v_line_total,
      now()
    );

    IF v_menu_item.track_inventory = true THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity - v_req_qty,
          is_available = CASE WHEN (stock_quantity - v_req_qty) <= 0 THEN false ELSE is_available END,
          updated_at = now()
      WHERE id = v_menu_item.id;

      INSERT INTO public.inventory_logs (
        menu_item_id,
        quantity_change,
        reason,
        order_id,
        actor_id,
        created_at
      )
      VALUES (
        v_menu_item.id,
        -v_req_qty,
        'order_placed',
        v_order_id,
        p_customer_id,
        now()
      );
    END IF;
  END LOOP;

  UPDATE public.wallets
  SET balance = v_new_balance,
      updated_at = now()
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_transactions (
    wallet_id,
    customer_id,
    amount,
    transaction_type,
    balance_after,
    reason,
    order_id,
    actor_id,
    created_at
  )
  VALUES (
    v_wallet.id,
    p_customer_id,
    v_total,
    'debit',
    v_new_balance,
    'Order payment: ' || v_order_number,
    v_order_id,
    p_customer_id,
    now()
  );

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'order_status', 'confirmed',
    'payment_status', 'paid',
    'payment_method', 'testing_wallet',
    'qr_verification_token', v_qr_token,
    'subtotal', v_total,
    'total', v_total,
    'wallet_balance_after', v_new_balance,
    'created_at', now(),
    'is_idempotent_replay', false
  );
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
BEGIN
  IF current_user != 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Admin privileges required to verify QR tokens';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE qr_verification_token = trim(p_qr_token);

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_INVALID_QR_TOKEN: Order with provided QR verification token was not found';
  END IF;

  SELECT display_name, account_type INTO v_customer
  FROM public.profiles
  WHERE id = v_order.customer_id;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', oi.id,
      'menu_item_id', oi.menu_item_id,
      'item_name', oi.item_name,
      'unit_price', oi.unit_price,
      'quantity', oi.quantity,
      'line_total', oi.line_total
    )
  ) INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'total', v_order.total,
    'subtotal', v_order.subtotal,
    'paid_at', v_order.paid_at,
    'collected_at', v_order.collected_at,
    'collected_by', v_order.collected_by,
    'qr_verification_token', v_order.qr_verification_token,
    'created_at', v_order.created_at,
    'customer', jsonb_build_object(
      'id', v_order.customer_id,
      'display_name', COALESCE(v_customer.display_name, 'Customer'),
      'account_type', COALESCE(v_customer.account_type, 'student')
    ),
    'items', COALESCE(v_items, '[]'::jsonb),
    'is_eligible_for_collection', (v_order.payment_status = 'paid' AND v_order.order_status != 'completed' AND v_order.order_status != 'cancelled')
  );
END;
$$;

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
BEGIN
  IF current_user != 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Admin privileges required to collect orders';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order % not found', p_order_id;
  END IF;

  IF v_order.order_status = 'completed' THEN
    RAISE EXCEPTION 'ERR_ALREADY_COLLECTED: Order % has already been collected at %', v_order.order_number, v_order.collected_at;
  END IF;

  IF v_order.order_status = 'cancelled' THEN
    RAISE EXCEPTION 'ERR_ORDER_CANCELLED: Cannot collect cancelled order %', v_order.order_number;
  END IF;

  IF v_order.payment_status != 'paid' THEN
    RAISE EXCEPTION 'ERR_ORDER_UNPAID: Cannot collect order % because payment status is "%"', v_order.order_number, v_order.payment_status;
  END IF;

  UPDATE public.orders
  SET order_status = 'completed',
      collected_at = now(),
      collected_by = p_operator_id,
      completed_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', 'completed',
    'payment_status', v_order.payment_status,
    'collected_at', now(),
    'collected_by', p_operator_id
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- EXPLICIT FOREIGN KEYS FOR POSTGREST SCHEMA CACHE (PROFILES RELATIONSHIPS)
-- -----------------------------------------------------------------------------

INSERT INTO public.profiles (id, display_name, account_type, app_role)
SELECT DISTINCT o.customer_id, 'Customer', 'student', 'customer'
FROM public.orders o
WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = o.customer_id)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, display_name, account_type, app_role)
SELECT DISTINCT w.customer_id, 'Customer', 'student', 'customer'
FROM public.wallets w
WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = w.customer_id)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_customer_profile'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT fk_orders_customer_profile
      FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_wallets_customer_profile'
  ) THEN
    ALTER TABLE public.wallets
      ADD CONSTRAINT fk_wallets_customer_profile
      FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_wallet_tx_customer_profile'
  ) THEN
    ALTER TABLE public.wallet_transactions
      ADD CONSTRAINT fk_wallet_tx_customer_profile
      FOREIGN KEY (customer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- PHASE 4.2: STRICT ORDER STAGES (ORDER_PLACED, READY_TO_PICK, COLLECTED) & QR LIFECYCLE
-- -----------------------------------------------------------------------------

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_stage text NOT NULL DEFAULT 'ORDER_PLACED'
  CHECK (order_stage IN ('ORDER_PLACED', 'READY_TO_PICK', 'COLLECTED'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS qr_consumed_at timestamptz;

UPDATE public.orders
SET order_stage = CASE
  WHEN order_status = 'ready_for_pickup' THEN 'READY_TO_PICK'
  WHEN order_status = 'completed' THEN 'COLLECTED'
  ELSE 'ORDER_PLACED'
END,
qr_consumed_at = CASE
  WHEN order_status = 'completed' THEN COALESCE(collected_at, completed_at, now())
  ELSE NULL
END
WHERE order_stage IS NULL OR order_stage = 'ORDER_PLACED';

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN ('ORDER_PLACED', 'READY_TO_PICK', 'COLLECTED', 'pending', 'confirmed', 'preparing', 'ready_for_pickup', 'completed', 'cancelled'));

CREATE INDEX IF NOT EXISTS idx_orders_stage ON public.orders(order_stage, created_at DESC);

CREATE OR REPLACE FUNCTION public.mark_order_ready(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order % not found', p_order_id;
  END IF;

  IF v_order.order_stage = 'COLLECTED' THEN
    RAISE EXCEPTION 'ERR_ALREADY_COLLECTED: Order % has already been collected', v_order.order_number;
  END IF;

  IF v_order.order_stage = 'READY_TO_PICK' THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_stage', 'READY_TO_PICK',
      'order_status', 'READY_TO_PICK',
      'ready_at', v_order.ready_at
    );
  END IF;

  IF v_order.payment_status != 'paid' THEN
    RAISE EXCEPTION 'ERR_ORDER_UNPAID: Cannot mark unpaid order % as ready to pick', v_order.order_number;
  END IF;

  UPDATE public.orders
  SET order_stage = 'READY_TO_PICK',
      order_status = 'READY_TO_PICK',
      ready_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_stage', 'READY_TO_PICK',
    'order_status', 'READY_TO_PICK',
    'ready_at', now()
  );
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
BEGIN
  IF p_qr_token IS NULL OR trim(p_qr_token) = '' THEN
    RAISE EXCEPTION 'ERR_INVALID_QR_TOKEN: QR verification token is required';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE qr_verification_token = trim(p_qr_token);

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

  IF v_order.payment_status != 'paid' THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order has not been paid yet';
  ELSIF v_order.order_stage = 'COLLECTED' OR v_order.qr_consumed_at IS NOT NULL THEN
    v_is_eligible := false;
    v_ineligibility_reason := 'Order already collected';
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
    'qr_verification_token', v_order.qr_verification_token,
    'qr_consumed_at', v_order.qr_consumed_at,
    'created_at', v_order.created_at,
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

  IF v_order.order_stage = 'COLLECTED' OR v_order.qr_consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'ERR_ALREADY_COLLECTED: Order % has already been collected at %', v_order.order_number, v_order.collected_at;
  END IF;

  IF v_order.payment_status != 'paid' THEN
    RAISE EXCEPTION 'ERR_ORDER_UNPAID: Cannot collect order % because payment status is "%"', v_order.order_number, v_order.payment_status;
  END IF;

  UPDATE public.orders
  SET order_stage = 'COLLECTED',
      order_status = 'COLLECTED',
      qr_consumed_at = now(),
      collected_at = now(),
      collected_by = p_operator_id,
      completed_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_stage', 'COLLECTED',
    'order_status', 'COLLECTED',
    'payment_status', v_order.payment_status,
    'qr_consumed_at', now(),
    'collected_at', now(),
    'collected_by', p_operator_id
  );
END;
$$;

-- ============================================================================
-- MIGRATION 0008: Remove profile role/position locking trigger
-- ============================================================================
DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.profiles;
DROP FUNCTION IF EXISTS public.protect_profile_roles();

CREATE OR REPLACE FUNCTION public.handle_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_updated_at ON public.profiles;
CREATE TRIGGER trg_profile_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_profile_updated_at();

-- ============================================================================
-- PAY LATER FEATURE
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('testing_wallet', 'counter_cash', 'razorpay', 'pay_later'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pay_later_settled_at timestamptz,
  ADD COLUMN IF NOT EXISTS pay_later_settled_via text;

CREATE INDEX IF NOT EXISTS idx_orders_pay_later ON public.orders(customer_id, payment_method, payment_status);

-- ============================================================================
-- CART ITEM LOCKS & 5-MINUTE RESERVATION SYSTEM
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cart_item_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id text,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_cart_locks_user_item UNIQUE (user_id, menu_item_id),
  CONSTRAINT uq_cart_locks_session_item UNIQUE (session_id, menu_item_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_item_locks_expiry ON public.cart_item_locks(expires_at);
CREATE INDEX IF NOT EXISTS idx_cart_item_locks_item ON public.cart_item_locks(menu_item_id);

ALTER TABLE public.cart_item_locks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow cart item locks access" ON public.cart_item_locks;
CREATE POLICY "Allow cart item locks access"
  ON public.cart_item_locks
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.cleanup_expired_cart_locks()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE l.expires_at < now()
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
  END LOOP;
END;
$$;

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
  v_existing_qty integer := 0;
  v_delta integer := 0;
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

  IF p_user_id IS NOT NULL THEN
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
  ELSE
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
  END IF;

  v_existing_qty := COALESCE(v_existing_qty, 0);
  v_delta := p_quantity - v_existing_qty;

  IF v_delta > 0 AND v_item.track_inventory THEN
    IF v_item.stock_quantity < v_delta THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Only % items remaining in stock', v_item.stock_quantity;
    END IF;

    UPDATE public.menu_items
    SET stock_quantity = stock_quantity - v_delta,
        updated_at = now()
    WHERE id = p_menu_item_id;
  ELSIF v_delta < 0 AND v_item.track_inventory THEN
    UPDATE public.menu_items
    SET stock_quantity = stock_quantity + ABS(v_delta),
        updated_at = now()
    WHERE id = p_menu_item_id;
  END IF;

  v_expires_at := now() + interval '5 minutes';

  IF p_quantity > 0 THEN
    IF p_user_id IS NOT NULL THEN
      INSERT INTO public.cart_item_locks (user_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_user_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (user_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    ELSE
      INSERT INTO public.cart_item_locks (session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (session_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    END IF;
  ELSE
    IF p_user_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
    ELSE
      DELETE FROM public.cart_item_locks WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
    END IF;
  END IF;

  SELECT stock_quantity INTO v_item.stock_quantity FROM public.menu_items WHERE id = p_menu_item_id;

  RETURN jsonb_build_object(
    'success', true,
    'menu_item_id', p_menu_item_id,
    'locked_quantity', p_quantity,
    'remaining_stock', v_item.stock_quantity,
    'expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_menu_item_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
  v_count integer := 0;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE (
      (p_user_id IS NOT NULL AND l.user_id = p_user_id) OR
      (p_session_id IS NOT NULL AND l.session_id = p_session_id)
    )
    AND (p_menu_item_id IS NULL OR l.menu_item_id = p_menu_item_id)
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'released_count', v_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_cart_locks() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.lock_cart_item(uuid, integer, uuid, text) TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.release_cart_locks(uuid, text, uuid) TO authenticated, service_role, anon;

-- ============================================================================
-- PHASE 5: PRODUCTION PAYMENTS, 4-TIER ROLES, TEACHER ID & DATABASE SECURITY
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS teacher_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_profiles_teacher_id'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT uq_profiles_teacher_id UNIQUE (teacher_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_teacher_id ON public.profiles(teacher_id) WHERE teacher_id IS NOT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text;

CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON public.orders(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id ON public.orders(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  razorpay_order_id text NOT NULL,
  razorpay_payment_id text,
  razorpay_signature text,
  amount integer NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  payment_method text NOT NULL DEFAULT 'razorpay',
  error_code text,
  error_description text,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payments_razorpay_order UNIQUE (razorpay_order_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_razorpay_payment ON public.payments(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  processed_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.payment_webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON public.payment_webhook_events(status);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own payments" ON public.payments;
CREATE POLICY "Customers can view own payments"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage payments" ON public.payments;
CREATE POLICY "Admins can manage payments"
  ON public.payments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Service role access for webhook events" ON public.payment_webhook_events;
CREATE POLICY "Service role access for webhook events"
  ON public.payment_webhook_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND app_role IN ('developer', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
BEGIN
  SELECT app_role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF auth.uid() = NEW.id AND (v_caller_role IS NULL OR v_caller_role NOT IN ('developer')) THEN
    IF NEW.app_role IS DISTINCT FROM OLD.app_role THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your app role';
    END IF;

    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your account type directly';
    END IF;

    IF NEW.approved_account_type IS DISTINCT FROM OLD.approved_account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter approved account type';
    END IF;

    IF NEW.staff_approval_status IS DISTINCT FROM OLD.staff_approval_status THEN
      IF NOT (OLD.staff_approval_status IN ('not_requested', 'rejected') AND NEW.staff_approval_status = 'pending') THEN
        RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff approval status';
      END IF;
    END IF;

    IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff review audit fields';
    END IF;
  END IF;

  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_fields();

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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff') THEN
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

GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, text) TO authenticated, service_role;

-- ============================================================================
-- RECONFIGURE ROLES AND ACCOUNT TYPES:
-- Customer: student, staff_t, guest
-- Admin: developer, admin, staff, retail, printer
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_requested_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_approved_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;

UPDATE public.profiles
SET account_type = 'staff_t'
WHERE account_type = 'staff';

UPDATE public.profiles
SET requested_account_type = 'staff_t'
WHERE requested_account_type = 'staff';

UPDATE public.profiles
SET approved_account_type = 'staff_t'
WHERE approved_account_type = 'staff';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_type_check
  CHECK (account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_requested_account_type_check
  CHECK (requested_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approved_account_type_check
  CHECK (approved_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_type text;
  v_approved_type text;
  v_status text;
BEGIN
  v_requested_type := COALESCE(NEW.raw_user_meta_data->>'account_type', 'student');

  IF v_requested_type = 'staff' OR v_requested_type = 'staff_t' THEN
    v_requested_type := 'staff_t';
    v_approved_type := 'student';
    v_status := 'pending';
  ELSIF v_requested_type = 'guest' THEN
    v_requested_type := 'guest';
    v_approved_type := 'guest';
    v_status := 'not_requested';
  ELSE
    v_requested_type := 'student';
    v_approved_type := 'student';
    v_status := 'not_requested';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    avatar_key,
    account_type,
    requested_account_type,
    approved_account_type,
    staff_approval_status,
    app_role,
    teacher_id,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NULL,
    v_approved_type,
    v_requested_type,
    v_approved_type,
    v_status,
    'customer',
    NEW.raw_user_meta_data->>'teacher_id',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      teacher_id = COALESCE(EXCLUDED.teacher_id, public.profiles.teacher_id),
      updated_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_staff_request(
  p_target_user_id uuid,
  p_decision text,
  p_admin_user_id uuid
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_profile public.profiles;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Administrator privileges required';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision: Must be approve or reject';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.profiles
    SET approved_account_type = 'staff_t',
        account_type = 'staff_t',
        staff_approval_status = 'approved',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  ELSE
    UPDATE public.profiles
    SET approved_account_type = 'student',
        account_type = 'student',
        staff_approval_status = 'rejected',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  END IF;

  RETURN v_updated_profile;
END;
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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer') THEN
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



-- ============================================================================
-- PAY LATER FEATURE
-- ============================================================================
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('testing_wallet', 'counter_cash', 'razorpay', 'pay_later'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pay_later_settled_at timestamptz,
  ADD COLUMN IF NOT EXISTS pay_later_settled_via text;

CREATE INDEX IF NOT EXISTS idx_orders_pay_later ON public.orders(customer_id, payment_method, payment_status);

-- ============================================================================
-- CART ITEM LOCKS & 5-MINUTE RESERVATION SYSTEM
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cart_item_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id text,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_cart_locks_user_item UNIQUE (user_id, menu_item_id),
  CONSTRAINT uq_cart_locks_session_item UNIQUE (session_id, menu_item_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_item_locks_expiry ON public.cart_item_locks(expires_at);
CREATE INDEX IF NOT EXISTS idx_cart_item_locks_item ON public.cart_item_locks(menu_item_id);

ALTER TABLE public.cart_item_locks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow cart item locks access" ON public.cart_item_locks;
CREATE POLICY "Allow cart item locks access"
  ON public.cart_item_locks
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.cleanup_expired_cart_locks()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE l.expires_at < now()
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
  END LOOP;
END;
$$;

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
  v_existing_qty integer := 0;
  v_delta integer := 0;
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

  IF p_user_id IS NOT NULL THEN
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
  ELSE
    SELECT quantity INTO v_existing_qty
    FROM public.cart_item_locks
    WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
  END IF;

  v_existing_qty := COALESCE(v_existing_qty, 0);
  v_delta := p_quantity - v_existing_qty;

  IF v_delta > 0 AND v_item.track_inventory THEN
    IF v_item.stock_quantity < v_delta THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Only % items remaining in stock', v_item.stock_quantity;
    END IF;

    UPDATE public.menu_items
    SET stock_quantity = stock_quantity - v_delta,
        updated_at = now()
    WHERE id = p_menu_item_id;
  ELSIF v_delta < 0 AND v_item.track_inventory THEN
    UPDATE public.menu_items
    SET stock_quantity = stock_quantity + ABS(v_delta),
        updated_at = now()
    WHERE id = p_menu_item_id;
  END IF;

  v_expires_at := now() + interval '5 minutes';

  IF p_quantity > 0 THEN
    IF p_user_id IS NOT NULL THEN
      INSERT INTO public.cart_item_locks (user_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_user_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (user_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    ELSE
      INSERT INTO public.cart_item_locks (session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (session_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    END IF;
  ELSE
    IF p_user_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
    ELSE
      DELETE FROM public.cart_item_locks WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
    END IF;
  END IF;

  SELECT stock_quantity INTO v_item.stock_quantity FROM public.menu_items WHERE id = p_menu_item_id;

  RETURN jsonb_build_object(
    'success', true,
    'menu_item_id', p_menu_item_id,
    'locked_quantity', p_quantity,
    'remaining_stock', v_item.stock_quantity,
    'expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_menu_item_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lock record;
  v_count integer := 0;
BEGIN
  FOR v_lock IN
    SELECT l.id, l.menu_item_id, l.quantity, m.track_inventory
    FROM public.cart_item_locks l
    JOIN public.menu_items m ON m.id = l.menu_item_id
    WHERE (
      (p_user_id IS NOT NULL AND l.user_id = p_user_id) OR
      (p_session_id IS NOT NULL AND l.session_id = p_session_id)
    )
    AND (p_menu_item_id IS NULL OR l.menu_item_id = p_menu_item_id)
    FOR UPDATE OF l
  LOOP
    IF v_lock.track_inventory THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity + v_lock.quantity,
          updated_at = now()
      WHERE id = v_lock.menu_item_id;
    END IF;

    DELETE FROM public.cart_item_locks WHERE id = v_lock.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'released_count', v_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_cart_locks() TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.lock_cart_item(uuid, integer, uuid, text) TO authenticated, service_role, anon;
GRANT EXECUTE ON FUNCTION public.release_cart_locks(uuid, text, uuid) TO authenticated, service_role, anon;

-- ============================================================================
-- PHASE 5: PRODUCTION PAYMENTS, 4-TIER ROLES, TEACHER ID & DATABASE SECURITY
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS teacher_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_profiles_teacher_id'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT uq_profiles_teacher_id UNIQUE (teacher_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_teacher_id ON public.profiles(teacher_id) WHERE teacher_id IS NOT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text;

CREATE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON public.orders(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id ON public.orders(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  razorpay_order_id text NOT NULL,
  razorpay_payment_id text,
  razorpay_signature text,
  amount integer NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  payment_method text NOT NULL DEFAULT 'razorpay',
  error_code text,
  error_description text,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payments_razorpay_order UNIQUE (razorpay_order_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_razorpay_payment ON public.payments(razorpay_payment_id);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  processed_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_event_id ON public.payment_webhook_events(event_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON public.payment_webhook_events(status);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own payments" ON public.payments;
CREATE POLICY "Customers can view own payments"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage payments" ON public.payments;
CREATE POLICY "Admins can manage payments"
  ON public.payments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Service role access for webhook events" ON public.payment_webhook_events;
CREATE POLICY "Service role access for webhook events"
  ON public.payment_webhook_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND app_role IN ('developer', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role text;
BEGIN
  SELECT app_role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid();

  IF auth.uid() = NEW.id AND (v_caller_role IS NULL OR v_caller_role NOT IN ('developer')) THEN
    IF NEW.app_role IS DISTINCT FROM OLD.app_role THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your app role';
    END IF;

    IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter your account type directly';
    END IF;

    IF NEW.approved_account_type IS DISTINCT FROM OLD.approved_account_type THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You are not authorized to alter approved account type';
    END IF;

    IF NEW.staff_approval_status IS DISTINCT FROM OLD.staff_approval_status THEN
      IF NOT (OLD.staff_approval_status IN ('not_requested', 'rejected') AND NEW.staff_approval_status = 'pending') THEN
        RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff approval status';
      END IF;
    END IF;

    IF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN: You cannot alter staff review audit fields';
    END IF;
  END IF;

  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_fields();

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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff') THEN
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

GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, text) TO authenticated, service_role;

-- ============================================================================
-- RECONFIGURE ROLES AND ACCOUNT TYPES:
-- Customer: student, staff_t, guest
-- Admin: developer, admin, staff, retail, printer
-- ============================================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_requested_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_approved_account_type_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_app_role_check;

UPDATE public.profiles
SET account_type = 'staff_t'
WHERE account_type = 'staff';

UPDATE public.profiles
SET requested_account_type = 'staff_t'
WHERE requested_account_type = 'staff';

UPDATE public.profiles
SET approved_account_type = 'staff_t'
WHERE approved_account_type = 'staff';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_type_check
  CHECK (account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_requested_account_type_check
  CHECK (requested_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approved_account_type_check
  CHECK (approved_account_type IN ('student', 'staff_t', 'guest'));

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_app_role_check
  CHECK (app_role IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_type text;
  v_approved_type text;
  v_status text;
BEGIN
  v_requested_type := COALESCE(NEW.raw_user_meta_data->>'account_type', 'student');

  IF v_requested_type = 'staff' OR v_requested_type = 'staff_t' THEN
    v_requested_type := 'staff_t';
    v_approved_type := 'student';
    v_status := 'pending';
  ELSIF v_requested_type = 'guest' THEN
    v_requested_type := 'guest';
    v_approved_type := 'guest';
    v_status := 'not_requested';
  ELSE
    v_requested_type := 'student';
    v_approved_type := 'student';
    v_status := 'not_requested';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    avatar_key,
    account_type,
    requested_account_type,
    approved_account_type,
    staff_approval_status,
    app_role,
    teacher_id,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NULL,
    v_approved_type,
    v_requested_type,
    v_approved_type,
    v_status,
    'customer',
    NEW.raw_user_meta_data->>'teacher_id',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      teacher_id = COALESCE(EXCLUDED.teacher_id, public.profiles.teacher_id),
      updated_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_staff_request(
  p_target_user_id uuid,
  p_decision text,
  p_admin_user_id uuid
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_profile public.profiles;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Administrator privileges required';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision: Must be approve or reject';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.profiles
    SET approved_account_type = 'staff_t',
        account_type = 'staff_t',
        staff_approval_status = 'approved',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  ELSE
    UPDATE public.profiles
    SET approved_account_type = 'student',
        account_type = 'student',
        staff_approval_status = 'rejected',
        reviewed_by = p_admin_user_id,
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_target_user_id
    RETURNING * INTO v_updated_profile;
  END IF;

  RETURN v_updated_profile;
END;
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
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'developer' AND auth.jwt()->>'role' != 'service_role' THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Only developers can modify user roles';
  END IF;

  IF p_new_role NOT IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer') THEN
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




-- ==============================================================================
-- Migration 20261124000000: Remove Teacher ID and Fix Cart Stock Locks Non-Mutating
-- ==============================================================================

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS uq_profiles_teacher_id;
DROP INDEX IF EXISTS public.idx_profiles_teacher_id;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS teacher_id;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    display_name,
    avatar_key,
    account_type,
    requested_account_type,
    approved_account_type,
    staff_approval_status,
    app_role,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NULL,
    'student',
    'student',
    'student',
    'not_requested',
    'customer',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      updated_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_cart_locks()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.cart_item_locks
  WHERE expires_at < now();
END;
$$;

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
  v_available integer := 0;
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

  IF v_item.track_inventory THEN
    SELECT COALESCE(SUM(quantity), 0) INTO v_other_locks
    FROM public.cart_item_locks
    WHERE menu_item_id = p_menu_item_id
      AND expires_at > now()
      AND (
        (p_user_id IS NOT NULL AND (user_id IS NULL OR user_id != p_user_id))
        OR (p_user_id IS NULL AND p_session_id IS NOT NULL AND (session_id IS NULL OR session_id != p_session_id))
      );

    v_available := v_item.stock_quantity - v_other_locks;

    IF p_quantity > v_available THEN
      RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Only % items remaining in stock (available: %)', v_item.stock_quantity, GREATEST(0, v_available);
    END IF;
  END IF;

  v_expires_at := now() + interval '5 minutes';

  IF p_quantity > 0 THEN
    IF p_user_id IS NOT NULL THEN
      INSERT INTO public.cart_item_locks (user_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_user_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (user_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    ELSE
      INSERT INTO public.cart_item_locks (session_id, menu_item_id, quantity, expires_at, updated_at)
      VALUES (p_session_id, p_menu_item_id, p_quantity, v_expires_at, now())
      ON CONFLICT (session_id, menu_item_id)
      DO UPDATE SET quantity = p_quantity, expires_at = v_expires_at, updated_at = now();
    END IF;
  ELSE
    IF p_user_id IS NOT NULL THEN
      DELETE FROM public.cart_item_locks WHERE user_id = p_user_id AND menu_item_id = p_menu_item_id;
    ELSE
      DELETE FROM public.cart_item_locks WHERE session_id = p_session_id AND menu_item_id = p_menu_item_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'menu_item_id', p_menu_item_id,
    'locked_quantity', p_quantity,
    'remaining_stock', GREATEST(0, v_item.stock_quantity - p_quantity - v_other_locks),
    'expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_cart_locks(
  p_user_id uuid DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_menu_item_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  WITH deleted AS (
    DELETE FROM public.cart_item_locks
    WHERE (
      (p_user_id IS NOT NULL AND user_id = p_user_id) OR
      (p_session_id IS NOT NULL AND session_id = p_session_id)
    )
    AND (p_menu_item_id IS NULL OR menu_item_id = p_menu_item_id)
    RETURNING id
  )
  SELECT count(*) INTO v_count FROM deleted;

  RETURN jsonb_build_object(
    'success', true,
    'released_count', v_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.place_order(
  p_customer_id uuid,
  p_items jsonb,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order record;
  v_order_id uuid;
  v_order_number text;
  v_total integer := 0;
  v_item jsonb;
  v_menu_item record;
  v_req_item_id uuid;
  v_req_qty integer;
  v_line_total integer;
BEGIN
  IF current_user != 'service_role' AND auth.uid() != p_customer_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ERR_UNAUTHORIZED: Caller cannot place order for this customer';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(p_idempotency_key) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = p_customer_id AND idempotency_key = p_idempotency_key;

    IF v_existing_order.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'order_status', v_existing_order.order_status,
        'payment_status', v_existing_order.payment_status,
        'subtotal', v_existing_order.subtotal,
        'total', v_existing_order.total,
        'created_at', v_existing_order.created_at,
        'is_idempotent_replay', true
      );
    END IF;
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ERR_EMPTY_CART: Order must contain at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    IF v_req_qty <= 0 THEN
      RAISE EXCEPTION 'ERR_INVALID_QUANTITY: Item quantity must be positive';
    END IF;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id
    FOR UPDATE;

    IF v_menu_item.id IS NULL OR v_menu_item.is_archived = true THEN
      RAISE EXCEPTION 'ERR_ITEM_NOT_FOUND: Menu item % not found or archived', v_req_item_id;
    END IF;

    IF v_menu_item.is_available = false THEN
      RAISE EXCEPTION 'ERR_ITEM_UNAVAILABLE: Menu item "%" is currently unavailable', v_menu_item.name;
    END IF;

    IF v_menu_item.track_inventory = true THEN
      IF v_menu_item.stock_quantity < v_req_qty THEN
        RAISE EXCEPTION 'ERR_INSUFFICIENT_STOCK: Item "%" only has % available', v_menu_item.name, v_menu_item.stock_quantity;
      END IF;
    END IF;

    v_total := v_total + (v_menu_item.price * v_req_qty);
  END LOOP;

  v_order_number := public.generate_order_number();

  INSERT INTO public.orders (
    customer_id,
    order_number,
    order_status,
    payment_status,
    subtotal,
    total,
    idempotency_key,
    created_at,
    updated_at
  )
  VALUES (
    p_customer_id,
    v_order_number,
    'pending',
    'unpaid',
    v_total,
    v_total,
    NULLIF(p_idempotency_key, ''),
    now(),
    now()
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_req_item_id := (v_item->>'menu_item_id')::uuid;
    v_req_qty := (v_item->>'quantity')::integer;

    SELECT * INTO v_menu_item
    FROM public.menu_items
    WHERE id = v_req_item_id;

    v_line_total := v_menu_item.price * v_req_qty;

    INSERT INTO public.order_items (
      order_id,
      menu_item_id,
      item_name,
      unit_price,
      quantity,
      line_total,
      created_at
    )
    VALUES (
      v_order_id,
      v_req_item_id,
      v_menu_item.name,
      v_menu_item.price,
      v_req_qty,
      v_line_total,
      now()
    );

    IF v_menu_item.track_inventory = true THEN
      UPDATE public.menu_items
      SET stock_quantity = stock_quantity - v_req_qty,
          is_available = CASE WHEN (stock_quantity - v_req_qty) <= 0 THEN false ELSE is_available END,
          updated_at = now()
      WHERE id = v_req_item_id;

      INSERT INTO public.inventory_logs (
        menu_item_id,
        quantity_change,
        reason,
        order_id,
        actor_id,
        created_at
      )
      VALUES (
        v_req_item_id,
        -v_req_qty,
        'order_placed',
        v_order_id,
        p_customer_id,
        now()
      );
    END IF;
  END LOOP;

  DELETE FROM public.cart_item_locks
  WHERE user_id = p_customer_id;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'order_status', 'pending',
    'payment_status', 'unpaid',
    'subtotal', v_total,
    'total', v_total,
    'created_at', now(),
    'is_idempotent_replay', false
  );
END;
$$;


-- ---------------------------------------------------------------------
-- DAILY RESET & STORE SETTINGS (Phase 5.1 Hardened)
-- ---------------------------------------------------------------------

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS daily_reset boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_categories_daily_reset ON public.categories(daily_reset, is_active);

ALTER TABLE public.inventory_logs DROP CONSTRAINT IF EXISTS inventory_logs_reason_check;
ALTER TABLE public.inventory_logs DROP CONSTRAINT IF EXISTS chk_inventory_logs_reason;
ALTER TABLE public.inventory_logs
  ADD CONSTRAINT inventory_logs_reason_check
  CHECK (reason IN ('order_placed', 'manual_adjustment', 'restock', 'daily_reset'));

CREATE TABLE IF NOT EXISTS public.store_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.store_settings (key, value)
VALUES ('canteen_status', '{"is_open": true, "message": "Canteen is open for orders", "last_daily_reset_date": ""}'::jsonb)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view store settings" ON public.store_settings;
CREATE POLICY "Public can view store settings"
  ON public.store_settings
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "Admins can update store settings" ON public.store_settings;
CREATE POLICY "Admins can update store settings"
  ON public.store_settings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.app_role IN ('developer', 'admin', 'staff')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.app_role IN ('developer', 'admin', 'staff')
    )
  );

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
BEGIN
  v_today_ist := to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM-DD');

  FOR v_item IN
    SELECT m.id, m.name, m.stock_quantity, m.track_inventory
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
          updated_at = now()
      WHERE id = v_item.id;
    ELSE
      UPDATE public.menu_items
      SET is_available = true,
          updated_at = now()
      WHERE id = v_item.id;
    END IF;

    v_reset_count := v_reset_count + 1;
  END LOOP;

  UPDATE public.store_settings
  SET value = jsonb_set(
        jsonb_set(value, '{last_daily_reset_date}', to_jsonb(v_today_ist)),
        '{last_daily_reset_at}',
        to_jsonb(now()::text)
      ),
      updated_at = now()
  WHERE key = 'canteen_status';

  RETURN jsonb_build_object(
    'success', true,
    'reset_count', v_reset_count,
    'date_ist', v_today_ist,
    'timestamp', now()
  );
END;
$$;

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

INSERT INTO public.store_settings (key, value, updated_at)
VALUES (
  'qr_expiry_config',
  '{"enabled": true, "mode": "daily_cutoff", "cutoff_time": "22:00", "duration_hours": 12, "timezone": "Asia/Kolkata"}'::jsonb,
  now()
)
ON CONFLICT (key) DO NOTHING;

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
      v_order_ist_date := (timezone('Asia/Kolkata', v_order.created_at))::date;
      IF v_now_ist > (v_order_ist_date::timestamp + make_interval(hours => v_cutoff_hour, mins => v_cutoff_minute)) THEN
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

-- ============================================================================
-- MIGRATION 0019: Allow Pay Later (Teacher/Staff Credit) Unpaid Collection
-- ============================================================================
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
