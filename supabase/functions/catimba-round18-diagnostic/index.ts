import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CATIMBA_BASE, CATIMBA_TEST, findExactTeamRecord } from "../_shared/catimba/diagnostic.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});

type CacheEntry = { etag: string | null; payload: unknown; fetchedAt: number; missing: boolean };
const cache = new Map<string, CacheEntry>();

async function readResource(url: string, ttl: number) {
  const previous = cache.get(url);
  const now = Date.now();
  if (previous && now - previous.fetchedAt < ttl) {
    return { status: previous.missing ? "not_published" : "cached", httpStatus: previous.missing ? 404 : 200,
      etag: previous.etag, payload: previous.payload };
  }
  const headers = new Headers();
  if (previous?.etag) headers.set("If-None-Match", previous.etag);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (response.status === 304 && previous) {
    previous.fetchedAt = now;
    return { status: "not_modified", httpStatus: 304, etag: previous.etag, payload: previous.payload };
  }
  if (response.status === 404) {
    const entry = { etag: response.headers.get("ETag"), payload: null, fetchedAt: now, missing: true };
    cache.set(url, entry);
    return { status: "not_published", httpStatus: 404, etag: entry.etag, payload: null };
  }
  if (!response.ok) throw new Error("Catimba respondeu HTTP " + response.status + " em " + new URL(url).pathname);
  const payload = await response.json();
  const entry = { etag: response.headers.get("ETag"), payload, fetchedAt: now, missing: false };
  cache.set(url, entry);
  return { status: "fetched", httpStatus: response.status, etag: entry.etag, payload };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Método não permitido." }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = req.headers.get("Authorization");
    if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization?.startsWith("Bearer ")) {
      return json({ error: "Não autorizado." }, 401);
    }
    const token = authorization.slice("Bearer ".length);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Não autorizado." }, 401);
    const { data: role, error: roleError } = await adminClient.from("user_roles").select("user_id")
      .eq("user_id", userData.user.id).eq("role", "admin").maybeSingle();
    if (roleError) throw roleError;
    if (!role) return json({ error: "Acesso restrito ao administrador." }, 403);
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    if (claimsError || claimsData?.claims?.aal !== "aal2") {
      return json({ error: "Autenticação em duas etapas obrigatória.", code: "MFA_REQUIRED" }, 403);
    }

    const championshipId = CATIMBA_TEST.championshipId;
    const round = 18;
    const teamTargets = CATIMBA_TEST.teams.map((team) => {
      const prefix = team.id.slice(0, 3);
      return {
        teamName: team.name, teamId: team.id, prefix,
        url: CATIMBA_BASE + "/escalacoes/" + championshipId + "/rodada-" + round + "/" + prefix + ".json",
      };
    });
    const teamResults = await Promise.all(teamTargets.map(async (target) => {
      const upstream = await readResource(target.url, 5 * 60 * 1000);
      const match = upstream.payload === null ? null : findExactTeamRecord(upstream.payload, target.teamId);
      return {
        kind: "lineup", teamName: target.teamName, teamId: target.teamId, requestedPrefix: target.prefix,
        status: upstream.status, httpStatus: upstream.httpStatus, etagReceived: Boolean(upstream.etag),
        exactIdMatch: Boolean(match), matchPath: match?.path ?? null, record: match?.record ?? null,
      };
    }));
    const leagueId = "f5d91a0f-966e-4bb0-b86c-f992146ced52";
    const sharedTargets = [
      { kind: "live_points", url: CATIMBA_BASE + "/pontos/" + championshipId + ".json", ttl: 30_000 },
      { kind: "round_games", url: CATIMBA_BASE + "/jogos/" + championshipId + "/rodada-" + round + ".json", ttl: 30_000 },
      { kind: "championship_snapshot", url: CATIMBA_BASE + "/retrato/" + championshipId + ".json", ttl: 30_000 },
    ] as const;
    const leagueTargets = [
      { kind: "annual_ranking", url: CATIMBA_BASE + "/ranking/" + championshipId + "/" + leagueId + ".json" },
      { kind: "monthly_ranking", url: CATIMBA_BASE + "/ranking/" + championshipId + "/" + leagueId + "/mes.json" },
      { kind: "turn_ranking", url: CATIMBA_BASE + "/ranking/" + championshipId + "/" + leagueId + "/turno.json" },
    ] as const;
    const sharedResults = await Promise.all(sharedTargets.map(async (target) => {
      const upstream = await readResource(target.url, target.ttl);
      return {
        kind: target.kind, status: upstream.status, httpStatus: upstream.httpStatus,
        etagReceived: Boolean(upstream.etag), data: upstream.payload,
      };
    }));
    const leagueResults = await Promise.all(leagueTargets.map(async (target) => {
      const upstream = await readResource(target.url, 60_000);
      return {
        kind: target.kind, status: upstream.status, httpStatus: upstream.httpStatus,
        etagReceived: Boolean(upstream.etag), data: upstream.payload,
      };
    }));
    return json({
      diagnostic: "catimba_round18_read_only", championshipId, round, leagueId,
      teamResults, sharedResults, leagueResults,
      cachePolicy: { lineups: "5 minutos", livePointsAndGames: "30 segundos", leagueRankings: "60 segundos nesta fase de diagnóstico", conditionalRequests: "If-None-Match/ETag quando disponível" },
      note: "Consulta somente leitura. Prefixos localizam arquivos; o vínculo dos times usa UUID completo. Dados não são gravados na Liga.",
    });
  } catch (error) {
    console.error("catimba-round18-diagnostic:", error);
    return json({ error: error instanceof Error ? error.message : "Falha no diagnóstico." }, 502);
  }
});
