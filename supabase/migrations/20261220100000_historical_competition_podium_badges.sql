-- Escudos para os pódios históricos de 2018 a 2025.
-- Reaproveita os escudos do arquivo 2026 pelo ID Cartola, sem associar por nome.
ALTER TABLE public.historical_competition_podiums
  ADD COLUMN IF NOT EXISTS badge_url text;

WITH archive_2026 AS (
  SELECT id
  FROM public.season_archives
  WHERE league = 'liga-jacarandas'
    AND season = 2026
    AND status = 'archived'
  ORDER BY archived_at DESC NULLS LAST
  LIMIT 1
),
badges_2026 AS (
  SELECT DISTINCT ON (s.cartola_team_id)
    s.cartola_team_id,
    s.badge_url
  FROM public.season_archive_standings s
  JOIN archive_2026 a ON a.id = s.archive_id
  WHERE s.cartola_team_id IS NOT NULL
    AND NULLIF(BTRIM(s.badge_url), '') IS NOT NULL
  ORDER BY s.cartola_team_id, s.position
)
UPDATE public.historical_competition_podiums h
SET badge_url = b.badge_url
FROM badges_2026 b
WHERE h.season BETWEEN 2018 AND 2025
  AND h.cartola_team_id = b.cartola_team_id
  AND NULLIF(BTRIM(h.badge_url), '') IS NULL;

-- Escudos enviados pelo administrador para equipes sem ID Cartola no histórico.
UPDATE public.historical_competition_podiums
SET badge_url = 'https://qibuwyrzeqazafknkiqm.supabase.co/storage/v1/object/public/team-badges/lovel-united.png'
WHERE season BETWEEN 2018 AND 2025
  AND cartola_team_id IS NULL
  AND team_name = 'Lovel United';

UPDATE public.historical_competition_podiums
SET badge_url = 'https://qibuwyrzeqazafknkiqm.supabase.co/storage/v1/object/public/team-badges/malafamorobol-hd.webp'
WHERE season BETWEEN 2018 AND 2025
  AND cartola_team_id IS NULL
  AND team_name = 'Malafamorobol HD';
