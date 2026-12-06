\set ON_ERROR_STOP on
DO $body$
DECLARE
  v_archives integer;
  v_competitions integer;
  v_entries integer;
  v_linked integer;
  v_unlinked integer;
  v_teams integer;
  v_technicians integer;
BEGIN
  SELECT count(*) INTO v_archives FROM public.season_archives
    WHERE league='liga-jacarandas' AND season BETWEEN 2018 AND 2025
      AND archive_type='competition_history';
  SELECT count(*) INTO v_competitions FROM public.season_archive_competitions c
    JOIN public.season_archives a ON a.id=c.archive_id
    WHERE a.league='liga-jacarandas' AND a.season BETWEEN 2018 AND 2025;
  SELECT count(*) INTO v_entries FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id=e.archive_id
    WHERE a.league='liga-jacarandas' AND a.season BETWEEN 2018 AND 2025;
  SELECT count(*) INTO v_linked FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id=e.archive_id
    WHERE a.league='liga-jacarandas' AND a.season BETWEEN 2018 AND 2025
      AND e.technician_id IS NOT NULL;
  SELECT count(*) INTO v_unlinked FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id=e.archive_id
    WHERE a.league='liga-jacarandas' AND a.season BETWEEN 2018 AND 2025
      AND e.technician_id IS NULL;
  SELECT count(*) INTO v_teams FROM public.teams
    WHERE (cartola_team_id IS NOT NULL AND cartola_team_id NOT IN ('10001', '10002'))
       OR source_key LIKE 'historical:%';
  SELECT count(*) INTO v_technicians FROM public.technicians
    WHERE identity_key IS NOT NULL AND identity_key <> 'confirmed:technician:one';

  IF v_archives <> 8 OR v_competitions <> 78 OR v_entries <> 200 THEN
    RAISE EXCEPTION 'Unexpected import totals: archives %, competitions %, entries %',
      v_archives, v_competitions, v_entries;
  END IF;
  IF v_linked <> 44 OR v_unlinked <> 156 THEN
    RAISE EXCEPTION 'Unexpected technician links: linked %, unlinked %', v_linked, v_unlinked;
  END IF;
  IF v_teams <> 68 OR v_technicians <> 7 THEN
    RAISE EXCEPTION 'Unexpected identities: teams %, technicians %', v_teams, v_technicians;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.season_archive_competitions c
    JOIN public.season_archives a ON a.id=c.archive_id
    JOIN public.season_competition_entries e ON e.competition_id=c.id AND e.position=3
    WHERE a.league='liga-jacarandas' AND a.season=2020
      AND c.tournament_slug='sulamericana'
      AND e.original_team_name='S.C. CHOPP PIZZA'
  ) THEN
    RAISE EXCEPTION 'The corrected 2020 S.C. CHOPP PIZZA placement is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.season_archive_competitions c
    JOIN public.season_archives a ON a.id=c.archive_id
    WHERE a.league='liga-jacarandas' AND a.season=2020
      AND c.tournament_slug='brasileirao-serie-a' AND c.edition_number=2
  ) THEN
    RAISE EXCEPTION 'Brasileirão Série A edition 2 for 2020 is missing';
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
    RAISE EXCEPTION 'The legacy 2026 archive was modified';
  END IF;
END
$body$;

SELECT 'historical podium import: PASS (8 archives, 78 competitions, 200 placements, 44 confirmed technician links)' AS result;
