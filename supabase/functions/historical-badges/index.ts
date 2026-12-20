const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type CartolaTeamResponse = {
  time?: {
    nome?: string;
    nome_cartola?: string;
    url_escudo_svg?: string;
    url_escudo_png?: string;
  };
};

type BadgeResult = {
  id: number;
  nome: string | null;
  tecnico: string | null;
  badge_url: string | null;
  error?: string;
};

async function fetchTeamBadge(id: number): Promise<BadgeResult> {
  try {
    const response = await fetch(`https://api.cartola.globo.com/time/id/${id}`, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      return {
        id,
        nome: null,
        tecnico: null,
        badge_url: null,
        error: `Cartola API respondeu HTTP ${response.status}`,
      };
    }

    const data = await response.json() as CartolaTeamResponse;
    const team = data?.time;

    if (!team) {
      return { id, nome: null, tecnico: null, badge_url: null, error: "Equipe não encontrada na resposta da API" };
    }

    return {
      id,
      nome: team.nome ?? null,
      tecnico: team.nome_cartola ?? null,
      badge_url: team.url_escudo_svg || team.url_escudo_png || null,
    };
  } catch (error) {
    return {
      id,
      nome: null,
      tecnico: null,
      badge_url: null,
      error: error instanceof Error ? error.message : "Falha ao consultar Cartola",
    };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Use POST" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const rawIds = body?.ids;

    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 10) {
      return new Response(JSON.stringify({ error: "Envie ids como uma lista com 1 a 10 IDs Cartola" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ids = [...new Set(rawIds.map((value: unknown) => Number(value)))];
    if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      return new Response(JSON.stringify({ error: "Todos os IDs devem ser números inteiros positivos" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Concorrência limitada para concluir cada lote rapidamente sem sobrecarregar a API pública.
    const results: BadgeResult[] = [];
    for (let index = 0; index < ids.length; index += 5) {
      const batch = ids.slice(index, index + 5);
      results.push(...await Promise.all(batch.map((id) => fetchTeamBadge(id))));
    }

    const found = results.filter((item) => item.badge_url).length;
    return new Response(JSON.stringify({
      total: results.length,
      encontrados: found,
      pendentes: results.length - found,
      results,
    }), {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Requisição inválida",
    }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
