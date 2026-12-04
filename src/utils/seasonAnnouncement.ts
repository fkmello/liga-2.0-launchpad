export function isFinalizedBrazilSeason(
  league: string | null,
  round: number | null | undefined,
  marketStatus: number | null,
): boolean {
  return league === 'brasileirao' && round === 38 && marketStatus === 6;
}
