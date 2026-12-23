import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  generateManagerInviteCode,
  getManagerInviteStatus,
  hashManagerInviteCode,
  validateManagerRegistrationInput,
} from "../_shared/managerRegistration.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Erro inesperado.";

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

async function consumeRateLimit(
  admin: any,
  keyHash: string,
  action: "validate" | "redeem",
  limit: number,
): Promise<boolean> {
  const { data, error } = await admin.rpc("manager_registration_consume_rate_limit", {
    p_key_hash: keyHash,
    p_action: action,
    p_limit: limit,
    p_window_seconds: 60,
  });
  if (error) throw error;
  return data === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Configuração do servidor incompleta.");
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const url = new URL(req.url);
    const action = url.searchParams.get("action");

    // A validação do código é pública, mas limitada por HMAC do IP de origem.
    // O IP bruto nunca é persistido no banco.
    if (req.method === "POST" && action === "validate") {
      const forwardedIp = req.headers.get("cf-connecting-ip")
        || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        || "unavailable";
      const ipKey = await hmacHex(serviceRoleKey, "validate:" + forwardedIp);
      if (!await consumeRateLimit(admin, ipKey, "validate", 20)) {
        return json({ valid: false, error: "Muitas tentativas. Aguarde um minuto." }, 429);
      }

      const body = await req.json();
      let codeHash: string;
      try {
        codeHash = await hashManagerInviteCode(String(body.code || ""));
      } catch {
        return json({ valid: false });
      }

      const { data: invite, error: inviteError } = await admin
        .from("league_manager_invites")
        .select("id, manager_season_id, expires_at, superseded_at, revoked_at, used_at")
        .eq("code_hash", codeHash)
        .maybeSingle();
      if (inviteError) throw inviteError;
      if (!invite || getManagerInviteStatus(invite as { expires_at: string; superseded_at?: string | null; revoked_at?: string | null; used_at?: string | null }) !== "awaiting") {
        return json({ valid: false });
      }

      const { data: season, error: seasonError } = await admin
        .from("league_manager_seasons")
        .select("status")
        .eq("id", invite.manager_season_id)
        .maybeSingle();
      if (seasonError) throw seasonError;
      return json({ valid: season?.status === "pending" });
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return json({ error: "Não autorizado." }, 401);
    const token = authorization.slice("Bearer ".length);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Não autorizado." }, 401);
    const callerId = userData.user.id;

    // O resgate é permitido a qualquer usuário autenticado; não exige papel admin.
    if (req.method === "POST" && action === "redeem") {
      const forwardedIp = req.headers.get("cf-connecting-ip")
        || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        || "unavailable";
      const [ipKey, userKey] = await Promise.all([
        hmacHex(serviceRoleKey, "redeem-ip:" + forwardedIp),
        hmacHex(serviceRoleKey, "redeem-user:" + callerId),
      ]);
      const [ipAllowed, userAllowed] = await Promise.all([
        consumeRateLimit(admin, ipKey, "redeem", 10),
        consumeRateLimit(admin, userKey, "redeem", 10),
      ]);
      if (!ipAllowed || !userAllowed) {
        return json({ error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429);
      }

      const body = await req.json();
      let codeHash: string;
      try {
        codeHash = await hashManagerInviteCode(String(body.code || ""));
      } catch {
        return json({ error: "Código inválido ou expirado." }, 400);
      }
      const { data, error } = await admin.rpc("manager_registration_redeem", {
        p_user_id: callerId,
        p_code_hash: codeHash,
      });
      if (error) {
        const message = error.message || "";
        if (message.includes("INVITE_ACCOUNT_MISMATCH")) {
          return json({ error: "Este convite está vinculado a outra conta. Entre com a conta correta." }, 403);
        }
        if (message.includes("TEAM_ALREADY_ASSIGNED_TO_ANOTHER_USER")) {
          return json({ error: "Uma das equipes já está vinculada a outra conta. Procure o administrador." }, 409);
        }
        if (message.includes("AUTH_USER_ALREADY_LINKED")) {
          return json({ error: "Esta conta já está vinculada a outro técnico." }, 409);
        }
        if (message.includes("PROFILE_NOT_FOUND")) {
          return json({ error: "Não encontramos seu perfil. Saia e entre novamente." }, 409);
        }
        return json({ error: "Código inválido, expirado, revogado ou já utilizado." }, 400);
      }
      return json(data);
    }

    // Todas as ações restantes são administrativas.
    const { data: adminRole, error: roleError } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("user_id", callerId)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError) throw roleError;
    if (!adminRole) return json({ error: "Acesso negado." }, 403);

    // getClaims validates the JWT signature and exposes its AAL claim.
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    if (claimsError || claimsData?.claims?.aal !== "aal2") {
      return json({ error: "Autenticação em duas etapas obrigatória.", code: "MFA_REQUIRED" }, 403);
    }

    if (req.method === "GET" && action === "accounts") {
      const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
      const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || "50")));
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) throw error;

      const ids = data.users.map((user) => user.id);
      const [{ data: profiles, error: profilesError }, { data: linked, error: linkedError }] =
        await Promise.all([
          ids.length
            ? admin.from("profiles").select("user_id, cartoleiro_name, team_name, deleted_at").in("user_id", ids)
            : Promise.resolve({ data: [], error: null }),
          admin.from("league_managers").select("auth_user_id").not("auth_user_id", "is", null),
        ]);
      if (profilesError) throw profilesError;
      if (linkedError) throw linkedError;

      const linkedIds = new Set((linked || []).map((row) => row.auth_user_id));
      const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
      const accounts = data.users
        .filter((user) => !linkedIds.has(user.id) && !profileById.get(user.id)?.deleted_at)
        .map((user) => {
          const profile = profileById.get(user.id);
          return {
            user_id: user.id,
            email: user.email || "",
            cartoleiro_name: profile?.cartoleiro_name || "",
            team_name: profile?.team_name || "",
          };
        });

      return json({ accounts, page, per_page: perPage, has_more: data.users.length === perPage });
    }

    if (req.method === "GET" && action === "list") {
      const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
      const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("per_page") || "50")));
      const from = (page - 1) * perPage;
      const to = from + perPage - 1;
      const { data: managers, error: managersError, count } = await admin
        .from("league_managers")
        .select("id, display_name, auth_user_id, created_at, updated_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);
      if (managersError) throw managersError;
      const managerIds = (managers || []).map((manager) => manager.id);
      if (!managerIds.length) return json({ managers: [], page, per_page: perPage, total: count || 0 });

      const { data: seasons, error: seasonsError } = await admin
        .from("league_manager_seasons")
        .select("id, manager_id, season, status, created_at")
        .in("manager_id", managerIds)
        .order("season", { ascending: false });
      if (seasonsError) throw seasonsError;
      const seasonIds = (seasons || []).map((season) => season.id);

      let teams: Array<Record<string, any>> = [];
      let invites: Array<Record<string, any>> = [];
      if (seasonIds.length) {
        const teamsResult = await admin.from("league_team_seasons")
          .select("id, manager_season_id, cartola_team_record_id, team_name_snapshot, serie")
          .in("manager_season_id", seasonIds);
        if (teamsResult.error) throw teamsResult.error;
        teams = teamsResult.data || [];

        const invitesResult = await admin.from("league_manager_invites")
          .select("id, manager_season_id, expires_at, created_at, superseded_at, revoked_at, used_at, used_by")
          .in("manager_season_id", seasonIds)
          .order("created_at", { ascending: false });
        if (invitesResult.error) throw invitesResult.error;
        invites = invitesResult.data || [];
      }

      const teamRecordIds = teams.map((team) => team.cartola_team_record_id);
      let cartolaTeams: Array<{ id: string; cartola_team_id: string }> = [];
      if (teamRecordIds.length) {
        const cartolaResult = await admin.from("league_cartola_teams")
          .select("id, cartola_team_id")
          .in("id", teamRecordIds);
        if (cartolaResult.error) throw cartolaResult.error;
        cartolaTeams = cartolaResult.data || [];
      }
      const cartolaIdByRecordId = new Map(cartolaTeams.map((team) => [team.id, team.cartola_team_id]));
      const teamsBySeason = new Map<string, Array<Record<string, unknown>>>();
      for (const team of teams) {
        const list = teamsBySeason.get(team.manager_season_id) || [];
        list.push({ ...team, cartola_team_id: cartolaIdByRecordId.get(team.cartola_team_record_id) || null });
        teamsBySeason.set(team.manager_season_id, list);
      }
      const invitesBySeason = new Map<string, Array<Record<string, unknown>>>();
      for (const invite of invites) {
        const list = invitesBySeason.get(invite.manager_season_id) || [];
        list.push({ ...invite, status: getManagerInviteStatus(invite as { expires_at: string; superseded_at?: string | null; revoked_at?: string | null; used_at?: string | null }) });
        invitesBySeason.set(invite.manager_season_id, list);
      }

      return json({
        managers: (managers || []).map((manager) => ({
          ...manager,
          seasons: (seasons || [])
            .filter((season) => season.manager_id === manager.id)
            .map((season) => ({
              ...season,
              teams: teamsBySeason.get(season.id) || [],
              invites: invitesBySeason.get(season.id) || [],
            })),
        })),
        page,
        per_page: perPage,
        total: count || 0,
      });
    }

    if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
    const body = await req.json();

    if (action === "create") {
      const input = validateManagerRegistrationInput({
        display_name: body.display_name,
        season: Number(body.season || 2027),
        auth_user_id: body.auth_user_id || null,
        teams: body.teams,
      });
      const code = generateManagerInviteCode();
      const codeHash = await hashManagerInviteCode(code);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await admin.rpc("manager_registration_admin_create", {
        p_admin_user_id: callerId,
        p_display_name: input.display_name,
        p_season: input.season,
        p_auth_user_id: input.auth_user_id,
        p_teams: input.teams,
        p_code_hash: codeHash,
        p_expires_at: expiresAt,
      });
      if (error) throw error;
      return json({ ...data, code, expires_at: expiresAt });
    }

    if (action === "renew") {
      const managerSeasonId = String(body.manager_season_id || "");
      if (!managerSeasonId) return json({ error: "Informe a inscrição do técnico." }, 400);
      const code = generateManagerInviteCode();
      const codeHash = await hashManagerInviteCode(code);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await admin.rpc("manager_registration_admin_renew", {
        p_admin_user_id: callerId,
        p_manager_season_id: managerSeasonId,
        p_code_hash: codeHash,
        p_expires_at: expiresAt,
      });
      if (error) throw error;
      return json({ ...data, code, expires_at: expiresAt });
    }

    if (action === "revoke") {
      const inviteId = String(body.invite_id || "");
      if (!inviteId) return json({ error: "Informe o convite." }, 400);
      const { error } = await admin.rpc("manager_registration_admin_revoke", {
        p_admin_user_id: callerId,
        p_invite_id: inviteId,
      });
      if (error) throw error;
      return json({ success: true });
    }

    return json({ error: "Ação inválida." }, 400);
  } catch (error) {
    console.error("manager-registration error:", error);
    return json({ error: errorMessage(error) }, 400);
  }
});
