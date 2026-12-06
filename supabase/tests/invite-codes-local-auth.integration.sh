#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d)"
EDGE_PID=""
cleanup() {
  if [[ -n "$EDGE_PID" ]]; then
    kill "$EDGE_PID" >/dev/null 2>&1 || true
    wait "$EDGE_PID" 2>/dev/null || true
  fi
  if [[ -d "$TMP/supabase" ]]; then
    (cd "$TMP" && supabase stop --no-backup >/dev/null 2>&1) || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

mkdir -p "$TMP/supabase/migrations" "$TMP/supabase/functions"
cp -R "$ROOT/supabase/functions/invite-codes" "$TMP/supabase/functions/"

cat > "$TMP/supabase/config.toml" <<'TOML'
project_id = "invite-auth-isolated"

[api]
enabled = true
port = 54321
schemas = ["public", "graphql_public"]
extra_search_path = ["public", "extensions"]
max_rows = 1000

[db]
port = 54322
major_version = 15

[studio]
enabled = false

[auth]
enabled = true
site_url = "http://127.0.0.1:3000"
additional_redirect_urls = ["http://127.0.0.1:3000"]
jwt_expiry = 3600

[auth.email]
enabled = true
double_confirm_changes = false
enable_confirmations = false
secure_password_change = false
TOML

cat > "$TMP/supabase/migrations/20261206000100_invite_auth_test.sql" <<'SQL'
create table public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  team_data jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz
);

create table public.user_teams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  id_cartola text not null,
  team_name text not null,
  serie text not null,
  league text not null
);

create table public.profiles (
  user_id uuid primary key,
  team_name text,
  cartoleiro_name text
);

alter table public.invite_codes enable row level security;
alter table public.user_teams enable row level security;
alter table public.profiles enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.invite_codes to service_role;
grant select, insert, update, delete on public.user_teams to service_role;
grant select, insert, update, delete on public.profiles to service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create or replace function public.redeem_invite_code(p_code text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invite public.invite_codes%rowtype;
  v_team_data jsonb;
  v_team jsonb;
  v_first_team_name text;
  v_league text;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'INVITE_USER_ID_MISMATCH' using errcode = '42501';
  end if;

  if exists (select 1 from public.user_teams where user_id = auth.uid()) then
    raise exception 'USER_ALREADY_HAS_TEAMS';
  end if;

  select * into v_invite
  from public.invite_codes
  where code = upper(p_code)
  for update;

  if not found then raise exception 'CODE_NOT_FOUND'; end if;
  if v_invite.used_at is not null then raise exception 'CODE_ALREADY_USED'; end if;
  if v_invite.expires_at < now() then raise exception 'CODE_EXPIRED'; end if;

  update public.invite_codes
  set used_by = auth.uid(), used_at = now()
  where id = v_invite.id;

  v_team_data := v_invite.team_data;
  v_first_team_name := null;

  for v_team in select * from jsonb_array_elements(v_team_data)
  loop
    v_league := case upper(coalesce(v_team->>'serie',''))
      when 'W' then 'copa_mundo'
      when 'L' then 'campeoes'
      else 'brasileirao'
    end;

    insert into public.user_teams(user_id,id_cartola,team_name,serie,league)
    values(auth.uid(),v_team->>'id_cartola',v_team->>'team_name',v_team->>'serie',v_league);

    if v_first_team_name is null then v_first_team_name := v_team->>'team_name'; end if;
  end loop;

  update public.profiles
  set team_name=v_first_team_name, cartoleiro_name=v_first_team_name
  where user_id=auth.uid();

  return jsonb_build_object('success',true,'teams',v_team_data);
end;
$function$;

revoke all on function public.redeem_invite_code(text,uuid) from public, anon, service_role;
grant execute on function public.redeem_invite_code(text,uuid) to authenticated;
SQL

cd "$TMP"
supabase start

# Read the local API URL and keys emitted by the CLI. This is a throwaway
# local stack; no production URL, key, or project reference is used.
supabase status --output-format json > "$TMP/status.json"
API_URL="$(jq -r '.env.API_URL // .API_URL // empty' "$TMP/status.json")"
ANON_KEY="$(jq -r '.env.ANON_KEY // .ANON_KEY // empty' "$TMP/status.json")"
SERVICE_ROLE_KEY="$(jq -r '.env.SERVICE_ROLE_KEY // .SERVICE_ROLE_KEY // empty' "$TMP/status.json")"
DB_URL="$(jq -r '.env.DB_URL // .DB_URL // empty' "$TMP/status.json")"
: "${API_URL:?Supabase CLI did not return API_URL}"
: "${ANON_KEY:?Supabase CLI did not return ANON_KEY}"
: "${SERVICE_ROLE_KEY:?Supabase CLI did not return SERVICE_ROLE_KEY}"
: "${DB_URL:?Supabase CLI did not return DB_URL}"

create_user() {
  local email="$1"
  local password="$2"
  curl --fail --silent --show-error \
    -X POST "$API_URL/auth/v1/signup" \
    -H "apikey: $ANON_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$password\"}"
}

USER_A="$(create_user "invite-a@example.test" "Local-Test-Password-123!")"
USER_B="$(create_user "invite-b@example.test" "Local-Test-Password-123!")"
TOKEN_A="$(jq -r '.access_token' <<<"$USER_A")"
TOKEN_B="$(jq -r '.access_token' <<<"$USER_B")"
ID_A="$(jq -r '.user.id' <<<"$USER_A")"
ID_B="$(jq -r '.user.id' <<<"$USER_B")"
if [[ -z "$TOKEN_A" || "$TOKEN_A" == "null" || -z "$TOKEN_B" || "$TOKEN_B" == "null" ]]; then
  echo "Local Auth did not issue access tokens" >&2
  exit 1
fi

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
insert into public.invite_codes(code,team_data,expires_at)
values ('REALJWT01','[{"id_cartola":"101","team_name":"Equipe JWT A","serie":"A"}]'::jsonb,now()+interval '1 day');
SQL

# Start the real Edge Function runtime against the isolated Auth and Postgres.
cat > "$TMP/.env.edge" <<ENV
SUPABASE_URL=$API_URL
SUPABASE_ANON_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
ENV
supabase functions serve --no-verify-jwt invite-codes --env-file "$TMP/.env.edge" > "$TMP/edge-function.log" 2>&1 &
EDGE_PID=$!
EDGE_READY=false
for attempt in $(seq 1 60); do
  EDGE_STATUS="$(curl --silent --max-time 5 --output /dev/null --write-out '%{http_code}' \
    -H "apikey: $ANON_KEY" \
    "http://127.0.0.1:54321/functions/v1/invite-codes?action=unknown" || true)"
  # The handler deliberately returns HTTP 500 for an unknown action. A 502
  # means the gateway still cannot reach the local Edge Runtime.
  if [[ "$EDGE_STATUS" == "500" ]]; then
    EDGE_READY=true
    break
  fi
  sleep 1
done
if [[ "$EDGE_READY" != "true" ]]; then
  echo "Local Edge Function did not become ready (last HTTP status: ${EDGE_STATUS:-none})" >&2
  cat "$TMP/edge-function.log" >&2
  exit 1
fi

# First, use user A's real Auth-issued JWT to attempt direct cross-user RPC.
# PostgREST must derive auth.uid() from JWT A and reject target UUID B.
CROSS_STATUS="$(curl --silent --output "$TMP/cross.json" --write-out '%{http_code}' \
  -X POST "$API_URL/rest/v1/rpc/redeem_invite_code" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN_A" \
  -H "Content-Type: application/json" \
  -d "{\"p_code\":\"REALJWT01\",\"p_user_id\":\"$ID_B\"}")"
