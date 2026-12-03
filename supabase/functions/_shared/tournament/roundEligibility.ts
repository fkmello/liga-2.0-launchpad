/**
 * Determines whether the previous Cartola round maps to data this tournament
 * can actually update. The dispatcher receives the newly opened market round;
 * adapters update the previous round once the market is open.
 *
 * Undefined configuration preserves the existing behavior for league-style
 * tournaments such as Brasileirão Série A/B/C.
 */
export function isMarketRoundSyncable(
  currentMarketRound: number,
  syncableTargetRounds?: readonly number[],
): boolean {
  if (!syncableTargetRounds) return true;
  if (!Number.isInteger(currentMarketRound) || currentMarketRound <= 1) return false;
  return syncableTargetRounds.includes(currentMarketRound - 1);
}

/**
 * A rodada 38 é final: não haverá abertura de uma rodada 39 para disparar o
 * fluxo normal. Só estes torneios da temporada 2026 usam a janela de captura.
 */
export function isFinalRoundSyncEligible(
  league: string,
  season: number,
  marketStatus: number,
  currentRound: number,
): boolean {
  return season === 2026 && marketStatus === 6 && currentRound === 38 && [
    'copa_brasil',
    'brasileirao_serie_a',
    'brasileirao_serie_b',
    'brasileirao_serie_c',
  ].includes(league);
}
