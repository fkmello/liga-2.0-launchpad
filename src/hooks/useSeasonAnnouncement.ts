import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface SeasonAnnouncement {
  season_year: number;
  next_year: number;
  message: string;
}

/**
 * Reads (and atomically creates, on first access) the shared announcement
 * for the finalized Brasileirão season. The database derives the season
 * from its trusted tournament sync state, never from the device calendar.
 */
export function useSeasonAnnouncement(enabled: boolean) {
  return useQuery<SeasonAnnouncement | null>({
    queryKey: ['season-announcement'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        'get_or_create_season_announcement' as never,
      );
      if (error) throw error;
      const rows = data as unknown as SeasonAnnouncement[] | null;
      return rows?.[0] ?? null;
    },
    enabled,
    staleTime: Infinity,
    retry: 2,
  });
}
