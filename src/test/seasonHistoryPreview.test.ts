import { describe, expect, it } from 'vitest';
import { buildSeasonHistoryPreview, getSeasonHistoryCacheKeys, parseCartolaNumber, type CacheSnapshot } from '../lib/seasonHistoryPreview';

describe('season history preview collector', () => {
  it('uses the requested season in year-specific cache keys', () => {
    const keys = getSeasonHistoryCacheKeys(2028);
    expect(keys).toContain('shadow/brasileirao_serie_a/2028');
    expect(keys).toContain('shadow/libertadores/2028');
    expect(keys).toContain('ranking_liga:ANUAL');
    expect(keys).not.toContain('shadow/brasileirao_serie_a/2026');
  });

  it('parses Cartola localized decimal values', () => {
    expect(parseCartolaNumber('2.943,09')).toBe(2943.09);
    expect(parseCartolaNumber('81,5')).toBe(81.5);
    expect(parseCartolaNumber('')).toBeNull();
  });

  it('normalizes the complete annual ranking without imposing a fixed team limit', () => {
    const rows = Array.from({ length: 63 }, (_, index) => ({
      position: String(index + 1),
      teamName: `Equipe ${index + 1}`,
      badge: '',
      total: '1.234,56',
    }));
    const preview = buildSeasonHistoryPreview(2026, [{
      cache_key: 'ranking_liga:ANUAL',
      type: 'classificacao',
      synced_at: '2026-10-31T12:00:00Z',
      data: { rankings: rows },
    }]);
    expect(preview.standings).toHaveLength(63);
    expect(preview.standings[0].totalPoints).toBe(1234.56);
    expect(preview.standings[62].position).toBe(63);
  });

  it('resolves single-match final and third-place results, preserving manual decisions', () => {
    const snapshot: CacheSnapshot = {
      cache_key: 'shadow/libertadores/2026',
      type: 'shadow_libertadores',
      synced_at: '2026-10-31T12:00:00Z',
      data: {
        metadata: { provider: 'cartola_brasileirao', source_type: 'api' },
        dados_externos: { rows: [
          ['Equipe A', '1', '', 'https://example.com/a.png'],
          ['Equipe B', '2', '', 'https://example.com/b.png'],
          ['Equipe C', '3', '', 'https://example.com/c.png'],
          ['Equipe D', '4', '', 'https://example.com/d.png'],
        ] },
        fases: { Final: { matches: [
          { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B', scoreIda1: '80,00', scoreIda2: '70,00' },
          { tipo: 'terceiro_lugar', team1: 'Equipe C', team2: 'Equipe D', scoreIda1: '50,00', scoreIda2: '50,00', manualWinner: 'Equipe D' },
        ] } },
      },
    };
    const preview = buildSeasonHistoryPreview(2026, [snapshot, {
      cache_key: 'ranking_liga:ANUAL', type: 'classificacao', synced_at: '2026-10-31T12:00:00Z',
      data: { rankings: [{ position: '1', teamName: 'Equipe A', badge: '', total: '100,00' }] },
    }]);
    const liberta = preview.tournaments.find(item => item.slug === 'libertadores')!;
    expect(liberta.status).toBe('complete');
    expect(liberta.podium.map(item => item.teamName)).toEqual(['Equipe A', 'Equipe B', 'Equipe D']);
    expect(liberta.podium[0].badgeUrl).toBe('https://example.com/a.png');
    expect(liberta.podium[2].decidedManually).toBe(true);
    expect(preview.standings[0].cartolaTeamId).toBe('1');
  });

  it('does not infer a winner from an unresolved aggregate tie', () => {
    const preview = buildSeasonHistoryPreview(2026, [{
      cache_key: 'campeoes',
      type: 'campeoes',
      synced_at: null,
      data: { fases: { Final: { matches: [
        { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B', score1: '70,00', score2: '70,00' },
      ] } } },
    }]);
    const champions = preview.tournaments.find(item => item.slug === 'champions-league')!;
    expect(champions.status).toBe('pending');
    expect(champions.podium).toHaveLength(0);
    expect(champions.warnings.some(warning => warning.includes('não possui resultado decisivo'))).toBe(true);
  });
});


describe('competition knockout formats', () => {
  const makeSnapshot = (cache_key: string, matches: Record<string, any>[]): CacheSnapshot => ({
    cache_key,
    type: 'knockout',
    synced_at: '2026-11-01T12:00:00Z',
    data: { fases: { Final: { matches } } },
  });

  it.each(['libertadores', 'sulamericana', 'champions-league'])(
    '%s waits for the single-match final and third-place game to have scores',
    (slug) => {
      const cacheKey = slug === 'libertadores' ? 'shadow/libertadores/2026'
        : slug === 'sulamericana' ? 'sulamericana:2026' : 'campeoes';
      const preview = buildSeasonHistoryPreview(2026, [makeSnapshot(cacheKey, [
        { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B' },
        { tipo: 'terceiro_lugar', team1: 'Equipe C', team2: 'Equipe D' },
      ])]);
      const tournament = preview.tournaments.find(item => item.slug === slug)!;
      expect(tournament.status).toBe('pending');
      expect(tournament.podium).toHaveLength(0);
    },
  );

  it('keeps a knockout tournament pending when the third-place match is missing', () => {
    const preview = buildSeasonHistoryPreview(2026, [makeSnapshot('campeoes', [
      { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B', score1: '2', score2: '1' },
    ])]);
    const tournament = preview.tournaments.find(item => item.slug === 'champions-league')!;
    expect(tournament.status).toBe('pending');
    expect(tournament.podium.map(item => item.position)).toEqual([1, 2]);
  });

  it('warns when an earlier two-legged knockout phase has unresolved results', () => {
    const preview = buildSeasonHistoryPreview(2026, [{
      cache_key: 'shadow/libertadores/2026',
      type: 'knockout',
      synced_at: '2026-11-01T12:00:00Z',
      data: { fases: {
        'Oitavas de Final': { matches: [] },
        'Quartas de Final': { matches: [] },
        Semifinal: { matches: [
          { team1: 'Equipe A', team2: 'Equipe B', scoreIda1: '80,00', scoreIda2: '70,00', scoreVolta1: '', scoreVolta2: '' },
        ] },
        Final: { matches: [
          { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B' },
          { tipo: 'terceiro_lugar', team1: 'Equipe C', team2: 'Equipe D' },
        ] },
      } },
    }]);
    const tournament = preview.tournaments.find(item => item.slug === 'libertadores')!;
    expect(tournament.status).toBe('pending');
    expect(tournament.warnings).toContain('Semifinal: 1 de 1 confronto(s) ainda sem resultado decisivo completo.');
  });

  it('does not treat an unidentified single match as the final', () => {
    const preview = buildSeasonHistoryPreview(2026, [makeSnapshot('copa_mundo', [
      { tipo: 'semifinal', team1: 'Equipe A', team2: 'Equipe B', score1: '3', score2: '1' },
    ])]);
    const tournament = preview.tournaments.find(item => item.slug === 'copa-do-mundo')!;
    expect(tournament.status).toBe('pending');
    expect(tournament.podium).toHaveLength(0);
  });

  it.each(['copa-do-brasil', 'libertadores', 'sulamericana', 'champions-league'])(
    '%s records a final and third-place match from one game each',
    (slug) => {
      const cacheKey = slug === 'copa-do-brasil' ? 'shadow/copa_brasil/2026'
        : slug === 'libertadores' ? 'shadow/libertadores/2026'
        : slug === 'sulamericana' ? 'sulamericana:2026' : 'campeoes';
      const preview = buildSeasonHistoryPreview(2026, [makeSnapshot(cacheKey, [
        { tipo: 'final', team1: 'Equipe A', team2: 'Equipe B', score1: '2', score2: '1' },
        { tipo: 'terceiro_lugar', team1: 'Equipe C', team2: 'Equipe D', score1: '0', score2: '1' },
      ])]);
      const tournament = preview.tournaments.find(item => item.slug === slug)!;
      expect(tournament.status).toBe('complete');
      expect(tournament.podium.map(item => item.teamName)).toEqual(['Equipe A', 'Equipe B', 'Equipe D']);
    },
  );
});


describe('season history preview production cache compatibility', () => {
  it('reads Brasileirão standings from classificacao.grupos.geral', () => {
    const snapshots: CacheSnapshot[] = ['a', 'b', 'c'].map((serie) => ({
      cache_key: `shadow/brasileirao_serie_${serie}/2026`,
      type: `shadow_brasileirao_serie_${serie}`,
      synced_at: '2026-12-03T23:20:00Z',
      data: { classificacao: { grupos: { geral: [{ nome: 'Equipe 1' }, { nome: 'Equipe 2' }] } } },
    }));
    const settings = ['a', 'b', 'c'].map((serie) => ({
      slug: `brasileirao-serie-${serie}`, enabled: true, finished: true,
    }));
    const preview = buildSeasonHistoryPreview(2026, snapshots, settings);
    for (const slug of ['brasileirao-serie-a', 'brasileirao-serie-b', 'brasileirao-serie-c']) {
      const tournament = preview.tournaments.find(item => item.slug === slug)!;
      expect(tournament.status).toBe('pending');
      expect(tournament.standingsCount).toBe(2);
      expect(tournament.podium).toHaveLength(0);
    }
  });

  it('prefers the current Sul-Americana shadow cache with resolved final and third-place scores', () => {
    const shadow: CacheSnapshot = {
      cache_key: 'shadow/sulamericana/2026',
      type: 'shadow_sulamericana',
      synced_at: '2026-11-30T20:20:00Z',
      data: {
        fases: {
          'Oitavas de Final': { matches: [] },
          'Quartas de Final': { matches: [] },
          Semifinal: { matches: [] },
          Final: { matches: [
            { matchNumber: 'FINAL', team1: 'Exterminador de Patos 40', team2: 'FONTINHA FC', scoreIda1: '100,06', scoreIda2: '81,06' },
            { matchNumber: '3º LUGAR', team1: 'AL-AOLI', team2: "Kariri's F.C", scoreIda1: '71,65', scoreIda2: '99,46' },
          ] },
        },
      },
    };
    const older: CacheSnapshot = {
      cache_key: 'sulamericana:2026',
      type: 'sulamericana',
      synced_at: '2026-10-29T19:29:00Z',
      data: { fases: { Final: { matches: [] } } },
    };
    const preview = buildSeasonHistoryPreview(2026, [older, shadow]);
    const tournament = preview.tournaments.find(item => item.slug === 'sulamericana')!;
    expect(tournament.sourceCacheKey).toBe('shadow/sulamericana/2026');
    expect(tournament.alternateSources.map(source => source.cacheKey)).toContain('sulamericana:2026');
    expect(tournament.status).toBe('complete');
    expect(tournament.podium.map(item => item.teamName)).toEqual([
      'Exterminador de Patos 40', 'FONTINHA FC', "Kariri's F.C",
    ]);
  });

  it('derives the Brasileirão A/B/C podium using the same tiebreak order as the frontend', () => {
    const snapshots: CacheSnapshot[] = ['a', 'b', 'c'].map((serie) => ({
      cache_key: `shadow/brasileirao_serie_${serie}/2026`,
      type: `shadow_brasileirao_serie_${serie}`,
      synced_at: '2026-12-04T10:00:00Z',
      data: {
        classificacao: { grupos: { geral: [
          { teamName: 'Equipe C', points: 70, wins: 20, goalDiff: 30, goalsFor: 100, position: 3 },
          { teamName: 'Equipe A', points: 75, wins: 21, goalDiff: 25, goalsFor: 90, position: 1 },
          { teamName: 'Equipe B', points: 75, wins: 22, goalDiff: 10, goalsFor: 80, position: 2 },
          { teamName: 'Equipe D', points: 60, wins: 18, goalDiff: 20, goalsFor: 75, position: 4 },
        ] } },
        dados_externos: { rows: [
          ['Equipe A', '101', '', 'https://example.com/a.png'],
          ['Equipe B', '102', '', 'https://example.com/b.png'],
          ['Equipe C', '103', '', 'https://example.com/c.png'],
        ] },
      },
    }));

    const settings = ['a', 'b', 'c'].map((serie) => ({
      slug: `brasileirao-serie-${serie}`, enabled: true, finished: true,
    }));
    const preview = buildSeasonHistoryPreview(2026, snapshots, settings);
    for (const slug of ['brasileirao-serie-a', 'brasileirao-serie-b', 'brasileirao-serie-c']) {
      const tournament = preview.tournaments.find(item => item.slug === slug)!;
      expect(tournament.status).toBe('complete');
      expect(tournament.standingsCount).toBe(4);
      expect(tournament.podium.map(entry => entry.teamName)).toEqual(['Equipe B', 'Equipe A', 'Equipe C']);
      expect(tournament.podium.map(entry => entry.position)).toEqual([1, 2, 3]);
      expect(tournament.podium[0].badgeUrl).toBe('https://example.com/b.png');
    }
  });

  it('does not confirm a Brasileirão podium when fewer than three valid teams exist', () => {
    const preview = buildSeasonHistoryPreview(2026, [{
      cache_key: 'shadow/brasileirao_serie_a/2026',
      type: 'shadow_brasileirao_serie_a',
      synced_at: null,
      data: { classificacao: { grupos: { geral: [
        { teamName: 'Equipe A', points: 75, wins: 21, goalDiff: 25, goalsFor: 90 },
        { teamName: 'Equipe B', points: 70, wins: 20, goalDiff: 30, goalsFor: 100 },
      ] } } },
    }], [{ slug: 'brasileirao-serie-a', enabled: true, finished: true }]);
    const tournament = preview.tournaments.find(item => item.slug === 'brasileirao-serie-a')!;
    expect(tournament.status).toBe('pending');
    expect(tournament.podium).toHaveLength(0);
    expect(tournament.warnings.some(warning => warning.includes('três equipes válidas'))).toBe(true);
  });

  it('uses administrator-confirmed Cartola IDs when team names changed during the season', () => {
    const preview = buildSeasonHistoryPreview(2026, [{
      cache_key: 'ranking_liga:ANUAL',
      type: 'classificacao',
      synced_at: '2026-12-04T11:50:00Z',
      data: { rankings: [
        { position: 10, teamName: 'Vandin Leicester FC', total: '100,00' },
        { position: 25, teamName: 'O Caveirão Demolidor S.A.F  - 8.0', total: '90,00' },
      ] },
    }]);
    expect(preview.standings.map(row => row.cartolaTeamId)).toEqual(['2498136', '44545734']);
    expect(preview.warnings.some(warning => warning.includes('não puderam ser vinculadas'))).toBe(false);
  });
});
