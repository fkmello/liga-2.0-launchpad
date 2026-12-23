-- Require AAL2 for administrative authorization while preserving moderator access.
-- service_role remains available for trusted server-side jobs and migrations.

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN coalesce(auth.jwt() ->> 'role', '') = 'service_role' THEN
      EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role = _role
      )
    WHEN auth.uid() IS NOT NULL AND auth.uid() = _user_id THEN
      CASE
        -- If this account has an admin role, no role-based policy may grant
        -- access until the current JWT has reached AAL2.
        WHEN EXISTS (
          SELECT 1 FROM public.user_roles
          WHERE user_id = _user_id AND role = 'admin'
        ) AND coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' THEN false
        ELSE EXISTS (
          SELECT 1 FROM public.user_roles
          WHERE user_id = _user_id AND role = _role
        )
      END
    ELSE false
  END
$function$;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN coalesce(auth.jwt() ->> 'role', '') = 'service_role' THEN
      EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role = 'admin'
      )
    WHEN auth.uid() IS NOT NULL
      AND auth.uid() = _user_id
      AND coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' THEN
      EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role = 'admin'
      )
    ELSE false
  END
$function$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN coalesce(auth.jwt() ->> 'role', '') = 'service_role' THEN
      EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role IN ('admin', 'moderator')
      )
    WHEN auth.uid() IS NOT NULL AND auth.uid() = _user_id THEN
      EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = _user_id AND role IN ('admin', 'moderator')
      )
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.user_roles
          WHERE user_id = _user_id AND role = 'admin'
        )
        OR coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      )
    ELSE false
  END
$function$;
