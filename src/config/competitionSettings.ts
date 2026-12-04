export type SelectableCompetition = 'brasileirao' | 'campeoes' | 'copa_mundo';

export const COMPETITION_KEYS = {
  switcher: 'league_switcher_active',
  champions: 'league_opt_champions',
  worldCup: 'league_opt_copa_mundo',
  clubWorldCup: 'league_opt_copa_mundo_clubes',
} as const;

export type CompetitionSettingKey = typeof COMPETITION_KEYS[keyof typeof COMPETITION_KEYS];
export type CompetitionSettings = Record<CompetitionSettingKey, boolean>;
export const DEFAULT_COMPETITION_SETTINGS: CompetitionSettings = {
  league_switcher_active: false,
  league_opt_champions: false,
  league_opt_copa_mundo: false,
  league_opt_copa_mundo_clubes: false,
};

export function readCompetitionSettings(rows: { slug: string; enabled: boolean }[]): CompetitionSettings {
  const settings = { ...DEFAULT_COMPETITION_SETTINGS };
  for (const key of Object.values(COMPETITION_KEYS)) {
    settings[key] = rows.find(row => row.slug === key)?.enabled === true;
  }
  return settings;
}

export function availableCompetitions(settings: CompetitionSettings): SelectableCompetition[] {
  const options: SelectableCompetition[] = ['brasileirao'];
  if (!settings[COMPETITION_KEYS.switcher]) return options;
  if (settings[COMPETITION_KEYS.champions]) options.push('campeoes');
  if (settings[COMPETITION_KEYS.worldCup]) options.push('copa_mundo');
  // Club World Cup has no provider or tournament flow yet.
  return options;
}

export function resolveCompetition(selected: SelectableCompetition | null, settings: CompetitionSettings): SelectableCompetition | null {
  if (!settings[COMPETITION_KEYS.switcher]) return 'brasileirao';
  if (selected === null) return null;
  return availableCompetitions(settings).includes(selected) ? selected : 'brasileirao';
}