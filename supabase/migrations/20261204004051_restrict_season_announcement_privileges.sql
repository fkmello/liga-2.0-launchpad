revoke all on table public.season_announcements from public, anon, authenticated;
grant select on table public.season_announcements to authenticated;

revoke all on function public.get_or_create_season_announcement() from public, anon;
grant execute on function public.get_or_create_season_announcement() to authenticated;
