-- Allow the explicit final-round synchronization phases used by the cron dispatcher.
-- Existing phase values remain valid; this only extends the accepted state machine.
ALTER TABLE public.tournament_sync_state
  DROP CONSTRAINT IF EXISTS tournament_sync_state_last_sync_phase_check;

ALTER TABLE public.tournament_sync_state
  ADD CONSTRAINT tournament_sync_state_last_sync_phase_check
  CHECK (
    last_sync_phase = ANY (
      ARRAY[
        'NONE'::text,
        'SYNC_1'::text,
        'SYNC_2'::text,
        'FINAL_PENDING'::text,
        'FINAL_SYNC_1'::text,
        'FINAL_SYNC_2'::text
      ]
    )
  );
