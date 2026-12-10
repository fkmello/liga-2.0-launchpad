-- RASCUNHO DE MODELAGEM — NÃO EXECUTAR
-- Este arquivo é material de revisão, NÃO é uma migration Supabase.
-- Não possui timestamp gerado pelo Supabase CLI e não deve ser movido para
-- supabase/migrations nem aplicado em produção sem revisão e validação.
--
-- Escopo: identidade permanente de técnicos, equipes Cartola, snapshots
-- por temporada e histórico de convites da Liga Jacarandás.
-- Não altera a estrutura nem os fluxos legados de invite_codes,
-- redeem_invite_code, user_teams, profiles ou Auth.
-- A RPC nova de resgate lê e grava/upserta user_teams e atualiza profiles;
-- o trigger handle_new_user() e a função legada permanecem intocados.
-- Schema remoto conferido em leitura em 10/12/2026: colunas de user_teams e
-- profiles, índice único (user_id, id_cartola, league), trigger Auth e políticas
-- RLS existentes são compatíveis com este desenho. Revalidar antes da implantação.

begin;

create table public.league_managers (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(btrim(display_name)) > 0),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

comment on table public.league_managers is
  'Identidade permanente de técnico da Liga Jacarandás; independente da conta Auth.';

create table public.league_cartola_teams (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.league_managers(id) on delete restrict,
  cartola_team_id text not null unique
    check (length(btrim(cartola_team_id)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint league_cartola_teams_id_manager_unique unique (id, manager_id)
);

comment on table public.league_cartola_teams is
  'Identidade permanente da equipe Cartola; o ID Cartola não pode ser transferido no fluxo normal.';

create table public.league_manager_seasons (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.league_managers(id) on delete restrict,
  season integer not null check (season >= 2018),
  status text not null default 'pending'
    check (status in ('pending', 'registered', 'closed')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint league_manager_seasons_manager_season_unique unique (manager_id, season),
  constraint league_manager_seasons_id_manager_unique unique (id, manager_id)
);

create table public.league_team_seasons (
  id uuid primary key default gen_random_uuid(),
  manager_season_id uuid not null,
  manager_id uuid not null,
  cartola_team_record_id uuid not null,
  team_name_snapshot text not null
    check (length(btrim(team_name_snapshot)) > 0),
  serie text not null check (serie in ('A', 'B', 'C')),
  created_at timestamptz not null default now(),
  constraint league_team_seasons_manager_season_fk
    foreign key (manager_season_id, manager_id)
    references public.league_manager_seasons(id, manager_id)
    on delete restrict,
  constraint league_team_seasons_cartola_team_fk
    foreign key (cartola_team_record_id, manager_id)
    references public.league_cartola_teams(id, manager_id)
    on delete restrict,
  constraint league_team_seasons_one_team_per_season
    unique (manager_season_id, cartola_team_record_id)
);

comment on table public.league_team_seasons is
  'Snapshot sazonal; cartola_team_record_id referencia league_cartola_teams.id (ID interno), enquanto league_cartola_teams.cartola_team_id guarda o ID externo do Cartola. A série A/B/C é sazonal e pode mudar entre temporadas.';

create table public.league_manager_invites (
  id uuid primary key default gen_random_uuid(),
  manager_season_id uuid not null
    references public.league_manager_seasons(id) on delete restrict,
  code_hash text not null unique
    check (length(code_hash) = 64),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  superseded_at timestamptz,
  revoked_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  constraint league_manager_invites_terminal_state_exclusive
    check (num_nonnulls(superseded_at, revoked_at, used_at) <= 1)
);

comment on table public.league_manager_invites is
  'Histórico de convites; somente SHA-256 do código é persistido, nunca o código bruto.';

create table public.league_manager_rate_limits (
  key_hash text not null check (length(key_hash) = 64 and key_hash !~ '[^a-f0-9]'),
  action text not null check (action in ('validate', 'redeem')),
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0),
  updated_at timestamptz not null default now(),
  primary key (key_hash, action)
);

comment on table public.league_manager_rate_limits is
  'Contadores temporários de rate limit; armazena somente HMAC do identificador, nunca IP em texto.';

-- No máximo um convite não substituído e não revogado por inscrição.
-- O índice também mantém convites utilizados bloqueando nova emissão para a
-- mesma inscrição. A renovação pode ocorrer enquanto a inscrição estiver
-- pendente e sem resgate; o convite anterior é substituído na mesma transação.
create unique index league_manager_invites_one_current_per_season
  on public.league_manager_invites (manager_season_id)
  where superseded_at is null
    and revoked_at is null;

create index league_manager_seasons_season_idx
  on public.league_manager_seasons (season);

-- Apoia consultas por técnico e verificações de integridade das FKs.
create index league_manager_seasons_manager_idx
  on public.league_manager_seasons (manager_id);

create index league_cartola_teams_manager_idx
  on public.league_cartola_teams (manager_id);

create index league_team_seasons_manager_season_idx
  on public.league_team_seasons (manager_season_id);

create index league_team_seasons_cartola_team_idx
  on public.league_team_seasons (cartola_team_record_id);

-- A função de rate limit remove registros antigos usando updated_at.
create index league_manager_rate_limits_updated_at_idx
  on public.league_manager_rate_limits (updated_at);

create index league_manager_invites_expiry_idx
  on public.league_manager_invites (expires_at)
  where superseded_at is null and revoked_at is null and used_at is null;



-- Operações administrativas transacionais. Rascunhos chamados somente pela Edge Function.
create or replace function public.manager_registration_admin_create(
  p_admin_user_id uuid,
  p_display_name text,
  p_season integer,
  p_auth_user_id uuid,
  p_teams jsonb,
  p_code_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  v_manager_id uuid;
  v_season_id uuid;
  v_record_id uuid;
  v_invite_id uuid;
  v_team record;
  v_team_count integer;
  v_distinct_ids integer;
begin
  if not exists (
    select 1 from public.user_roles
    where user_id = p_admin_user_id and role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if nullif(btrim(p_display_name), '') is null
     or p_season is null
     or p_season < 2018
     or p_teams is null
     or jsonb_typeof(p_teams) is distinct from 'array'
     or p_code_hash is null
     or length(p_code_hash) <> 64
     or p_code_hash ~ '[^a-f0-9]'
     or p_expires_at is null
     or p_expires_at <= now() then
    raise exception 'INVALID_REGISTRATION_INPUT';
  end if;

  if jsonb_array_length(p_teams) = 0 then
    raise exception 'INVALID_TEAM_DATA';
  end if;

  select count(*), count(distinct btrim(x.cartola_team_id))
    into v_team_count, v_distinct_ids
  from jsonb_to_recordset(p_teams) as x(
    team_name text, cartola_team_id text, serie text
  );

  if v_team_count = 0 or v_team_count <> v_distinct_ids
     or exists (
       select 1
       from jsonb_to_recordset(p_teams) as x(
         team_name text, cartola_team_id text, serie text
       )
       where nullif(btrim(x.team_name), '') is null
          or nullif(btrim(x.cartola_team_id), '') is null
          or x.serie is null
          or x.serie not in ('A', 'B', 'C')
     ) then
    raise exception 'INVALID_TEAM_DATA';
  end if;

  -- Evita criar convites que nunca poderão ser resgatados por causa de
  -- titularidade legada. Se a conta já selecionada for a mesma titular,
  -- permitimos o cadastro para que o resgate faça upsert sem duplicar.
  if exists (
    select 1
    from jsonb_to_recordset(p_teams) as x(
      team_name text, cartola_team_id text, serie text
    )
    join public.user_teams ut
      on ut.id_cartola = btrim(x.cartola_team_id)
    where p_auth_user_id is null or ut.user_id <> p_auth_user_id
  ) then
    raise exception 'TEAM_ALREADY_ASSIGNED_TO_ANOTHER_USER';
  end if;

  if p_auth_user_id is not null then
    if not exists (select 1 from auth.users where id = p_auth_user_id) then
      raise exception 'AUTH_USER_NOT_FOUND';
    end if;
    if exists (
      select 1 from public.league_managers
      where auth_user_id = p_auth_user_id
    ) then
      raise exception 'AUTH_USER_ALREADY_LINKED';
    end if;
  end if;

  insert into public.league_managers(display_name, auth_user_id, created_by)
  values (btrim(p_display_name), p_auth_user_id, p_admin_user_id)
  returning id into v_manager_id;

  insert into public.league_manager_seasons(manager_id, season, created_by)
  values (v_manager_id, p_season, p_admin_user_id)
  returning id into v_season_id;

  for v_team in
    select btrim(x.team_name) as team_name,
           btrim(x.cartola_team_id) as cartola_team_id,
           x.serie
    from jsonb_to_recordset(p_teams) as x(
      team_name text, cartola_team_id text, serie text
    )
  loop
    insert into public.league_cartola_teams(manager_id, cartola_team_id, created_by)
    values (v_manager_id, v_team.cartola_team_id, p_admin_user_id)
    returning id into v_record_id;

    insert into public.league_team_seasons(
      manager_season_id, manager_id, cartola_team_record_id,
      team_name_snapshot, serie
    )
    values (
      v_season_id, v_manager_id, v_record_id,
      v_team.team_name, v_team.serie
    );
  end loop;

  insert into public.league_manager_invites(
    manager_season_id, code_hash, expires_at, created_by
  )
  values (v_season_id, p_code_hash, p_expires_at, p_admin_user_id)
  returning id into v_invite_id;

  return jsonb_build_object(
    'manager_id', v_manager_id,
    'manager_season_id', v_season_id,
    'invite_id', v_invite_id
  );
end;
$fn$;

create or replace function public.manager_registration_admin_renew(
  p_admin_user_id uuid,
  p_manager_season_id uuid,
  p_code_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  v_status text;
  v_invite_id uuid;
begin
  if not exists (
    select 1 from public.user_roles
    where user_id = p_admin_user_id and role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if p_code_hash is null or length(p_code_hash) <> 64
     or p_code_hash ~ '[^a-f0-9]'
     or p_expires_at is null or p_expires_at <= now() then
    raise exception 'INVALID_INVITE_INPUT';
  end if;

  select status into v_status
  from public.league_manager_seasons
  where id = p_manager_season_id
  for update;

  if not found then raise exception 'MANAGER_SEASON_NOT_FOUND'; end if;
  if v_status <> 'pending' then raise exception 'REGISTRATION_NOT_AVAILABLE'; end if;

  if exists (
    select 1 from public.league_manager_invites
    where manager_season_id = p_manager_season_id and used_at is not null
  ) then
    raise exception 'INVITE_ALREADY_USED';
  end if;

  update public.league_manager_invites
  set superseded_at = now()
  where manager_season_id = p_manager_season_id
    and superseded_at is null and revoked_at is null and used_at is null;

  insert into public.league_manager_invites(
    manager_season_id, code_hash, expires_at, created_by
  )
  values (p_manager_season_id, p_code_hash, p_expires_at, p_admin_user_id)
  returning id into v_invite_id;

  return jsonb_build_object('invite_id', v_invite_id);
end;
$fn$;

create or replace function public.manager_registration_admin_revoke(
  p_admin_user_id uuid,
  p_invite_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  v_updated integer;
begin
  if not exists (
    select 1 from public.user_roles
    where user_id = p_admin_user_id and role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  update public.league_manager_invites
  set revoked_at = now()
  where id = p_invite_id
    and used_at is null
    and superseded_at is null
    and revoked_at is null;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'INVITE_NOT_REVOCABLE'; end if;
  return true;
end;
$fn$;


create or replace function public.manager_registration_consume_rate_limit(
  p_key_hash text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_attempt_count integer;
begin
  if p_key_hash is null or length(p_key_hash) <> 64
     or p_key_hash ~ '[^a-f0-9]'
     or p_action not in ('validate', 'redeem')
     or p_limit < 1
     or p_window_seconds < 1 then
    raise exception 'INVALID_RATE_LIMIT_INPUT';
  end if;

  insert into public.league_manager_rate_limits as current_limit(
    key_hash, action, window_started_at, attempt_count, updated_at
  )
  values (p_key_hash, p_action, now(), 1, now())
  on conflict (key_hash, action) do update
  set window_started_at = case
        when current_limit.window_started_at
             + make_interval(secs => p_window_seconds) <= now()
          then now()
        else current_limit.window_started_at
      end,
      attempt_count = case
        when current_limit.window_started_at
             + make_interval(secs => p_window_seconds) <= now()
          then 1
        else current_limit.attempt_count + 1
      end,
      updated_at = now()
  returning attempt_count into v_attempt_count;

  delete from public.league_manager_rate_limits
  where updated_at < now() - interval '2 days';

  return v_attempt_count <= p_limit;
end;
$fn$;

create or replace function public.manager_registration_redeem(
  p_user_id uuid,
  p_code_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $fn$
declare
  v_invite public.league_manager_invites%rowtype;
  v_season public.league_manager_seasons%rowtype;
  v_manager public.league_managers%rowtype;
  v_manager_season_id uuid;
  v_team record;
  v_team_count integer := 0;
  v_first_team_name text;
begin
  if p_user_id is null or p_code_hash is null
     or length(p_code_hash) <> 64 or p_code_hash ~ '[^a-f0-9]' then
    raise exception 'INVALID_INVITE';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'AUTH_USER_NOT_FOUND';
  end if;

  -- Ordem global de bloqueio: inscrição sazonal -> convite -> técnico.
  -- A renovação já bloqueia primeiro a inscrição; manter a mesma ordem evita
  -- deadlock entre um resgate e uma renovação concorrentes.
  select manager_season_id into v_manager_season_id
  from public.league_manager_invites
  where code_hash = p_code_hash;

  if not found then
    raise exception 'INVITE_INVALID_OR_EXPIRED';
  end if;

  select * into v_season
  from public.league_manager_seasons
  where id = v_manager_season_id
  for update;

  if not found or v_season.status <> 'pending' then
    raise exception 'REGISTRATION_NOT_AVAILABLE';
  end if;

  -- Releitura com bloqueio após obter o lock da inscrição: se uma renovação
  -- venceu a corrida, o convite antigo já estará marcado como substituído.
  select * into v_invite
  from public.league_manager_invites
  where code_hash = p_code_hash
    and manager_season_id = v_manager_season_id
  for update;

  if not found or v_invite.used_at is not null
     or v_invite.revoked_at is not null
     or v_invite.superseded_at is not null
     or v_invite.expires_at <= now() then
    raise exception 'INVITE_INVALID_OR_EXPIRED';
  end if;

  select * into v_manager
  from public.league_managers
  where id = v_season.manager_id
  for update;

  if not found then raise exception 'MANAGER_NOT_FOUND'; end if;
  if v_manager.auth_user_id is not null and v_manager.auth_user_id <> p_user_id then
    raise exception 'INVITE_ACCOUNT_MISMATCH';
  end if;
  if exists (
    select 1 from public.league_managers
    where auth_user_id = p_user_id and id <> v_manager.id
  ) then
    raise exception 'AUTH_USER_ALREADY_LINKED';
  end if;

  if not exists (
    select 1 from public.league_team_seasons
    where manager_season_id = v_season.id
  ) then
    raise exception 'REGISTRATION_HAS_NO_TEAMS';
  end if;

  -- Um ID Cartola já vinculado a outra conta nunca pode ser transferido,
  -- mesmo que o vínculo legado esteja em outra competição.
  if exists (
    select 1
    from public.league_team_seasons ts
    join public.league_cartola_teams ct on ct.id = ts.cartola_team_record_id
    join public.user_teams ut on ut.id_cartola = ct.cartola_team_id
    where ts.manager_season_id = v_season.id
      and ut.user_id <> p_user_id
  ) then
    raise exception 'TEAM_ALREADY_ASSIGNED_TO_ANOTHER_USER';
  end if;

  for v_team in
    select ct.cartola_team_id, ts.team_name_snapshot, ts.serie
    from public.league_team_seasons ts
    join public.league_cartola_teams ct on ct.id = ts.cartola_team_record_id
    where ts.manager_season_id = v_season.id
    order by ts.created_at, ts.id
  loop
    insert into public.user_teams(user_id, id_cartola, team_name, serie, league)
    values (p_user_id, v_team.cartola_team_id, v_team.team_name_snapshot, v_team.serie, 'brasileirao')
    on conflict (user_id, id_cartola, league)
    do update set
      team_name = excluded.team_name,
      serie = excluded.serie;

    v_team_count := v_team_count + 1;
    if v_first_team_name is null then
      v_first_team_name := v_team.team_name_snapshot;
    end if;
  end loop;

  if v_manager.auth_user_id is null then
    update public.league_managers
    set auth_user_id = p_user_id, updated_at = now()
    where id = v_manager.id;
  end if;

  update public.profiles
  set team_name = v_first_team_name,
      cartoleiro_name = v_manager.display_name
  where user_id = p_user_id;

  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;

  update public.league_manager_invites
  set used_at = now(), used_by = p_user_id
  where id = v_invite.id;

  update public.league_manager_seasons
  set status = 'registered'
  where id = v_season.id;

  return jsonb_build_object(
    'success', true,
    'manager_name', v_manager.display_name,
    'season', v_season.season,
    'team_count', v_team_count
  );
end;
$fn$;

revoke all on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_revoke(uuid, uuid) from public, anon, authenticated;
grant execute on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_revoke(uuid, uuid) to service_role;
grant execute on function public.manager_registration_consume_rate_limit(text, text, integer, integer) to service_role;
grant execute on function public.manager_registration_redeem(uuid, text) to service_role;
revoke all on function public.manager_registration_consume_rate_limit(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.manager_registration_redeem(uuid, text) from public, anon, authenticated;

-- Defesa em profundidade: nenhuma leitura/escrita direta pelo navegador.
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;
alter table public.league_manager_rate_limits enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites,
  public.league_manager_rate_limits
from anon, authenticated;

grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites,
  public.league_manager_rate_limits
to service_role;

commit;

-- PENDÊNCIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Revalidar schema, privilégios e RLS no momento da implantação (checagem remota
--    read-only realizada em 10/12/2026; user_teams tem índice único compatível com
--    ON CONFLICT (user_id, id_cartola, league)).
-- 2. updated_at de league_managers é atualizado explicitamente na RPC de resgate;
--    não é necessário criar trigger adicional.
-- 3. A proteção contra titularidade conflitante foi testada no PostgreSQL isolado.
--    A condição de corrida rara com fluxos legados foi aceita como risco residual;
--    não criar trava global nem alterar user_teams para este projeto.
-- 4. A limpeza do rate limit remove registros com updated_at acima de 2 dias;
--    revisar limites operacionais após observar uso real.
-- 5. Testes unitários e de integração cobrem estados e conflitos principais.
-- 6. Teste ponta a ponta com Supabase Auth real continua pendente. Validar em
--    ambiente isolado antes de aplicar em produção.
