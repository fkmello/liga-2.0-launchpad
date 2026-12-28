import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  buildTestTargets,
  findExactTeamRecord,
} from "../_shared/catimba/diagnostic.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// Cache apenas local ao processo: suficiente para evitar repetição imediata
// durante o diagnóstico. A integração definitiva precisará de cache compartilhado
// e persistente, pois instâncias Edge podem ser reiniciadas ou multiplicadas.
const resourceCache = new Map<string, {
  etag: string | null;
  payload: unknown;
  fetchedAt: number;
  status: "fetched" | "not_published";
}>();

async function readCatimbaResource(target: ReturnType<typeof buildTestTargets>[number]) {
  const cached = resourceCache.get(target.url);
  const now = Date.now();

  if (cached && now - cached.fetchedAt < target.minIntervalMs) {
    return {
      status: cached.status === "not_published" ? "not_published" as const : "cached" as const,
      httpStatus: cached.status === "not_published" ? 404 : 200,
      etag: cached.etag,
      payload: cached.payload,
    };
  }

  const headers = new Headers();
  if (cached?.etag) headers.set("If-None-Match", cached.etag);

  const response = await fetch(target.url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(15000),
  });

  if (response.status === 304 && cached) {
    cached.fetchedAt = now;
    return cached.status === "not_published"
      ? { status: "not_published" as const, httpStatus: 404, etag: cached.etag, payload: null }
      : { status: "not_modified" as const, httpStatus: 304, etag: cached.etag, payload: cached.payload };
  }

  if (response.status === 404) {
    const etag = response.headers.get("ETag");
    resourceCache.set(target.url, { etag, payload: null, fetchedAt: now, status: "not_published" });
    return { status: "not_published" as const, httpStatus: 404, etag, payload: null };
  }

  if (!response.ok) {
    throw new Error(`Catimba respondeu HTTP ${response.status} para ${target.kind} (${target.prefix}).`);
  }

  const payload = await response.json();
  const etag = response.headers.get("ETag");
  resourceCache.set(target.url, { etag, payload, fetchedAt: now, status: "fetched" });
  return { status: "fetched" as const, httpStatus: response.status, etag, payload };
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
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Não autorizado." }, 401);

    const { data: role, error: roleError } = await adminClient
      .from("user_roles")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError) throw roleError;
    if (!role) return json({ error: "Acesso restrito ao administrador." }, 403);

    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    if (claimsError || claimsData?.claims?.aal !== "aal2") {
      return json({ error: "Autenticação em duas etapas obrigatória.", code: "MFA_REQUIRED" }, 403);
    }

    const targets = buildTestTargets();
    const results = await Promise.all(targets.map(async (target) => {
      const upstream = await readCatimbaResource(target);
      const match = upstream.payload === null
        ? null
        : findExactTeamRecord(upstream.payload, target.teamId);

      return {
        kind: target.kind,
        teamName: target.teamName,
        teamId: target.teamId,
        requestedPrefix: target.prefix,
        status: upstream.status,
        httpStatus: upstream.httpStatus,
        etagReceived: Boolean(upstream.etag),
        exactIdMatch: Boolean(match),
        matchPath: match?.path ?? null,
        record: match?.record ?? null,
      };
    }));

    return json({
      diagnostic: "catimba_read_only",
      championshipId: "dbfb7e9187fed330c0c640f3c689ac8c01233bab",
      round: 17,
      requests: results.length,
      results,
      note: "Prefixo usado somente para localizar o arquivo; o vínculo depende da correspondência exata do UUID completo.",
    });
  } catch (error) {
    console.error("catimba-diagnostic:", error);
    return json({ error: error instanceof Error ? error.message : "Falha no diagnóstico." }, 502);
  }
});
