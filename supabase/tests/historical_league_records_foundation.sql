\set ON_ERROR_STOP on
-- Isolated PostgreSQL integration test for the proposed historical records schema.
-- Run from repository root with psql against a disposable database:
--   psql "$TEST_DATABASE_URL" -f supabase/tests/historical_league_records_foundation.sql

\i supabase/tests/season_history_bootstrap.sql
\i supabase/migrations/20261031193000_season_history_foundation.sql
\i supabase/migrations/20261101130000_archive_season_history_rpc.sql

-- Seed a legacy-style 2026 archive before the additive schema changes.
INSERT INTO public.season_archives (league, season, status, summary, archived_at)
VALUES ('ci-preserve-2026', 2026, 'archived', '{}'::jsonb, now());

INSERT INTO public.season_archive_competitions
  (archive_id, tournament_slug, tournament_name, status, champion_name)
SELECT id, 'libertadores', 'Libertadores', 'complete', 'Campeão 2026'
FROM public.season_archives
WHERE league='ci-preserve-2026' AND season=2026;

\i supabase/drafts/historical_league_records_foundation.sql

DO $body$
DECLARE
  v_archive_id uuid;
  v_draft_archive_id uuid;
  v_competition_1 uuid;
  v_competition_2 uuid;
  v_solo_competition uuid;
  v_team_id uuid;
  v_team_record_id uuid;
  v_other_team_id uuid;
  v_other_team_record_id uuid;
  v_technician_id uuid;
