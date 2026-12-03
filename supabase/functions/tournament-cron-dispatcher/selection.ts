export const DISPATCHER_FILTERABLE_LEAGUES = [
  'brasileirao_serie_a',
  'brasileirao_serie_b',
  'brasileirao_serie_c',
] as const;

export type DispatcherFilterableLeague = typeof DISPATCHER_FILTERABLE_LEAGUES[number];

export function resolveDispatcherLeagueSelection(raw: string | null): {
  leagues: DispatcherFilterableLeague[] | null;
  error: string | null;
} {
  if (raw === null) return { leagues: null, error: null };

  const requested = raw.split(',').map((value) => value.trim());
  if (requested.length === 0 || requested.some((value) => value.length === 0)) {
    return { leagues: null, error: 'Filtro de ligas vazio ou inválido' };
  }

  if (new Set(requested).size !== requested.length) {
    return { leagues: null, error: 'O filtro contém ligas repetidas' };
  }

  const allowed = new Set<string>(DISPATCHER_FILTERABLE_LEAGUES);
  const invalid = requested.filter((league) => !allowed.has(league));
  if (invalid.length > 0) {
    return { leagues: null, error: 'Filtro permitido somente para Brasileirão Séries A, B e C' };
  }

  return { leagues: requested as DispatcherFilterableLeague[], error: null };
}
