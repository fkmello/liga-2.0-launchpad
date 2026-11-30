import type { ConfrontoCopa, PodiumEntry } from '@/hooks/useGoogleSheets';

const parseScore = (value: string | undefined): number | null => {
  if (value == null || String(value).trim() === '') return null;
  const parsed = Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Builds a complete podium from the final and third-place match results.
 * Returns null until both matches have two teams and decisive numeric scores.
 */
export function buildTournamentPodium(matches: ConfrontoCopa[]): PodiumEntry[] | null {
  const finalMatch = matches.find(match => match.matchNumber.trim().toUpperCase() === 'FINAL');
  const thirdPlaceMatch = matches.find(match => {
    const label = match.matchNumber.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return label.includes('3') && label.includes('LUGAR');
  });

  if (!finalMatch || !thirdPlaceMatch) return null;

  const resolve = (match: ConfrontoCopa) => {
    const score1 = parseScore(match.scoreIda1);
    const score2 = parseScore(match.scoreIda2);
    if (!match.team1?.trim() || !match.team2?.trim() || score1 === null || score2 === null || score1 === score2) {
      return null;
    }
    return score1 > score2
      ? [{ team: match.team1.trim(), badge: match.team1Badge ?? '' }, { team: match.team2.trim(), badge: match.team2Badge ?? '' }]
      : [{ team: match.team2.trim(), badge: match.team2Badge ?? '' }, { team: match.team1.trim(), badge: match.team1Badge ?? '' }];
  };

  const finalists = resolve(finalMatch);
  const third = resolve(thirdPlaceMatch);
  if (!finalists || !third) return null;

  return [
    { position: 1, team: finalists[0].team, badge: finalists[0].badge },
    { position: 2, team: finalists[1].team, badge: finalists[1].badge },
    { position: 3, team: third[0].team, badge: third[0].badge },
  ];
}
