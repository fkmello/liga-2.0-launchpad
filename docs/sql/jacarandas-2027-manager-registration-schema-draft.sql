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