BEGIN
  INSERT INTO public.season_archives (league, season, status, summary, archived_at, archive_type)
  VALUES ('ci-history', 2020, 'archived', '{"coverage":"podium_only"}'::jsonb, now(), 'competition_history')
  RETURNING id INTO v_archive_id;

  INSERT INTO public.season_archives (league, season, status, summary, archived_at)
  VALUES ('ci-history', 2099, 'draft', '{}'::jsonb, NULL)
  RETURNING id INTO v_draft_archive_id;

  IF (SELECT archive_type FROM public.season_archives WHERE id = v_draft_archive_id) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: new archive metadata should remain unset unless explicitly supplied';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.season_archives
    WHERE league='ci-preserve-2026' AND season=2026 AND archive_type IS NOT NULL
  ) OR EXISTS (
    SELECT 1 FROM public.season_archive_competitions c
    JOIN public.season_archives a ON a.id=c.archive_id
    WHERE a.league='ci-preserve-2026' AND a.season=2026
      AND (c.edition_number IS NOT NULL OR c.podium_places IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'FAIL: migration populated new metadata on legacy 2026 rows';
  END IF;

  INSERT INTO public.season_archive_competitions
    (archive_id, tournament_slug, tournament_name, edition_number, podium_places, status, champion_name)
  VALUES
    (v_archive_id, 'brasileirao-serie-a', 'Brasileirão Série A', 1, 3, 'complete', 'Campeão edição 1')
  RETURNING id INTO v_competition_1;

  INSERT INTO public.season_archive_competitions
    (archive_id, tournament_slug, tournament_name, edition_number, podium_places, status, champion_name)
  VALUES
    (v_archive_id, 'brasileirao-serie-a', 'Brasileirão Série A', 2, 3, 'complete', 'Campeão edição 2')
  RETURNING id INTO v_competition_2;

  INSERT INTO public.season_archive_competitions
    (archive_id, tournament_slug, tournament_name, edition_number, podium_places, status, champion_name)
  VALUES
    (v_archive_id, 'supercopa-do-brasil', 'Supercopa do Brasil', 1, 1, 'complete', 'Campeão único')
  RETURNING id INTO v_solo_competition;

  INSERT INTO public.teams (cartola_team_id) VALUES ('10001') RETURNING id INTO v_team_id;
  INSERT INTO public.technicians (display_name) VALUES ('Nome repetido') RETURNING id INTO v_technician_id;
  INSERT INTO public.technicians (display_name) VALUES ('Nome repetido');
  INSERT INTO public.technicians (display_name, identity_key)
  VALUES ('Técnico com identidade confirmada', 'confirmed:technician:one');

  BEGIN
    INSERT INTO public.technicians (display_name, identity_key)
    VALUES ('Outro rótulo', 'confirmed:technician:one');
    RAISE EXCEPTION 'FAIL: duplicate technician identity_key was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  INSERT INTO public.season_team_records (archive_id, team_id, original_team_name)
  VALUES (v_archive_id, v_team_id, 'Nome original da equipe 2020')
  RETURNING id INTO v_team_record_id;

  INSERT INTO public.teams (cartola_team_id) VALUES ('10002') RETURNING id INTO v_other_team_id;
  INSERT INTO public.season_team_records (archive_id, team_id, original_team_name)
  VALUES (v_archive_id, v_other_team_id, 'Outra equipe 2020')
  RETURNING id INTO v_other_team_record_id;

  INSERT INTO public.season_competition_entries
    (archive_id, competition_id, season_team_record_id, technician_id, position,
     original_team_name, original_technician_name)
  VALUES
    (v_archive_id, v_competition_1, v_team_record_id, v_technician_id, 1,
     'Nome da equipe na edição 1', 'Nome do técnico na edição 1');

  -- A same-season second competition can retain a distinct historical team label.
  INSERT INTO public.season_competition_entries
    (archive_id, competition_id, season_team_record_id, technician_id, position,
     original_team_name, original_technician_name)
  VALUES
    (v_archive_id, v_competition_2, v_team_record_id, v_technician_id, 2,
     'Nome da equipe na edição 2', 'Grafia histórica do técnico');

  -- Champion-only competition is valid with only position 1.
  INSERT INTO public.season_competition_entries
    (archive_id, competition_id, season_team_record_id, technician_id, position,
     original_team_name, original_technician_name)
  VALUES
    (v_archive_id, v_solo_competition, v_team_record_id, v_technician_id, 1,
     'Nome da equipe na Supercopa', 'Nome original do técnico');

  -- Null Cartola IDs are allowed; stable source keys make those records idempotent.
  INSERT INTO public.teams (cartola_team_id, source_key)
  VALUES (NULL, 'missing:2019:libertadores:1'), (NULL, 'missing:2019:europa-league:1');
  IF (SELECT count(*) FROM public.teams WHERE cartola_team_id IS NULL) <> 2 THEN
    RAISE EXCEPTION 'FAIL: teams without Cartola IDs were merged';
  END IF;

  BEGIN
    INSERT INTO public.teams (cartola_team_id, source_key)
    VALUES (NULL, 'missing:2019:libertadores:1');
    RAISE EXCEPTION 'FAIL: duplicate team source_key was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.teams (cartola_team_id, source_key)
    VALUES (NULL, NULL);
    RAISE EXCEPTION 'FAIL: team without Cartola ID or source_key was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.teams (cartola_team_id, source_key)
    VALUES ('10003', 'should-not-coexist-with-cartola-id');
    RAISE EXCEPTION 'FAIL: team accepted both Cartola ID and source_key';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- A different edition of the same slug is allowed; repeating the same edition is not.
  BEGIN
    INSERT INTO public.season_archive_competitions
      (archive_id, tournament_slug, tournament_name, edition_number)
    VALUES (v_archive_id, 'brasileirao-serie-a', 'Duplicada', 1);
    RAISE EXCEPTION 'FAIL: duplicate competition edition was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Cartola IDs are stable team identities and must not be duplicated.
  BEGIN
    INSERT INTO public.teams (cartola_team_id) VALUES ('10001');
    RAISE EXCEPTION 'FAIL: duplicate Cartola team ID was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- A team cannot be recorded twice in the same competition.
  BEGIN
    INSERT INTO public.season_competition_entries
      (archive_id, competition_id, season_team_record_id, position,
       original_team_name, original_technician_name)
    VALUES (v_archive_id, v_competition_1, v_team_record_id, 2,
      'Nome repetido', 'Técnico repetido');
    RAISE EXCEPTION 'FAIL: duplicate team entry was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- A competition cannot award the same position to two different teams.
  BEGIN
    INSERT INTO public.season_competition_entries
      (archive_id, competition_id, season_team_record_id, position,
       original_team_name, original_technician_name)
    VALUES (v_archive_id, v_competition_1, v_other_team_record_id, 1,
      'Outra equipe', 'Outro técnico');
    RAISE EXCEPTION 'FAIL: duplicate competition position was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  IF (SELECT count(*) FROM public.season_competition_entries
      WHERE competition_id = v_solo_competition) <> 1 THEN
    RAISE EXCEPTION 'FAIL: champion-only competition requires an extra podium row';
  END IF;

  IF (SELECT count(*) FROM public.season_competition_entries
      WHERE competition_id IN (v_competition_1, v_competition_2)) <> 2 THEN
    RAISE EXCEPTION 'FAIL: competition entries were not stored';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.technicians'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.teams'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.season_team_records'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.season_competition_entries'::regclass) THEN
    RAISE EXCEPTION 'FAIL: RLS is not enabled on every new table';
  END IF;

  IF has_table_privilege('anon','public.technicians','SELECT')
     OR has_table_privilege('authenticated','public.technicians','INSERT')
     OR has_table_privilege('authenticated','public.teams','UPDATE')
     OR has_table_privilege('authenticated','public.season_team_records','DELETE')
     OR has_table_privilege('authenticated','public.season_competition_entries','INSERT') THEN
    RAISE EXCEPTION 'FAIL: public/client roles have excessive table privileges';
  END IF;

  IF NOT has_table_privilege('service_role','public.technicians','INSERT')
     OR NOT has_table_privilege('service_role','public.season_competition_entries','INSERT') THEN
    RAISE EXCEPTION 'FAIL: service_role lacks server-side write access';
  END IF;
END
$body$;

-- A regular authenticated user sees published history, but not draft records.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);

DO $body$
BEGIN
  IF (SELECT count(*) FROM public.season_competition_entries e
      JOIN public.season_archives a ON a.id=e.archive_id
      WHERE a.league='ci-history' AND a.season=2020) <> 3 THEN
    RAISE EXCEPTION 'FAIL: published competition entries are not readable';
  END IF;

  IF (SELECT count(*) FROM public.season_archives
      WHERE league='ci-history' AND season=2099) <> 0 THEN
    RAISE EXCEPTION 'FAIL: draft archive leaked to a regular authenticated user';
  END IF;
END
$body$;
RESET ROLE;

SELECT 'historical league records foundation tests: PASS' AS result;
