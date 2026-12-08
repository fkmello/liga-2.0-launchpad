-- RASCUNHO DE MODELAGEM — NÃO EXECUTAR
-- Este arquivo é material de revisão, NÃO é uma migration Supabase.
-- Não possui timestamp gerado pelo Supabase CLI e não deve ser movido para
-- supabase/migrations nem aplicado em produção sem revisão e validação.
--
-- Escopo: identidade permanente de técnicos, equipes Cartola, snapshots
-- por temporada e histórico de convites da Liga Jacarandás.
-- Não altera invite_codes, redeem_invite_code, user_teams, profiles ou Auth.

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

-- No máximo um convite não substituído e não revogado por inscrição.
-- O índice também mantém convites utilizados bloqueando nova emissão para a
-- mesma inscrição. A renovação só pode ocorrer após expiração ou revogação;
-- nunca depois do resgate. A operação deve marcar o anterior como substituído
-- antes de inserir o novo, dentro da mesma transação.
create unique index league_manager_invites_one_current_per_season
  on public.league_manager_invites (manager_season_id)
  where superseded_at is null
    and revoked_at is null;

create index league_manager_seasons_season_idx
  on public.league_manager_seasons (season);

create index league_team_seasons_manager_season_idx
  on public.league_team_seasons (manager_season_id);

create index league_manager_invites_expiry_idx
  on public.league_manager_invites (expires_at)
  where superseded_at is null and revoked_at is null and used_at is null;


-- Operações administrativas transacionais. São rascunhos de RPCs e dependem
-- da criação das tabelas acima; a Edge Function valida o administrador e
-- chama estas funções usando service_role. O ID do administrador é conferido
-- novamente aqui para defesa em profundidade.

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
     or jsonb_typeof(p_teams) <> 'array'
     or jsonb_array_length(p_teams) = 0
     or length(p_code_hash) <> 64 or p_code_hash !~ '^[a-f0-9]+
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.

     or p_expires_at <= now() then
    raise exception 'INVALID_REGISTRATION_INPUT';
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
          or x.serie not in ('A', 'B', 'C')
     ) then
    raise exception 'INVALID_TEAM_DATA';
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
    returning id into v_invite_id;

    insert into public.league_team_seasons(
      manager_season_id, manager_id, cartola_team_record_id,
      team_name_snapshot, serie
    )
    values (
      v_season_id, v_manager_id, v_invite_id,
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

  if p_code_hash !~ '^[a-f0-9]{64}
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.
 or p_expires_at <= now() then
    raise exception 'INVALID_INVITE_INPUT';
  end if;

  select status into v_status
  from public.league_manager_seasons
  where id = p_manager_season_id
  for update;

  if not found then raise exception 'MANAGER_SEASON_NOT_FOUND'; end if;
  if v_status = 'registered' then raise exception 'REGISTRATION_ALREADY_USED'; end if;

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

revoke all on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_revoke(uuid, uuid) from public, anon, authenticated;
grant execute on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_revoke(uuid, uuid) to service_role;

-- Defesa em profundidade: nenhuma leitura/escrita direta pelo navegador.
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.

alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.

     or p_expires_at <= now() then
    raise exception 'INVALID_REGISTRATION_INPUT';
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
          or x.serie not in ('A', 'B', 'C')
     ) then
    raise exception 'INVALID_TEAM_DATA';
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
    returning id into v_invite_id;

    insert into public.league_team_seasons(
      manager_season_id, manager_id, cartola_team_record_id,
      team_name_snapshot, serie
    )
    values (
      v_season_id, v_manager_id, v_invite_id,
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

  if length(p_code_hash) <> 64 or p_code_hash !~ '^[a-f0-9]+
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.
 or p_expires_at <= now() then
    raise exception 'INVALID_INVITE_INPUT';
  end if;

  select status into v_status
  from public.league_manager_seasons
  where id = p_manager_season_id
  for update;

  if not found then raise exception 'MANAGER_SEASON_NOT_FOUND'; end if;
  if v_status = 'registered' then raise exception 'REGISTRATION_ALREADY_USED'; end if;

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

revoke all on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_revoke(uuid, uuid) from public, anon, authenticated;
grant execute on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_revoke(uuid, uuid) to service_role;

-- Defesa em profundidade: nenhuma leitura/escrita direta pelo navegador.
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.

alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.
 or p_expires_at <= now() then
    raise exception 'INVALID_INVITE_INPUT';
  end if;

  select status into v_status
  from public.league_manager_seasons
  where id = p_manager_season_id
  for update;

  if not found then raise exception 'MANAGER_SEASON_NOT_FOUND'; end if;
  if v_status = 'registered' then raise exception 'REGISTRATION_ALREADY_USED'; end if;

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

revoke all on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.manager_registration_admin_revoke(uuid, uuid) from public, anon, authenticated;
grant execute on function public.manager_registration_admin_create(uuid, text, integer, uuid, jsonb, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_renew(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.manager_registration_admin_revoke(uuid, uuid) to service_role;

-- Defesa em profundidade: nenhuma leitura/escrita direta pelo navegador.
alter table public.league_managers enable row level security;
alter table public.league_cartola_teams enable row level security;
alter table public.league_manager_seasons enable row level security;
alter table public.league_team_seasons enable row level security;
alter table public.league_manager_invites enable row level security;

revoke all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
from anon, authenticated;

-- Acesso privilegiado somente no servidor (Edge Functions com service role).
grant all on table
  public.league_managers,
  public.league_cartola_teams,
  public.league_manager_seasons,
  public.league_team_seasons,
  public.league_manager_invites
to service_role;

commit;

-- PENDÊNCIAS OBRIGATÓRIAS ANTES DE CONVERTER EM MIGRATION:
-- 1. Confirmar privilégios/default privileges reais do projeto e Data API.
-- 2. Definir trigger updated_at para league_managers (ou atualizar explicitamente).
-- 3. Definir RPC transacional para criar cadastro + equipes + convite.
-- 4. Definir RPC transacional para renovar convite e resgatar todas as equipes.
-- 5. Definir rate limit distribuído para validação/resgate de códigos.
-- 6. Validar a semântica de status e exclusão/revogação com casos de concorrência.
-- 7. Revisar índices, grants e RLS contra o schema remoto atual.
