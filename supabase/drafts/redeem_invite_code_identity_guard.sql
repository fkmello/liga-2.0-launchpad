-- DRAFT ONLY: harden invite redemption against cross-user UUID substitution.
-- Keep outside supabase/migrations until a local Supabase CLI can generate the canonical filename.
-- Apply together with the Edge Function change in supabase/functions/invite-codes/index.ts.
-- No production database changes are performed by this file.

CREATE OR REPLACE FUNCTION public.redeem_invite_code(
  p_code text,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_invite public.invite_codes%ROWTYPE;
  v_team_data jsonb;
  v_team jsonb;
  v_first_team_name text;
  v_league text;
BEGIN
  -- The target account must be the authenticated caller. Check this before
  -- looking up or locking the invite, so a rejected attempt cannot consume it.
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'INVITE_USER_ID_MISMATCH'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_teams
    WHERE user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'USER_ALREADY_HAS_TEAMS';
  END IF;

  SELECT * INTO v_invite
  FROM public.invite_codes
  WHERE code = upper(p_code)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CODE_NOT_FOUND';
  END IF;

  IF v_invite.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'CODE_ALREADY_USED';
  END IF;

  IF v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'CODE_EXPIRED';
  END IF;

  UPDATE public.invite_codes
  SET used_by = auth.uid(), used_at = now()
  WHERE id = v_invite.id;

  v_team_data := v_invite.team_data;
  v_first_team_name := NULL;

  FOR v_team IN SELECT * FROM jsonb_array_elements(v_team_data)
  LOOP
    v_league := CASE upper(coalesce(v_team->>'serie',''))
      WHEN 'W' THEN 'copa_mundo'
      WHEN 'L' THEN 'campeoes'
      ELSE 'brasileirao'
    END;

    INSERT INTO public.user_teams (user_id, id_cartola, team_name, serie, league)
    VALUES (
      auth.uid(),
      v_team->>'id_cartola',
      v_team->>'team_name',
      v_team->>'serie',
      v_league
    );

    IF v_first_team_name IS NULL THEN
      v_first_team_name := v_team->>'team_name';
    END IF;
  END LOOP;

  UPDATE public.profiles
  SET team_name = v_first_team_name,
      cartoleiro_name = v_first_team_name
  WHERE user_id = auth.uid();

  RETURN jsonb_build_object('success', true, 'teams', v_team_data);
END;
$function$;

REVOKE ALL ON FUNCTION public.redeem_invite_code(text, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_invite_code(text, uuid) TO authenticated;
