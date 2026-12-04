import { describe, expect, it } from 'vitest';
import { availableCompetitions, COMPETITION_KEYS, DEFAULT_COMPETITION_SETTINGS, readCompetitionSettings, resolveCompetition } from '@/config/competitionSettings';

describe('Competition availability rules', () => {
  it('defaults to Brasileirão with all four controls off', () => {
    expect(readCompetitionSettings([])).toEqual({
      league_switcher_active: false,
      league_opt_champions: false,
      league_opt_copa_mundo: false,
      league_opt_copa_mundo_clubes: false,
    });
    expect(resolveCompetition(null, DEFAULT_COMPETITION_SETTINGS)).toBe('brasileirao');
  });
  it('hides every extra competition while the master is off', () => {
    const settings = { ...DEFAULT_COMPETITION_SETTINGS, league_opt_champions: true, league_opt_copa_mundo: true };
    expect(availableCompetitions(settings)).toEqual(['brasileirao']);
    expect(resolveCompetition('campeoes', settings)).toBe('brasileirao');
  });
  it('offers only Brasileirão and Champions when only Champions is active', () => {
    const settings = { ...DEFAULT_COMPETITION_SETTINGS, league_switcher_active: true, league_opt_champions: true };
    expect(availableCompetitions(settings)).toEqual(['brasileirao', 'campeoes']);
    expect(resolveCompetition('campeoes', settings)).toBe('campeoes');
  });
  it('offers the national World Cup independently of Champions', () => {
    const settings = { ...DEFAULT_COMPETITION_SETTINGS, league_switcher_active: true, league_opt_copa_mundo: true };
    expect(availableCompetitions(settings)).toEqual(['brasileirao', 'copa_mundo']);
  });
  it('sends an old disabled preference back to Brasileirão', () => {
    expect(resolveCompetition('copa_mundo', { ...DEFAULT_COMPETITION_SETTINGS, league_switcher_active: true })).toBe('brasileirao');
  });
  it('allows first-login selection only when the master is on', () => {
    expect(resolveCompetition(null, { ...DEFAULT_COMPETITION_SETTINGS, league_switcher_active: true })).toBeNull();
  });
  it('never selects the unimplemented Club World Cup, even with a stale enabled row', () => {
    expect(availableCompetitions({ ...DEFAULT_COMPETITION_SETTINGS, league_switcher_active: true, league_opt_copa_mundo_clubes: true })).toEqual(['brasileirao']);
  });
  it('does not read or mutate existing tournament lifecycle settings', () => {
    const rows = [{ slug: 'champions-league', enabled: true }, { slug: 'brasileirao-serie-a', enabled: true }];
    expect(readCompetitionSettings(rows)[COMPETITION_KEYS.champions]).toBe(false);
    expect(rows).toEqual([{ slug: 'champions-league', enabled: true }, { slug: 'brasileirao-serie-a', enabled: true }]);
  });
});