-- DRAFT ONLY: historical competition records foundation.
-- This file is intentionally outside supabase/migrations because the Supabase CLI
-- is not available in this workspace to generate the canonical migration filename.
-- Before promotion, run: supabase migration new historical_league_records_foundation
-- Then move this reviewed SQL into the generated migration file.
--
-- Additive only: existing 2026 archives and standings are not rewritten.
-- No historical rows are imported by this schema-only foundation.

BEGIN;

-- Distinguish full-season archives (such as 2026) from podium-only seasons (2018-2025).
ALTER TABLE public.season_archives
  ADD COLUMN IF NOT EXISTS archive_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.season_archives'::regclass
      AND conname = 'season_archives_archive_type_check'
  ) THEN
    ALTER TABLE public.season_archives
      ADD CONSTRAINT season_archives_archive_type_check
      CHECK (archive_type IS NULL OR archive_type IN ('full_season', 'competition_history'));
  END IF;
END
$$;

-- Editions and award formats are explicit. Existing 2026 rows receive defaults
-- (edition 1 / three-place podium) without changing their stored results.
ALTER TABLE public.season_archive_competitions
  ADD COLUMN IF NOT EXISTS edition_number integer,
  ADD COLUMN IF NOT EXISTS podium_places smallint;

ALTER TABLE public.season_archive_competitions
  DROP CONSTRAINT IF EXISTS season_archive_competitions_slug_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.season_archive_competitions'::regclass
      AND conname = 'season_archive_competitions_edition_number_check'
  ) THEN
    ALTER TABLE public.season_archive_competitions
      ADD CONSTRAINT season_archive_competitions_edition_number_check
      CHECK (edition_number IS NULL OR edition_number > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.season_archive_competitions'::regclass
      AND conname = 'season_archive_competitions_podium_places_check'
  ) THEN
    ALTER TABLE public.season_archive_competitions
      ADD CONSTRAINT season_archive_competitions_podium_places_check
      CHECK (podium_places IS NULL OR podium_places IN (1, 3));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.season_archive_competitions'::regclass
      AND conname = 'season_archive_competitions_archive_id_id_key'
  ) THEN
    ALTER TABLE public.season_archive_competitions
      ADD CONSTRAINT season_archive_competitions_archive_id_id_key
      UNIQUE (archive_id, id);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS season_archive_competitions_archive_slug_edition_uidx
  ON public.season_archive_competitions
    (archive_id, tournament_slug, (COALESCE(edition_number, 1)));

