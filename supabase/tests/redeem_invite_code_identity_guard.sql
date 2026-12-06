\set ON_ERROR_STOP on
-- Isolated regression test for invite redemption identity binding.
-- Run by CI against a disposable PostgreSQL database only.

\i supabase/tests/season_history_bootstrap.sql

CREATE TABLE public.invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  team_data jsonb NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  expires_at timestamptz NOT NULL,
  used_by uuid REFERENCES auth.users(id),
  used_at timestamptz
);
CREATE TABLE public.user_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  id_cartola text NOT NULL,
  team_name text NOT NULL,
  serie text NOT NULL,
  league text NOT NULL
);
GRANT ALL ON public.invite_codes, public.user_teams TO postgres, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invite_codes, public.user_teams TO authenticated;

INSERT INTO public.invite_codes (code, team_data, created_by, expires_at)
VALUES
  ('CROSSUSER1', '[{"id_cartola":"123","team_name":"Time Teste","serie":"A"}]'::jsonb,
   '00000000-0000-0000-0000-000000000001', now() + interval '1 day'),
  ('VALIDUSER1', '[{"id_cartola":"456","team_name":"Time do Usuário A","serie":"B"}]'::jsonb,
   '00000000-0000-0000-0000-000000000001', now() + interval '1 day'),
  ('EXPIRED001', '[{"id_cartola":"789","team_name":"Time Expirado","serie":"C"}]'::jsonb,
   '00000000-0000-0000-0000-000000000001', now() - interval '1 day'),
  ('SECONDARY1', '[{"id_cartola":"999","team_name":"Segundo Time","serie":"A"}]'::jsonb,
   '00000000-0000-0000-0000-000000000001', now() + interval '1 day');

\i supabase/drafts/redeem_invite_code_identity_guard.sql

DO $body$
BEGIN
  IF has_function_privilege('anon','public.redeem_invite_code(text,uuid)','EXECUTE')
     OR has_function_privilege('service_role','public.redeem_invite_code(text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: anon/service_role must not execute the user-bound RPC';
  END IF;
  IF NOT has_function_privilege('authenticated','public.redeem_invite_code(text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated users must execute the user-bound RPC';
  END IF;
END
$body$;

-- A authenticated as user A cannot redeem for user B. The attempt must not
-- consume the invitation or create a team for B.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $body$
BEGIN
  -- Cross-user target is rejected before invite lookup/consumption.
  BEGIN
    PERFORM public.redeem_invite_code('CROSSUSER1','00000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: cross-user redemption was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'INVITE_USER_ID_MISMATCH' THEN RAISE; END IF;
  END;
  IF (SELECT used_at FROM public.invite_codes WHERE code='CROSSUSER1') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: cross-user attempt consumed the invite';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_teams WHERE user_id='00000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: cross-user attempt created a team for user B';
  END IF;

  -- Invalid codes are still rejected for a user with no teams.
  BEGIN
    PERFORM public.redeem_invite_code('EXPIRED001','00000000-0000-0000-0000-000000000002');
    RAISE EXCEPTION 'FAIL: expired invite was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: expired invite was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'CODE_EXPIRED' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM public.redeem_invite_code('DOESNOTEXIST','00000000-0000-0000-0000-000000000002');
    RAISE EXCEPTION 'FAIL: missing invite was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: missing invite was accepted' THEN RAISE; END IF;
    IF SQLERRM <> 'CODE_NOT_FOUND' THEN RAISE; END IF;
  END;

  -- User A can redeem the same code for their own account after the rejected attempt.
  PERFORM public.redeem_invite_code('CROSSUSER1','00000000-0000-0000-0000-000000000002');
  IF (SELECT count(*) FROM public.user_teams WHERE user_id='00000000-0000-0000-0000-000000000002') <> 1 THEN
    RAISE EXCEPTION 'FAIL: valid self-redemption did not create the expected team';
  END IF;
  IF (SELECT used_by FROM public.invite_codes WHERE code='CROSSUSER1') <> '00000000-0000-0000-0000-000000000002' THEN
    RAISE EXCEPTION 'FAIL: invite used_by does not match the authenticated caller';
  END IF;

  -- A second redemption for the same user is rejected without consuming another code.
  BEGIN
    PERFORM public.redeem_invite_code('SECONDARY1','00000000-0000-0000-0000-000000000002');
    RAISE EXCEPTION 'FAIL: user with existing team redeemed a second invite';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: user with existing team redeemed a second invite' THEN RAISE; END IF;
    IF SQLERRM <> 'USER_ALREADY_HAS_TEAMS' THEN RAISE; END IF;
  END;
  IF (SELECT used_at FROM public.invite_codes WHERE code='SECONDARY1') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: second invite was consumed after user-already-has-teams rejection';
  END IF;
END
$body$;

-- User B has no teams, so this isolates the already-used-code check from
-- the earlier USER_ALREADY_HAS_TEAMS guard for user A.
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $body$
BEGIN
  BEGIN
    PERFORM public.redeem_invite_code('CROSSUSER1','00000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: used invite was accepted twice';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: used invite was accepted twice' THEN RAISE; END IF;
    IF SQLERRM <> 'CODE_ALREADY_USED' THEN RAISE; END IF;
  END;
END
$body$;
RESET ROLE;

-- An authenticated database role without a user JWT cannot use this function.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',false);
DO $body$
BEGIN
  BEGIN
    PERFORM public.redeem_invite_code('VALIDUSER1','00000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: call without user JWT was accepted';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'INVITE_USER_ID_MISMATCH' THEN RAISE; END IF;
  END;
END
$body$;
RESET ROLE;

SELECT 'invite redemption identity guard tests: PASS' AS result;
