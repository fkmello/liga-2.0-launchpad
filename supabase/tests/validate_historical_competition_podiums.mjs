import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const path = new URL("../drafts/historical_competition_podiums_2018_2025.json", import.meta.url);
const dataset = JSON.parse(await readFile(path, "utf8"));
const identityPath = new URL("../drafts/historical_technician_identity_review.json", import.meta.url);
const identityReview = JSON.parse(await readFile(identityPath, "utf8"));
const identityByTeamId = new Map();
for (const group of identityReview.confirmed_technician_identities) {
  for (const teamId of group.confirmed_team_ids) identityByTeamId.set(teamId, group.identity_key);
}

assert.equal(dataset.format_version, 1);
assert.equal(dataset.import_status, "draft_not_imported");
assert.match(dataset.scope, /2018-2025 only/);
assert.doesNotMatch(dataset.scope, /2026 data/i);

const expectedBySeason = new Map([
  [2018, 1], [2019, 7], [2020, 11], [2021, 10],
  [2022, 12], [2023, 12], [2024, 12], [2025, 13],
]);
const counts = new Map();
const keys = new Set();
let placements = 0;

for (const competition of dataset.season_competitions) {
  assert.ok(expectedBySeason.has(competition.season), `Unexpected season: ${competition.season}`);
  counts.set(competition.season, (counts.get(competition.season) ?? 0) + 1);

  const key = [competition.season, competition.tournament_slug, competition.edition_number].join("|");
  assert.ok(!keys.has(key), `Duplicate competition edition: ${key}`);
  keys.add(key);

  assert.ok([1, 3].includes(competition.podium_places), `Invalid podium_places: ${key}`);
  assert.equal(competition.entries.length, competition.podium_places, `Entry count mismatch: ${key}`);
  const positions = competition.entries.map((entry) => entry.position).sort((a, b) => a - b);
  assert.deepEqual(positions, Array.from({ length: competition.podium_places }, (_, i) => i + 1), `Invalid positions: ${key}`);

  const ids = competition.entries.map((entry) => entry.cartola_team_id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, `Duplicate team ID inside competition: ${key}`);

  for (const entry of competition.entries) {
    assert.ok(entry.technician_name?.trim(), `Missing technician name: ${key}`);
    assert.ok(entry.team_name?.trim(), `Missing team name: ${key}`);
    assert.ok(entry.cartola_team_id === null || /^\d+$/.test(entry.cartola_team_id), `Invalid Cartola ID: ${key}`);
    assert.equal(
      entry.technician_identity_key ?? null,
      entry.cartola_team_id ? identityByTeamId.get(entry.cartola_team_id) ?? null : null,
      `Unconfirmed or incorrect technician identity link: ${key} position ${entry.position}`
    );
  }
  placements += competition.entries.length;
}

assert.deepEqual([...counts.entries()].sort((a, b) => a[0] - b[0]), [...expectedBySeason.entries()]);
assert.equal(dataset.season_competitions.length, 78);
assert.equal(placements, 200);
assert.equal(dataset.season_competitions.flatMap((item) => item.entries).filter((entry) => entry.technician_identity_key).length, 44);

for (const slug of ["supercopa-do-brasil", "recopa-sulamericana", "supercopa-uefa"]) {
  for (const competition of dataset.season_competitions.filter((item) => item.tournament_slug === slug)) {
    assert.equal(competition.podium_places, 1, `Champion-only rule violated: ${competition.season} ${slug}`);
  }
}

const mundial2019 = dataset.season_competitions.find((item) => item.season === 2019 && item.tournament_slug === "mundial-de-clubes");
assert.equal(mundial2019?.podium_places, 1);
assert.equal(mundial2019?.entries[0]?.technician_name, "Leo Cominote");

for (const season of [2020, 2021]) {
  for (const slug of ["brasileirao-serie-a", "brasileirao-serie-b"]) {
    const editions = dataset.season_competitions
      .filter((item) => item.season === season && item.tournament_slug === slug)
      .map((item) => item.edition_number)
      .sort();
    assert.deepEqual(editions, [1, 2], `Expected two editions for ${season} ${slug}`);
  }
}

for (const season of [2020, 2025]) {
  const competition = dataset.season_competitions.find((item) => item.season === season && item.tournament_slug === (season === 2020 ? "sulamericana" : "europa-league"));
  assert.ok(competition?.entries.some((entry) => entry.technician_name === "Marcão Pereira" && entry.team_name === "S.C. CHOPP PIZZA" && entry.cartola_team_id === "1090533"));
}
assert.ok(!dataset.season_competitions.some((competition) =>
  competition.entries.some((entry) => entry.team_name === "SAF CHOPP PIZZA")
));

const missingIds = dataset.season_competitions.flatMap((competition) =>
  competition.entries.filter((entry) => entry.cartola_team_id === null).map((entry) => ({
    season: competition.season, slug: competition.tournament_slug,
    technician: entry.technician_name, team: entry.team_name,
  }))
);
assert.deepEqual(missingIds, [
  { season: 2019, slug: "libertadores", technician: "Victor Nagime", team: "Malafamorobol HD" },
  { season: 2019, slug: "europa-league", technician: "Júlio Lovel", team: "Lovel United" },
]);

console.log(`Historical podium dataset valid: ${dataset.season_competitions.length} competitions, ${placements} placements.`);
