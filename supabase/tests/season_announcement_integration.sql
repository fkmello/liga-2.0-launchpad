\set ON_ERROR_STOP on

-- Minimal source state for the isolated announcement migration test.
CREATE TABLE IF NOT EXISTS public.tournament_sync_state (
  league text NOT NULL,
  season integer NOT NULL,
  current_round integer,
  market_status integer
);

\i supabase/migrations/20261204004031_season_announcement.sql

INSERT INTO public.tournament_sync_state (league, season, current_round, market_status)
VALUES ('brasileirao_serie_a', 2026, 38, 6);

-- First authenticated participant creates the shared 2026/2027 message.
SET ROLE authenticated;
DO $body$
DECLARE
  v_announcement record;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  SELECT * INTO v_announcement FROM public.get_or_create_season_announcement();

  IF v_announcement.season_year <> 2026 OR v_announcement.next_year <> 2027 THEN
    RAISE EXCEPTION 'FAIL: first announcement did not use the stored 2026 season';
  END IF;
  IF v_announcement.message NOT LIKE '%temporada 2026%'
     OR v_announcement.message NOT LIKE '%rodada 2027%' THEN
    RAISE EXCEPTION 'FAIL: announcement message has incorrect years';
  END IF;
  IF has_table_privilege(current_user, 'public.season_announcements', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: authenticated users can write announcements directly';
  END IF;
END
$body$;
RESET ROLE;

-- A new season is reflected in the trusted sync state by the sync process.
UPDATE public.tournament_sync_state SET season = 2027;

-- A second authenticated participant gets the new season's message.
SET ROLE authenticated;
DO $body$
DECLARE
  v_announcement record;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  SELECT * INTO v_announcement FROM public.get_or_create_season_announcement();

  IF v_announcement.season_year <> 2027 OR v_announcement.next_year <> 2028 THEN
    RAISE EXCEPTION 'FAIL: next season announcement did not advance to 2027/2028';
  END IF;
END
$body$;
RESET ROLE;

-- Re-reading the original season returns its original frozen message.
UPDATE public.tournament_sync_state SET season = 2026;
SET ROLE authenticated;
DO $body$
DECLARE
  v_announcement record;
  v_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  SELECT * INTO v_announcement FROM public.get_or_create_season_announcement();

  IF v_announcement.season_year <> 2026 OR v_announcement.next_year <> 2027
     OR v_announcement.message NOT LIKE '%temporada 2026%'
     OR v_announcement.message NOT LIKE '%rodada 2027%' THEN
    RAISE EXCEPTION 'FAIL: previously stored announcement was not frozen';
  END IF;

  SELECT count(*) INTO v_count FROM public.season_announcements;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL: expected one shared announcement per season, got %', v_count;
  END IF;
END
$body$;
RESET ROLE;
