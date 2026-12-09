\set ON_ERROR_STOP on

-- Minimal representation of the existing participant-team table for this isolated test.
CREATE TABLE public.user_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  id_cartola text NOT NULL,
  team_name text NOT NULL,
  serie text,
  league text NOT NULL DEFAULT 'brasileirao',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, id_cartola, league)
);
GRANT ALL ON public.user_teams TO service_role;
GRANT SELECT ON public.profiles TO service_role;

-- Applies only to the disposable PostgreSQL database used by CI.
\i docs/sql/jacarandas-2027-manager-registration-schema-draft.sql

SET ROLE service_role;
DO $body$
DECLARE
  v_created jsonb;
  v_manager_id uuid;
  v_season_id uuid;
  v_first_invite_id uuid;
  v_second_invite_id uuid;
  v_revoke_invite_id uuid;
  v_conflict_season_id uuid;
  v_conflict_invite_id uuid;
  v_teams jsonb := '[
    {"team_name":"Jacarandás A","cartola_team_id":"ci-cartola-2027-a","serie":"A"},
    {"team_name":"Jacarandás B","cartola_team_id":"ci-cartola-2027-b","serie":"B"},
    {"team_name":"Jacarandás C","cartola_team_id":"ci-cartola-2027-c","serie":"C"}
  ]'::jsonb;
