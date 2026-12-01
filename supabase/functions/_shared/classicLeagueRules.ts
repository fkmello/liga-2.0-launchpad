export const CLASSIC_LEAGUE_EXPECTED_TEAMS = 60;

export type ClassicLeagueMarketStatus = {
  status_mercado: number;
  rodada_atual: number;
};

export type ClassicLeagueRosterTeam = {
  id: string;
  name: string;
  badge: string | null;
};

export function resolveClassicLeagueCompletedRound(market: ClassicLeagueMarketStatus): number {
  const status = Number(market.status_mercado);
  const currentRound = Number(market.rodada_atual);

  if (!Number.isInteger(currentRound) || currentRound < 1 || currentRound > 38) {
    throw new Error('Rodada atual retornada pela API Cartola é inválida.');
  }

  // A rodada 38 é exceção: após o encerramento definitivo não existe R39.
  if (status === 6 && currentRound === 38) return 38;
  if (status === 1 && currentRound > 1) return currentRound - 1;
  if (status === 1 && currentRound === 1) {
    throw new Error('Ainda não existe rodada concluída nesta temporada.');
  }
  if (status === 2) throw new Error('Mercado fechado; não há confirmação segura de rodada concluída.');
  if (status === 4) throw new Error('Mercado em manutenção; sincronização bloqueada.');
  if (status === 6) throw new Error('Temporada finalizada sem confirmação da rodada 38.');
  throw new Error(`Status de mercado não elegível para sincronização: ${status}.`);
}

export function parseClassicLeagueRoster(data: unknown): ClassicLeagueRosterTeam[] {
  const root = (data ?? {}) as { raw?: unknown };
  if (!Array.isArray(root.raw)) {
    throw new Error('Cache dados_externos:liga_classica sem campo raw válido.');
  }

  const teams: ClassicLeagueRosterTeam[] = [];
  for (const row of root.raw as unknown[][]) {
    if (!Array.isArray(row)) continue;
    const id = String(row[3] ?? '').trim();
    const name = String(row[2] ?? '').trim();
    if (!/^\d+$/.test(id) || !name) continue;
    teams.push({ id, name, badge: String(row[5] ?? '').trim() || null });
  }

  const uniqueIds = new Set(teams.map((team) => team.id));
  if (teams.length !== CLASSIC_LEAGUE_EXPECTED_TEAMS || uniqueIds.size !== CLASSIC_LEAGUE_EXPECTED_TEAMS) {
    throw new Error(
      `Cadastro da Liga Clássica inválido: esperados ${CLASSIC_LEAGUE_EXPECTED_TEAMS} times e IDs únicos; encontrados ${teams.length} linhas válidas e ${uniqueIds.size} IDs.`,
    );
  }

  return teams;
}


export type ClassicLeagueRoundPoints = {
  cartola_team_id: string;
  points_championship: number;
};

/**
 * Returns team IDs whose accumulated championship points did not change
 * between two consecutive rounds. Equality is exact; negative deltas remain valid.
 */
export function findUnchangedClassicLeagueTeams(
  current: ClassicLeagueRoundPoints[],
  previous: ClassicLeagueRoundPoints[],
): string[] {
  const previousByTeam = new Map(previous.map((point) => [
    point.cartola_team_id,
    point.points_championship,
  ]));

  return current
    .filter((point) =>
      previousByTeam.has(point.cartola_team_id) &&
      previousByTeam.get(point.cartola_team_id) === point.points_championship
    )
    .map((point) => point.cartola_team_id);
}


export type ClassicLeagueClosedPeriod = {
  period_key: string;
  final_round: number | null;
};

/**
 * Resolve a month's baseline from the nearest preceding month that is closed.
 * Inactive months are skipped; an open preceding month blocks publication and
 * must not fall back to the annual accumulated score.
 */
export function resolveClassicLeagueMonthlyBaseline(
  period: string,
  closedPeriods: ClassicLeagueClosedPeriod[],
  disabledPeriods: string[],
): number | null {
  const months = [
    'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO',
    'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
  ];
  const index = months.indexOf(period);
  if (index < 0) return null;
  if (index === 0) return 0;

  const closedByKey = new Map(closedPeriods.map((item) => [item.period_key, item.final_round]));
  const disabled = new Set(disabledPeriods);
  for (let previousIndex = index - 1; previousIndex >= 0; previousIndex--) {
    const previousMonth = months[previousIndex];
    if (disabled.has(previousMonth)) continue;
    const finalRound = closedByKey.get(previousMonth);
    return typeof finalRound === 'number' ? finalRound : null;
  }
  return 0;
}

/** Cartola stores accumulated scores with four decimals; neutralize binary float noise before cents formatting. */
export function formatClassicLeaguePoints(value: number): string {
  const adjustment = value === 0 ? 0 : Math.sign(value) * 1e-9;
  const rounded = Math.round((value + adjustment) * 100) / 100;
  return rounded.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
