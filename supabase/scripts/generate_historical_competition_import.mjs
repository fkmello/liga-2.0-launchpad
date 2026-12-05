import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const dataset = JSON.parse(await readFile(new URL("drafts/historical_competition_podiums_2018_2025.json", root), "utf8"));
const identityReview = JSON.parse(await readFile(new URL("drafts/historical_technician_identity_review.json", root), "utf8"));

assert.equal(dataset.import_status, "draft_not_imported");
assert.equal(dataset.season_competitions.length, 78);
const entries = dataset.season_competitions.flatMap((competition) =>
  competition.entries.map((entry) => ({ ...entry, ...competition }))
);
assert.equal(entries.length, 200);

const confirmed = identityReview.confirmed_technician_identities;
const identityByTeamId = new Map();
for (const identity of confirmed) {
  for (const teamId of identity.confirmed_team_ids) identityByTeamId.set(teamId, identity);
}
for (const entry of entries) {
  const expected = entry.cartola_team_id ? identityByTeamId.get(entry.cartola_team_id)?.identity_key ?? null : null;
  assert.equal(entry.technician_identity_key ?? null, expected, "Dataset contains an unconfirmed technician link");
}

const q = (value) => value == null ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
const n = (value) => String(Number(value));
const values = (rows, fields) => rows.map((row) => "(" + fields.map((field) => field(row)).join(", ") + ")").join(",\n");

const seasons = [...new Set(dataset.season_competitions.map((c) => c.season))].sort((a, b) => a - b);
const competitions = dataset.season_competitions;
const teamsById = new Map();
const missingTeams = [];
const teamRecords = new Map();

for (const entry of entries) {
  const teamKey = entry.cartola_team_id ? `cartola:${entry.cartola_team_id}` : `historical:${entry.season}:${entry.tournament_slug}:${entry.edition_number}:${entry.position}`;
  if (entry.cartola_team_id) teamsById.set(entry.cartola_team_id, { cartola_team_id: entry.cartola_team_id });
  else missingTeams.push({ source_key: teamKey });
  const recordKey = `${entry.season}|${teamKey}`;
  if (!teamRecords.has(recordKey)) teamRecords.set(recordKey, {
    season: entry.season, team_key: teamKey, cartola_team_id: entry.cartola_team_id,
    source_key: entry.cartola_team_id ? null : teamKey, original_team_name: entry.team_name,
  });
}

const competitionRows = competitions.map((c) => {
  const byPosition = new Map(c.entries.map((entry) => [entry.position, entry]));
  return {
    season: c.season, slug: c.tournament_slug, name: c.tournament_name,
    edition: c.edition_number, places: c.podium_places,
    champion: byPosition.get(1).team_name,
    runnerUp: byPosition.get(2)?.team_name ?? null,
    third: byPosition.get(3)?.team_name ?? null,
  };
});

const sql = [];
sql.push("-- Generated from the user-provided 2018-2025 dataset. Idempotent; no 2026 rows are touched.");
sql.push("BEGIN;");
sql.push(`INSERT INTO public.season_archives (league, season, status, summary, archived_at, archive_type)
VALUES
${values(seasons, (season) => [q("liga-jacarandas"), n(season), q("archived"), q(JSON.stringify({ coverage: "podium_only", source: "user-provided historical podiums", import_version: 1 } )) + "::jsonb", "now()", q("competition_history")].join(", "))}
ON CONFLICT (league, season) DO NOTHING;`);
sql.push(`DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.season_archives
    WHERE league = 'liga-jacarandas' AND season BETWEEN 2018 AND 2025
      AND archive_type IS DISTINCT FROM 'competition_history'
  ) THEN
    RAISE EXCEPTION 'Historical import stopped: an existing 2018-2025 archive is not marked competition_history';
  END IF;
END
$guard$;`);

sql.push(`INSERT INTO public.technicians (display_name, identity_key)
VALUES
${values(confirmed, (identity) => [q(identity.canonical_display_name), q(identity.identity_key)].join(", "))}
ON CONFLICT (identity_key) WHERE identity_key IS NOT NULL DO NOTHING;`);

const teamIdRows = [...teamsById.keys()].sort().map((id) => ({ id }));
sql.push(`INSERT INTO public.teams (cartola_team_id)
VALUES
${values(teamIdRows, (team) => q(team.id))}
ON CONFLICT DO NOTHING;`);
const uniqueMissing = [...new Map(missingTeams.map((team) => [team.source_key, team])).values()];
sql.push(`INSERT INTO public.teams (source_key)
VALUES
${values(uniqueMissing, (team) => q(team.source_key))}
ON CONFLICT DO NOTHING;`);