if [[ "$CROSS_STATUS" != "403" ]] || ! grep -q "INVITE_USER_ID_MISMATCH" "$TMP/cross.json"; then
  echo "Cross-user RPC was not rejected as expected (HTTP $CROSS_STATUS)" >&2
  cat "$TMP/cross.json" >&2
  exit 1
fi

# The rejected attempt must not consume the code. The same user now redeems
# through the Edge Function, which validates the JWT and forwards it to RPC.
REDEEM_STATUS="$(curl --silent --output "$TMP/redeem.json" --write-out '%{http_code}' \
  -X POST "http://127.0.0.1:54321/functions/v1/invite-codes?action=redeem" \
  -H "apikey: $ANON_KEY" -H "Authorization: Bearer $TOKEN_A" \
  -H "Content-Type: application/json" \
  -d '{"code":"REALJWT01"}')"
if [[ "$REDEEM_STATUS" != "200" ]] || ! grep -q '"success":true' "$TMP/redeem.json"; then
  echo "Legitimate Edge Function redemption failed (HTTP $REDEEM_STATUS)" >&2
  cat "$TMP/redeem.json" >&2
  cat "$TMP/edge-function.log" >&2
  exit 1
fi

# Verify the invite was consumed by A and not B, and that exactly one team
# was linked to A.
RESULT="$(psql "$DB_URL" -At -v ON_ERROR_STOP=1 -c "select (used_by='$ID_A'::uuid)::text || '|' || (select count(*) from public.user_teams where user_id='$ID_A'::uuid)::text || '|' || (select count(*) from public.user_teams where user_id='$ID_B'::uuid)::text from public.invite_codes where code='REALJWT01';")"
if [[ "$RESULT" != "true|1|0" ]]; then
  echo "Unexpected persisted state after JWT redemption: $RESULT" >&2
  exit 1
fi

echo "Local Supabase Auth + Edge Function + JWT-bound RPC integration: PASS"
