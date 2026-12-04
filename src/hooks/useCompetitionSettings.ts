import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { COMPETITION_KEYS, DEFAULT_COMPETITION_SETTINGS, readCompetitionSettings, type CompetitionSettingKey } from '@/config/competitionSettings';

export function useCompetitionSettings() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['competition-settings', user?.id ?? null];
  const query = useQuery({
    queryKey,
    enabled: !!user && !loading,
    queryFn: async () => {
      const { data, error } = await supabase.from('tournament_settings')
        .select('slug, enabled').in('slug', Object.values(COMPETITION_KEYS));
      if (error) throw error;
      return readCompetitionSettings(data ?? []);
    },
    staleTime: 0,
    refetchInterval: 60_000,
    retry: 1,
  });
  const update = useMutation({
    mutationFn: async ({ key, enabled }: { key: CompetitionSettingKey; enabled: boolean }) => {
      if (key === COMPETITION_KEYS.clubWorldCup && enabled) {
        throw new Error('Copa do Mundo de Clubes ainda não está disponível.');
      }
      const { data, error } = await supabase.from('tournament_settings')
        .upsert({ slug: key, enabled, updated_at: new Date().toISOString() }, { onConflict: 'slug' })
        .select('slug, enabled').single();
      if (error) throw error;
      return data;
    },
    onSuccess: row => {
      queryClient.setQueryData(queryKey, {
        ...(query.data ?? DEFAULT_COMPETITION_SETTINGS), [row.slug]: row.enabled,
      });
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  return {
    settings: query.isError ? DEFAULT_COMPETITION_SETTINGS : query.data ?? DEFAULT_COMPETITION_SETTINGS,
    ready: !loading && !!user && !query.isPending,
    isError: query.isError,
    refetch: query.refetch,
    update,
  };
}