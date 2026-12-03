const FINAL_ROUND = 38;

export function getInitialRound(rodadaAtual?: number, statusMercado?: number): number {
  if (statusMercado === 6) return FINAL_ROUND;
  if (rodadaAtual == null || !Number.isFinite(rodadaAtual)) return 1;
  return Math.min(FINAL_ROUND, Math.max(1, Math.trunc(rodadaAtual)));
}
