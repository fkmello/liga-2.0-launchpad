-- Persist a single, shared end-of-season announcement for each Cartola season.
create table if not exists public.season_announcements (
  season_year integer primary key,
  next_year integer not null,
  message text not null,
  created_at timestamptz not null default now(),
  constraint season_announcements_years_check check (next_year = season_year + 1)
);

alter table public.season_announcements enable row level security;

grant select on public.season_announcements to authenticated;

create policy "Authenticated users can read season announcements"
  on public.season_announcements
  for select
  to authenticated
  using (true);

create or replace function public.get_or_create_season_announcement()
returns table (
  season_year integer,
  next_year integer,
  message text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select s.season
    into v_season
    from public.tournament_sync_state as s
   where s.league = 'brasileirao_serie_a'
     and s.current_round = 38
     and s.market_status = 6
   order by s.season desc
   limit 1;

  if v_season is null then
    return;
  end if;

  insert into public.season_announcements (season_year, next_year, message)
  values (
    v_season,
    v_season + 1,
    'Final da temporada ' || v_season ||
    ', obrigado a todos que participaram e aguardo vocês no próximo ano. ' || chr(10) || chr(10) ||
    'As inscrições para a rodada ' || (v_season + 1) ||
    ' já estão abertas, garanta já a sua vaga!'
  )
  on conflict on constraint season_announcements_pkey do nothing;

  return query
    select a.season_year, a.next_year, a.message
      from public.season_announcements as a
     where a.season_year = v_season;
end;
$$;

revoke all on function public.get_or_create_season_announcement() from public;
grant execute on function public.get_or_create_season_announcement() to authenticated;
