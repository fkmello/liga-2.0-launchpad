import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLeagueProvider, useAppLeague } from '@/contexts/AppLeagueContext';
import { useCompetitionSettings } from '@/hooks/useCompetitionSettings';
import { COMPETITION_KEYS } from '@/config/competitionSettings';

const backend = vi.hoisted(() => ({
  rows: [] as { slug: string; enabled: boolean }[],
  writes: [] as { slug: string; enabled: boolean }[],
  fail: false,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-admin' }, loading: false }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({ in: async () => ({ data: backend.rows, error: backend.fail ? new Error('Denied') : null }) }),
      upsert: (row: { slug: string; enabled: boolean }) => ({ select: () => ({ single: async () => {
        backend.writes.push(row);
        backend.rows = [...backend.rows.filter(old => old.slug !== row.slug), row];
        return { data: row, error: null };
      } }) }),
    }),
  },
}));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}><AppLeagueProvider>{children}</AppLeagueProvider></QueryClientProvider>
  );
}

beforeEach(() => {
  backend.rows = [];
  backend.writes = [];
  backend.fail = false;
  localStorage.clear();
  sessionStorage.clear();
});

describe('Competition settings integration (isolated storage)', () => {
  it('uses Brasileirão on first login without opening selection when the master is off', async () => {
    const { result } = renderHook(() => useAppLeague(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.league).toBe('brasileirao');
    expect(result.current.switcherEnabled).toBe(false);
    expect(localStorage.getItem('app_league')).toBe('brasileirao');
    expect(backend.writes).toEqual([]);
  });
  it('saves master and Champions independently and reads both back through the shared state', async () => {
    const { result } = renderHook(() => ({ app: useAppLeague(), settings: useCompetitionSettings() }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.app.ready).toBe(true));
    await act(() => result.current.settings.update.mutateAsync({ key: COMPETITION_KEYS.champions, enabled: true }));
    await act(() => result.current.settings.update.mutateAsync({ key: COMPETITION_KEYS.switcher, enabled: true }));
    await waitFor(() => expect(result.current.app.availableLeagues).toEqual(['brasileirao', 'campeoes']));
    act(() => result.current.app.setLeague('campeoes'));
    expect(result.current.app.league).toBe('campeoes');
    await act(() => result.current.settings.update.mutateAsync({ key: COMPETITION_KEYS.switcher, enabled: false }));
    await waitFor(() => expect(result.current.app.league).toBe('brasileirao'));
    expect(result.current.app.switcherEnabled).toBe(false);
    expect(backend.rows.find(row => row.slug === COMPETITION_KEYS.champions)?.enabled).toBe(true);
    expect(backend.writes.map(row => row.slug)).toEqual([COMPETITION_KEYS.champions, COMPETITION_KEYS.switcher, COMPETITION_KEYS.switcher]);
  });
  it('rejects Club World Cup activation before issuing any write', async () => {
    const { result } = renderHook(() => useCompetitionSettings(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => {
      await expect(result.current.update.mutateAsync({ key: COMPETITION_KEYS.clubWorldCup, enabled: true })).rejects.toThrow('ainda não está disponível');
    });
    expect(backend.writes).toEqual([]);
  });
});