BEGIN
  v_created := public.manager_registration_admin_create(
    '00000000-0000-0000-0000-000000000001',
    'Técnico CI',
    2027,
    '00000000-0000-0000-0000-000000000002',
    v_teams,
    repeat('a', 64),
    now() + interval '7 days'
  );
  v_manager_id := (v_created->>'manager_id')::uuid;
  v_season_id := (v_created->>'manager_season_id')::uuid;
  v_first_invite_id := (v_created->>'invite_id')::uuid;

  IF (SELECT count(*) FROM public.league_team_seasons WHERE manager_season_id=v_season_id) <> 3 THEN
    RAISE EXCEPTION 'FAIL: all registered teams must be saved in one transaction';
  END IF;
  IF (SELECT count(DISTINCT serie) FROM public.league_team_seasons WHERE manager_season_id=v_season_id) <> 3 THEN
    RAISE EXCEPTION 'FAIL: A/B/C series were not preserved in the season snapshot';
  END IF;
  IF (SELECT auth_user_id FROM public.league_managers WHERE id=v_manager_id)
      <> '00000000-0000-0000-0000-000000000002'::uuid THEN
    RAISE EXCEPTION 'FAIL: existing Auth account was not linked';
  END IF;
  IF (SELECT code_hash FROM public.league_manager_invites WHERE id=v_first_invite_id) <> repeat('a',64) THEN
    RAISE EXCEPTION 'FAIL: invite hash was not persisted';
  END IF;

  PERFORM public.manager_registration_admin_renew(
    '00000000-0000-0000-0000-000000000001',
    v_season_id,
    repeat('b', 64),
    now() + interval '7 days'
  );
  SELECT id INTO v_second_invite_id
  FROM public.league_manager_invites
  WHERE manager_season_id=v_season_id AND code_hash=repeat('b',64);

  IF (SELECT superseded_at FROM public.league_manager_invites WHERE id=v_first_invite_id) IS NULL THEN
    RAISE EXCEPTION 'FAIL: renewal did not supersede the previous invite';
  END IF;
  IF (SELECT count(*) FROM public.league_manager_invites
      WHERE manager_season_id=v_season_id AND superseded_at IS NULL AND revoked_at IS NULL) <> 1 THEN
    RAISE EXCEPTION 'FAIL: renewal must leave exactly one current invite';
  END IF;

  -- Existing same-owner 2026 team must be updated in place, not duplicated.
  INSERT INTO public.user_teams(user_id, id_cartola, team_name, serie, league)
  VALUES ('00000000-0000-0000-0000-000000000002',
          'ci-cartola-2027-a', 'Nome antigo', 'C', 'brasileirao');

  PERFORM public.manager_registration_redeem(
    '00000000-0000-0000-0000-000000000002',
    repeat('b', 64)
  );
  IF (SELECT count(*) FROM public.user_teams WHERE user_id='00000000-0000-0000-0000-000000000002') <> 3
     OR EXISTS (
       SELECT 1 FROM public.user_teams
       WHERE user_id='00000000-0000-0000-0000-000000000002'
         AND league <> 'brasileirao'
     ) THEN
    RAISE EXCEPTION 'FAIL: redeem did not link every team to Brasileirão';
  END IF;
  IF (SELECT count(DISTINCT serie) FROM public.user_teams
      WHERE user_id='00000000-0000-0000-0000-000000000002') <> 3 THEN
    RAISE EXCEPTION 'FAIL: redeem did not preserve team series';
  END IF;
  IF (SELECT count(*) FROM public.user_teams
      WHERE user_id='00000000-0000-0000-0000-000000000002'
        AND id_cartola='ci-cartola-2027-a') <> 1
     OR (SELECT team_name FROM public.user_teams
         WHERE user_id='00000000-0000-0000-0000-000000000002'
           AND id_cartola='ci-cartola-2027-a') <> 'Jacarandás A' THEN
    RAISE EXCEPTION 'FAIL: existing same-owner team was not updated in place';
  END IF;
  IF (SELECT cartoleiro_name FROM public.profiles
      WHERE user_id='00000000-0000-0000-0000-000000000002') <> 'Técnico CI' THEN
    RAISE EXCEPTION 'FAIL: participant profile was not synchronized';
  END IF;

  BEGIN
    PERFORM public.manager_registration_admin_renew(
      '00000000-0000-0000-0000-000000000001',
      v_season_id,
      repeat('c', 64),
      now() + interval '7 days'
    );
    RAISE EXCEPTION 'FAIL: a redeemed registration was renewed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: a redeemed registration was renewed' THEN RAISE; END IF;
  END;

  v_created := public.manager_registration_admin_create(
    '00000000-0000-0000-0000-000000000001',
    'Técnico para revogação',
    2027,
    NULL,
    '[{"team_name":"Equipe Revogável","cartola_team_id":"ci-cartola-revoke","serie":"C"}]'::jsonb,
    repeat('d', 64),
    now() + interval '7 days'
  );
  v_revoke_invite_id := (v_created->>'invite_id')::uuid;
  PERFORM public.manager_registration_admin_revoke(
    '00000000-0000-0000-0000-000000000001',
    v_revoke_invite_id
  );
  IF (SELECT revoked_at FROM public.league_manager_invites WHERE id=v_revoke_invite_id) IS NULL THEN
    RAISE EXCEPTION 'FAIL: revoke did not mark invite as revoked';
  END IF;


  IF NOT public.manager_registration_consume_rate_limit(repeat('e',64), 'validate', 2, 60)
     OR NOT public.manager_registration_consume_rate_limit(repeat('e',64), 'validate', 2, 60)
     OR public.manager_registration_consume_rate_limit(repeat('e',64), 'validate', 2, 60) THEN
    RAISE EXCEPTION 'FAIL: persistent rate limit did not enforce its threshold';
  END IF;


  -- O administrador não deve criar convite sem conta para ID Cartola
  -- que já pertence a outro usuário no cadastro legado.
  INSERT INTO public.user_teams(user_id, id_cartola, team_name, serie, league)
  VALUES ('00000000-0000-0000-0000-000000000002',
          'ci-cartola-admin-legacy-owned', 'Equipe legada do titular', 'A', 'brasileirao');

  BEGIN
    PERFORM public.manager_registration_admin_create(
      '00000000-0000-0000-0000-000000000001',
      'Técnico sem conta e conflito',
      2027,
      NULL,
      '[{"team_name":"Equipe já vinculada","cartola_team_id":"ci-cartola-admin-legacy-owned","serie":"B"}]'::jsonb,
      repeat('1', 64),
      now() + interval '7 days'
    );
    RAISE EXCEPTION 'FAIL: admin created an invite for a team owned by another account';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: admin created an invite for a team owned by another account' THEN RAISE; END IF;
  END;

  -- A mesma equipe pode ser cadastrada quando o admin seleciona seu titular atual.
  PERFORM public.manager_registration_admin_create(
    '00000000-0000-0000-0000-000000000001',
    'Técnico com conta titular',
    2027,
    '00000000-0000-0000-0000-000000000002',
    '[{"team_name":"Equipe do titular 2027","cartola_team_id":"ci-cartola-admin-legacy-owned","serie":"B"}]'::jsonb,
    repeat('2', 64),
    now() + interval '7 days'
  );

  v_created := public.manager_registration_admin_create(
    '00000000-0000-0000-0000-000000000001',
    'Técnico com conflito',
    2027,
    NULL,
    '[{"team_name":"Equipe já vinculada","cartola_team_id":"ci-cartola-legacy-owned","serie":"B"}]'::jsonb,
    repeat('f', 64),
    now() + interval '7 days'
  );
  v_conflict_season_id := (v_created->>'manager_season_id')::uuid;
  v_conflict_invite_id := (v_created->>'invite_id')::uuid;
  INSERT INTO public.user_teams(user_id, id_cartola, team_name, serie, league)
  VALUES ('00000000-0000-0000-0000-000000000002',
          'ci-cartola-legacy-owned', 'Equipe legada', 'A', 'campeoes');

  BEGIN
    PERFORM public.manager_registration_redeem(
      '00000000-0000-0000-0000-000000000001',
      repeat('f', 64)
    );
    RAISE EXCEPTION 'FAIL: an existing team was transferred to another user';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'FAIL: an existing team was transferred to another user' THEN RAISE; END IF;
  END;

  IF (SELECT used_at FROM public.league_manager_invites WHERE id=v_conflict_invite_id) IS NOT NULL
     OR (SELECT status FROM public.league_manager_seasons WHERE id=v_conflict_season_id) <> 'pending' THEN
    RAISE EXCEPTION 'FAIL: rejected ownership transfer changed registration state';
  END IF;

  IF has_table_privilege('anon','public.league_managers','SELECT')
     OR has_table_privilege('authenticated','public.league_manager_invites','INSERT')
     OR NOT has_table_privilege('service_role','public.league_managers','SELECT') THEN
    RAISE EXCEPTION 'FAIL: manager registration table privileges are incorrect';
  END IF;
END
$body$;
RESET ROLE;

-- The RPCs are not executable by anon or authenticated browser clients.
DO $$
BEGIN
  IF has_function_privilege('anon','public.manager_registration_admin_create(uuid,text,integer,uuid,jsonb,text,timestamptz)','EXECUTE')
     OR has_function_privilege('authenticated','public.manager_registration_admin_renew(uuid,uuid,text,timestamptz)','EXECUTE')
     OR has_function_privilege('anon','public.manager_registration_consume_rate_limit(text,text,integer,integer)','EXECUTE')
     OR has_function_privilege('authenticated','public.manager_registration_redeem(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: browser roles can execute privileged manager RPCs';
  END IF;
END $$;

SELECT 'manager registration PostgreSQL integration tests: PASS' AS result;