sql.push(`INSERT INTO public.season_archive_competitions
  (archive_id, tournament_slug, tournament_name, edition_number, podium_places, status,
   champion_name, runner_up_name, third_place_name, source_snapshot)
SELECT a.id, v.slug, v.name, v.edition, v.places, 'complete',
       v.champion, v.runner_up, v.third,
       jsonb_build_object('coverage', 'podium_only', 'source', 'user-provided historical podiums')
FROM (VALUES
${values(competitionRows, (c) => [n(c.season), q(c.slug), q(c.name), n(c.edition), n(c.places), q(c.champion), q(c.runnerUp), q(c.third)].join(", "))}
) AS v(season, slug, name, edition, places, champion, runner_up, third)
JOIN public.season_archives a ON a.league = 'liga-jacarandas' AND a.season = v.season
ON CONFLICT DO NOTHING;`);

const recordRows = [...teamRecords.values()];
sql.push(`INSERT INTO public.season_team_records (archive_id, team_id, original_team_name)
SELECT a.id, t.id, v.original_team_name
FROM (VALUES
${values(recordRows, (r) => [n(r.season), q(r.cartola_team_id), q(r.source_key), q(r.original_team_name)].join(", "))}
) AS v(season, cartola_team_id, source_key, original_team_name)
JOIN public.season_archives a ON a.league = 'liga-jacarandas' AND a.season = v.season
JOIN public.teams t ON (v.cartola_team_id IS NOT NULL AND t.cartola_team_id = v.cartola_team_id)
                    OR (v.source_key IS NOT NULL AND t.source_key = v.source_key)
ON CONFLICT (archive_id, team_id) DO NOTHING;`);

sql.push(`INSERT INTO public.season_competition_entries
  (archive_id, competition_id, season_team_record_id, technician_id, position,
   original_team_name, original_technician_name)
SELECT a.id, c.id, r.id, tech.id, v.position, v.team_name, v.technician_name
FROM (VALUES
${values(entries, (e) => {
  const sourceKey = e.cartola_team_id ? null : `historical:${e.season}:${e.tournament_slug}:${e.edition_number}:${e.position}`;
  return [n(e.season), q(e.tournament_slug), n(e.edition_number), n(e.position), q(e.cartola_team_id), q(sourceKey), q(e.technician_identity_key ?? null), q(e.team_name), q(e.technician_name)].join(", ");
})}
) AS v(season, slug, edition, position, cartola_team_id, source_key, identity_key, team_name, technician_name)
JOIN public.season_archives a ON a.league = 'liga-jacarandas' AND a.season = v.season
JOIN public.season_archive_competitions c
  ON c.archive_id = a.id AND c.tournament_slug = v.slug AND c.edition_number = v.edition
JOIN public.teams t ON (v.cartola_team_id IS NOT NULL AND t.cartola_team_id = v.cartola_team_id)
                    OR (v.source_key IS NOT NULL AND t.source_key = v.source_key)
JOIN public.season_team_records r ON r.archive_id = a.id AND r.team_id = t.id
LEFT JOIN public.technicians tech ON tech.identity_key = v.identity_key
ON CONFLICT DO NOTHING;`);

sql.push(`DO $verify$
DECLARE
  competition_count integer;
  entry_count integer;
  archive_count integer;
BEGIN
  SELECT count(*) INTO archive_count FROM public.season_archives
    WHERE league = 'liga-jacarandas' AND season BETWEEN 2018 AND 2025
      AND archive_type = 'competition_history';
  SELECT count(*) INTO competition_count FROM public.season_archive_competitions c
    JOIN public.season_archives a ON a.id = c.archive_id
    WHERE a.league = 'liga-jacarandas' AND a.season BETWEEN 2018 AND 2025;
  SELECT count(*) INTO entry_count FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id = e.archive_id
    WHERE a.league = 'liga-jacarandas' AND a.season BETWEEN 2018 AND 2025;
  IF archive_count <> 8 OR competition_count <> 78 OR entry_count <> 200 THEN
    RAISE EXCEPTION 'Historical import verification failed: archives %, competitions %, entries %',
      archive_count, competition_count, entry_count;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.season_competition_entries e
    JOIN public.season_archives a ON a.id = e.archive_id
    WHERE a.league = 'liga-jacarandas' AND a.season BETWEEN 2018 AND 2025
      AND e.technician_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.technicians t WHERE t.id = e.technician_id)
  ) THEN
    RAISE EXCEPTION 'Historical import contains an invalid technician reference';
  END IF;
END
$verify$;
COMMIT;
`);

process.stdout.write(sql.join("\n\n") + "\n");