-- A technician is a permanent identity. Names are deliberately NOT unique:
-- equal spellings are not proof that two historical entries belong to one person.
CREATE TABLE IF NOT EXISTS public.technicians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (length(trim(display_name)) > 0),
  identity_key text CHECK (identity_key IS NULL OR length(trim(identity_key)) > 0),
  auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS technicians_auth_user_id_uidx
  ON public.technicians (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS technicians_display_name_idx
  ON public.technicians (display_name);

CREATE UNIQUE INDEX IF NOT EXISTS technicians_identity_key_uidx
  ON public.technicians (identity_key)
  WHERE identity_key IS NOT NULL;

-- Cartola team ID, when known, is the stable team identity. Names are not keys.
-- Rows without an ID remain distinct unless a later manual review links them.
CREATE TABLE IF NOT EXISTS public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cartola_team_id text,
  source_key text CHECK (source_key IS NULL OR length(trim(source_key)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teams_cartola_team_id_format_check
    CHECK (cartola_team_id IS NULL OR cartola_team_id ~ '^[0-9]+
);

CREATE UNIQUE INDEX IF NOT EXISTS teams_cartola_team_id_uidx
  ON public.teams (cartola_team_id)
  WHERE cartola_team_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS teams_source_key_uidx
  ON public.teams (source_key)
  WHERE source_key IS NOT NULL;

-- One appearance of a team in a season. The original season name is retained.
CREATE TABLE IF NOT EXISTS public.season_team_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_id uuid NOT NULL REFERENCES public.season_archives(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
  original_team_name text NOT NULL CHECK (length(trim(original_team_name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT season_team_records_archive_team_key UNIQUE (archive_id, team_id),
  CONSTRAINT season_team_records_archive_id_id_key UNIQUE (archive_id, id)
);

CREATE INDEX IF NOT EXISTS season_team_records_team_id_idx
  ON public.season_team_records (team_id);

-- One recorded podium placement for a team in a competition.
-- technician_id may be NULL when the historical identity has not been confirmed.
-- Original names are stored per competition and are never replaced by current names.
CREATE TABLE IF NOT EXISTS public.season_competition_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_id uuid NOT NULL,
  competition_id uuid NOT NULL,
  season_team_record_id uuid NOT NULL,
  technician_id uuid REFERENCES public.technicians(id) ON DELETE SET NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  original_team_name text NOT NULL CHECK (length(trim(original_team_name)) > 0),
  original_technician_name text NOT NULL CHECK (length(trim(original_technician_name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT season_competition_entries_competition_team_key
    UNIQUE (competition_id, season_team_record_id),
  CONSTRAINT season_competition_entries_competition_position_key
    UNIQUE (competition_id, position),
  CONSTRAINT season_competition_entries_competition_archive_fkey
    FOREIGN KEY (archive_id, competition_id)
    REFERENCES public.season_archive_competitions (archive_id, id)
    ON DELETE CASCADE,
  CONSTRAINT season_competition_entries_team_archive_fkey
    FOREIGN KEY (archive_id, season_team_record_id)
    REFERENCES public.season_team_records (archive_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS season_competition_entries_competition_position_idx
  ON public.season_competition_entries (competition_id, position);

CREATE INDEX IF NOT EXISTS season_competition_entries_team_record_idx
  ON public.season_competition_entries (season_team_record_id);

CREATE INDEX IF NOT EXISTS season_competition_entries_technician_idx
  ON public.season_competition_entries (technician_id)
  WHERE technician_id IS NOT NULL;

-- RLS is enabled on every new public table. Authenticated users can read records
-- connected to published archives; writes remain server/admin controlled.
ALTER TABLE public.technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_team_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_competition_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can read technicians in published history"
  ON public.technicians FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id = e.archive_id
    WHERE e.technician_id = technicians.id
      AND a.status = 'archived'
  ));


CREATE POLICY "Authenticated can read teams in published history"
  ON public.teams FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.season_team_records r
    JOIN public.season_archives a ON a.id = r.archive_id
    WHERE r.team_id = teams.id
      AND a.status = 'archived'
  ));


CREATE POLICY "Authenticated can read published season team records"
  ON public.season_team_records FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.season_archives a
    WHERE a.id = season_team_records.archive_id
      AND a.status = 'archived'
  ));


CREATE POLICY "Authenticated can read published competition entries"
  ON public.season_competition_entries FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.season_archives a
    WHERE a.id = season_competition_entries.archive_id
      AND a.status = 'archived'
  ));


REVOKE ALL ON public.technicians FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.season_team_records FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.season_competition_entries FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.technicians TO authenticated;
GRANT SELECT ON public.teams TO authenticated;
GRANT SELECT ON public.season_team_records TO authenticated;
GRANT SELECT ON public.season_competition_entries TO authenticated;

GRANT ALL ON public.technicians TO service_role;
GRANT ALL ON public.teams TO service_role;
GRANT ALL ON public.season_team_records TO service_role;
GRANT ALL ON public.season_competition_entries TO service_role;

COMMIT;
),
  CONSTRAINT teams_cartola_or_source_key_check
    CHECK (cartola_team_id IS NULL OR source_key IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS teams_cartola_team_id_uidx
  ON public.teams (cartola_team_id)
  WHERE cartola_team_id IS NOT NULL;

-- One appearance of a team in a season. The original season name is retained.
CREATE TABLE IF NOT EXISTS public.season_team_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_id uuid NOT NULL REFERENCES public.season_archives(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
  original_team_name text NOT NULL CHECK (length(trim(original_team_name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT season_team_records_archive_team_key UNIQUE (archive_id, team_id),
  CONSTRAINT season_team_records_archive_id_id_key UNIQUE (archive_id, id)
);

CREATE INDEX IF NOT EXISTS season_team_records_team_id_idx
  ON public.season_team_records (team_id);

-- One recorded podium placement for a team in a competition.
-- technician_id may be NULL when the historical identity has not been confirmed.
-- Original names are stored per competition and are never replaced by current names.
CREATE TABLE IF NOT EXISTS public.season_competition_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_id uuid NOT NULL,
  competition_id uuid NOT NULL,
  season_team_record_id uuid NOT NULL,
  technician_id uuid REFERENCES public.technicians(id) ON DELETE SET NULL,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  original_team_name text NOT NULL CHECK (length(trim(original_team_name)) > 0),
  original_technician_name text NOT NULL CHECK (length(trim(original_technician_name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT season_competition_entries_competition_team_key
    UNIQUE (competition_id, season_team_record_id),
  CONSTRAINT season_competition_entries_competition_archive_fkey
    FOREIGN KEY (archive_id, competition_id)
    REFERENCES public.season_archive_competitions (archive_id, id)
    ON DELETE CASCADE,
  CONSTRAINT season_competition_entries_team_archive_fkey
    FOREIGN KEY (archive_id, season_team_record_id)
    REFERENCES public.season_team_records (archive_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS season_competition_entries_competition_position_idx
  ON public.season_competition_entries (competition_id, position);

CREATE INDEX IF NOT EXISTS season_competition_entries_team_record_idx
  ON public.season_competition_entries (season_team_record_id);

CREATE INDEX IF NOT EXISTS season_competition_entries_technician_idx
  ON public.season_competition_entries (technician_id)
  WHERE technician_id IS NOT NULL;

-- RLS is enabled on every new public table. Authenticated users can read records
-- connected to published archives; writes remain server/admin controlled.
ALTER TABLE public.technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_team_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_competition_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can read technicians in published history"
  ON public.technicians FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id = e.archive_id
    WHERE e.technician_id = technicians.id
      AND a.status = 'archived'
  ));

CREATE POLICY "Admins can manage historical technicians"
  ON public.technicians FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));

CREATE POLICY "Authenticated can read teams in published history"
  ON public.teams FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.season_team_records r
    JOIN public.season_archives a ON a.id = r.archive_id
    WHERE r.team_id = teams.id
      AND a.status = 'archived'
  ));

CREATE POLICY "Admins can manage historical teams"
  ON public.teams FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));

CREATE POLICY "Authenticated can read published season team records"
  ON public.season_team_records FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.season_archives a
    WHERE a.id = season_team_records.archive_id
      AND a.status = 'archived'
  ));

CREATE POLICY "Admins can manage season team records"
  ON public.season_team_records FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));

CREATE POLICY "Authenticated can read published competition entries"
  ON public.season_competition_entries FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.season_archives a
    WHERE a.id = season_competition_entries.archive_id
      AND a.status = 'archived'
  ));

CREATE POLICY "Admins can manage competition entries"
  ON public.season_competition_entries FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));

REVOKE ALL ON public.technicians FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.season_team_records FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.season_competition_entries FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.technicians TO authenticated;
GRANT SELECT ON public.teams TO authenticated;
GRANT SELECT ON public.season_team_records TO authenticated;
GRANT SELECT ON public.season_competition_entries TO authenticated;

GRANT ALL ON public.technicians TO service_role;
GRANT ALL ON public.teams TO service_role;
GRANT ALL ON public.season_team_records TO service_role;
GRANT ALL ON public.season_competition_entries TO service_role;

COMMIT;
