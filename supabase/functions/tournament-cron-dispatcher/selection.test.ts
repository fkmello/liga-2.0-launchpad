import { resolveDispatcherLeagueSelection } from './selection.ts';

Deno.test('sem filtro mantém execução completa do dispatcher', () => {
  const result = resolveDispatcherLeagueSelection(null);
  if (result.error !== null || result.leagues !== null) throw new Error('A execução padrão deve permanecer sem filtro.');
});

Deno.test('aceita somente as Séries A, B e C solicitadas', () => {
  const result = resolveDispatcherLeagueSelection('brasileirao_serie_a,brasileirao_serie_b,brasileirao_serie_c');
  if (result.error !== null || result.leagues?.length !== 3) throw new Error('As três séries devem ser aceitas.');
  if (result.leagues[0] !== 'brasileirao_serie_a' || result.leagues[2] !== 'brasileirao_serie_c') {
    throw new Error('A seleção deve preservar a ordem solicitada.');
  }
});

Deno.test('rejeita torneios fora da lista permitida', () => {
  const result = resolveDispatcherLeagueSelection('brasileirao_serie_a,copa_mundo');
  if (!result.error || result.leagues !== null) throw new Error('Torneios fora da lista devem ser rejeitados.');
});

Deno.test('rejeita filtros vazios, elementos vazios e duplicados', () => {
  for (const value of ['', 'brasileirao_serie_a,', 'brasileirao_serie_a,brasileirao_serie_a']) {
    const result = resolveDispatcherLeagueSelection(value);
    if (!result.error || result.leagues !== null) throw new Error(`Filtro inválido foi aceito: ${value}`);
  }
});
