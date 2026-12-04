INSERT INTO public.tournament_settings (slug, enabled, finished) VALUES
('league_switcher_active', false, false),
('league_opt_champions', false, false),
('league_opt_copa_mundo', false, false),
('league_opt_copa_mundo_clubes', false, false)
ON CONFLICT (slug) DO NOTHING;