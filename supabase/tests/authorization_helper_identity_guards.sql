\set ON_ERROR_STOP on
-- Isolated PostgreSQL regression test for parameter-bound authorization helpers.
\i supabase/tests/season_history_bootstrap.sql

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  SELECT CASE WHEN _user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role=_role) END
$$;
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  SELECT CASE WHEN _user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin'::public.app_role) END
$$;
CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  SELECT CASE WHEN _user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role IN ('admin'::public.app_role,'moderator'::public.app_role)) END
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff(uuid) TO authenticated, service_role;

INSERT INTO public.user_roles(user_id,role)
VALUES
 ('00000000-0000-0000-0000-000000000002','moderator')
ON CONFLICT DO NOTHING;

DO $body$
BEGIN
  IF has_function_privilege('anon','public.has_role(uuid,public.app_role)','EXECUTE')
     OR has_function_privilege('anon','public.is_admin(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.is_staff(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon can execute role helpers';
  END IF;
  IF NOT has_function_privilege('authenticated','public.has_role(uuid,public.app_role)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.is_admin(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.is_staff(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated cannot execute policy helpers';
  END IF;
END
$body$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $body$
BEGIN
  IF NOT public.is_admin('00000000-0000-0000-0000-000000000001')
     OR NOT public.has_role('00000000-0000-0000-0000-000000000001','admin') THEN
    RAISE EXCEPTION 'FAIL: admin helper rejected the authenticated caller';
  END IF;
  IF public.is_admin('00000000-0000-0000-0000-000000000002')
     OR public.is_staff('00000000-0000-0000-0000-000000000002')
     OR public.has_role('00000000-0000-0000-0000-000000000002','moderator') THEN
    RAISE EXCEPTION 'FAIL: caller can inspect another user role';
  END IF;
  IF NOT public.is_staff('00000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: admin should be staff';
  END IF;
END
$body$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $body$
BEGIN
  IF public.is_admin('00000000-0000-0000-0000-000000000002')
     OR NOT public.is_staff('00000000-0000-0000-0000-000000000002')
     OR NOT public.has_role('00000000-0000-0000-0000-000000000002','moderator') THEN
    RAISE EXCEPTION 'FAIL: moderator role checks are incorrect';
  END IF;
END
$body$;

SELECT set_config('request.jwt.claim.sub','',false);
DO $body$
BEGIN
  IF public.is_admin('00000000-0000-0000-0000-000000000001')
     OR public.is_staff('00000000-0000-0000-0000-000000000002')
     OR public.has_role('00000000-0000-0000-0000-000000000001','admin') THEN
    RAISE EXCEPTION 'FAIL: helpers returned a role without an authenticated UID';
  END IF;
END
$body$;
RESET ROLE;

SELECT 'authorization helper identity guard tests: PASS' AS result;
