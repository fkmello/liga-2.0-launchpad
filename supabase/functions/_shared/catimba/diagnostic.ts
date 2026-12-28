export const CATIMBA_BASE = "https://dados.catimba.com.br";

export const CATIMBA_TEST = {
  championshipId: "dbfb7e9187fed330c0c640f3c689ac8c01233bab",
  round: 17,
  teams: [
    {
      name: "SC JACARANDAS",
      id: "0e19b0a1-7f8f-483e-bec8-5dc34ed03408",
    },
    {
      name: "Kamellouco FC",
      id: "4b70e4e3-db76-4ebd-8061-c33c00ed541b",
    },
  ],
} as const;

export type TeamMatch = {
  name: string;
  id: string;
  prefix: string;
  found: boolean;
  path: string | null;
  record: Record<string, unknown> | null;
};

const TEAM_ID_KEYS = new Set([
  "id",
  "timeid",
  "time_id",
  "idtime",
  "timeuuid",
  "time_uuid",
  "uuid",
]);

/**
 * Procura o UUID completo dentro de um arquivo agrupado por prefixo.
 * O prefixo localiza o arquivo; somente a igualdade integral do UUID
 * autoriza associar o registro ao time.
 */
export function findExactTeamRecord(
  payload: unknown,
  teamId: string,
): { path: string; record: Record<string, unknown> } | null {
  const visited = new Set<object>();

  function visit(value: unknown, path: string): { path: string; record: Record<string, unknown> } | null {
    if (!value || typeof value !== "object") return null;
    if (visited.has(value as object)) return null;
    visited.add(value as object);

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const match = visit(value[i], `${path}[${i}]`);
        if (match) return match;
      }
      return null;
    }

    const record = value as Record<string, unknown>;
    for (const [key, nested] of Object.entries(record)) {
      if (TEAM_ID_KEYS.has(key.toLowerCase()) && String(nested) === teamId) {
        return { path, record };
      }
    }

    // Alguns arquivos podem agrupar os registros usando o UUID como chave.
    if (Object.prototype.hasOwnProperty.call(record, teamId)) {
      const nested = record[teamId];
      if (nested && typeof nested === "object" && !Array.isArray(nested)) {
        return { path: path ? `${path}.${teamId}` : teamId, record: nested as Record<string, unknown> };
      }
    }

    for (const [key, nested] of Object.entries(record)) {
      const match = visit(nested, path ? `${path}.${key}` : key);
      if (match) return match;
    }
    return null;
  }

  return visit(payload, "$");
}

export function buildTestTargets() {
  const targets: Array<{
    kind: "lineups" | "round_ranking";
    teamName: string;
    teamId: string;
    prefix: string;
    url: string;
    minIntervalMs: number;
  }> = [];

  for (const team of CATIMBA_TEST.teams) {
    const prefix = team.id.slice(0, 3);
    targets.push({
      kind: "lineups",
      teamName: team.name,
      teamId: team.id,
      prefix,
      url: `${CATIMBA_BASE}/escalacoes/${CATIMBA_TEST.championshipId}/rodada-${CATIMBA_TEST.round}/${prefix}.json`,
      minIntervalMs: 5 * 60 * 1000,
    });
    targets.push({
      kind: "round_ranking",
      teamName: team.name,
      teamId: team.id,
      prefix,
      url: `${CATIMBA_BASE}/ranking/${CATIMBA_TEST.championshipId}/rodada-${CATIMBA_TEST.round}/times/${prefix}.json`,
      minIntervalMs: 24 * 60 * 60 * 1000,
    });
  }
  return targets;
}
