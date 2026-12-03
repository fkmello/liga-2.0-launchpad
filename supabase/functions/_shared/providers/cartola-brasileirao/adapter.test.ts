import { extractMatches } from './adapter.ts';
import type { AdapterContext } from '../../tournament/types.ts';
import { calculateStandings } from '../../standings/engine.ts';
import { resolvePreset } from '../../standings/presets.ts';

Deno.test('scope=rodada atualiza apenas a rodada-alvo e mantém todas as rodadas na classificação', () => {
  const fases: Record<string, { matches: Array<Record<string, unknown>> }> = {};
  const idByName = new Map<string, string>();
  const scores = new Map<string, number | null>();

  for (let team = 1; team <= 20; team++) {
    idByName.set(`time${team}`, String(team));
    scores.set(String(team), 2.5);
  }

  for (let round = 1; round <= 38; round++) {
    const matches: Array<Record<string, unknown>> = [];
    for (let game = 0; game < 10; game++) {
      const home = game + 1;
      const away = game + 11;
      matches.push({
        team1: `Time ${home}`,
        team2: `Time ${away}`,
        score1: '1',
        score2: '0',
      });
    }
    fases[`rodada_${round}`] = JSON.stringify({ matches });
  }

  const ctx: AdapterContext = {
    league: 'brasileirao_serie_a',
    season: 2026,
    scope: { kind: 'rodada', rodada: 38 },
    fetchJson: async () => ({}),
    previous: {
      fases,
      classificacao: { grupos: {} },
      dados_externos: { rows: [] },
    },
  };

  const result = extractMatches(ctx, 38, scores, idByName);

  if (result.matches.length !== 380) {
    throw new Error(`Esperadas 380 partidas acumuladas; recebidas: ${result.matches.length}`);
  }
  if (result.matches.filter((match) => match.round === 'rodada_38').length !== 10) {
    throw new Error('A rodada 38 deve continuar representada por exatamente 10 partidas.');
  }
  if ((result.fases.rodada_38 as { matches: Array<{ score1: unknown }> }).matches[0].score1 !== '2,50') {
    throw new Error('Os placares da rodada-alvo devem ser atualizados com a pontuação da API.');
  }
  if ((result.fases.rodada_1 as { matches: Array<{ score1: unknown }> }).matches[0].score1 !== '1') {
    throw new Error('Os placares das rodadas anteriores devem permanecer preservados.');
  }

  if (typeof result.fases.rodada_1 !== 'object' || typeof result.fases.rodada_38 !== 'object') {\n    throw new Error('As fases serializadas devem ser normalizadas para objetos antes de serem salvas.');\n  }\n\n  const standings = calculateStandings(result.matches, resolvePreset('CBF')).geral;
  if (!standings || standings.length !== 20 || standings.some((team) => team.played !== 38)) {
    throw new Error('A classificação deve conter 20 times, cada um com 38 jogos disputados.');
  }
});


Deno.test('extractMatches também aceita fases que já são objetos', () => {
  const ctx: AdapterContext = {
    league: 'brasileirao_serie_a',
    season: 2026,
    scope: { kind: 'rodada', rodada: 1 },
    fetchJson: async () => ({}),
    previous: {
      fases: {
        rodada_1: {
          matches: [
            { team1: 'Time 1', team2: 'Time 11', score1: '2', score2: '1' },
          ],
        },
      },
      classificacao: { grupos: {} },
      dados_externos: { rows: [] },
    },
  };
  const result = extractMatches(ctx, null, new Map(), new Map());
  if (result.matches.length !== 1 || result.matches[0].homeGoals !== 2) {
    throw new Error('Fases já armazenadas como objetos devem continuar funcionando.');
  }
});
