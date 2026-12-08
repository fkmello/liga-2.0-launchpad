import {
  generateManagerInviteCode,
  getManagerInviteStatus,
  hashManagerInviteCode,
  normalizeManagerInviteCode,
  validateManagerRegistrationInput,
} from "./managerRegistration.ts";

Deno.test("gera códigos de 128 bits com 26 caracteres do alfabeto legível", () => {
  const code = generateManagerInviteCode();
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{26}$/.test(code)) {
    throw new Error(`Formato inesperado: ${code}`);
  }
});

Deno.test("normaliza espaços, hífens e caixa do código", () => {
  const normalized = normalizeManagerInviteCode(" abcd-2345 efgh ");
  if (normalized !== "ABCD2345EFGH") {
    throw new Error(`Normalização inesperada: ${normalized}`);
  }
});

Deno.test("calcula SHA-256 correto para um código válido", async () => {
  const knownCode = "AAAAAAAAAAAAAAAAAAAAAAAAAA";
  const hash = await hashManagerInviteCode(knownCode);
  const expected = "06f469c97c14e84c74853bb96aa79305eb4f6635291bf1202c4fdadb82706204";
  if (hash !== expected) {
    throw new Error(`Hash incorreto: esperado ${expected}, recebido ${hash}`);
  }

  const generatedCode = generateManagerInviteCode();
  const generatedHash = await hashManagerInviteCode(generatedCode);
  if (generatedHash.length !== 64 || !/^[a-f0-9]{64}$/.test(generatedHash)) {
    throw new Error("O hash SHA-256 deve conter 64 caracteres hexadecimais.");
  }
});

Deno.test("rejeita código malformado antes de consultar o banco", async () => {
  let rejected = false;
  try {
    await hashManagerInviteCode("CODIGO-INVALIDO");
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Código inválido deveria ser rejeitado.");
});

Deno.test("deriva corretamente os estados do convite", () => {
  const now = new Date("2026-12-08T12:00:00.000Z");
  const base = { expires_at: "2026-12-15T12:00:00.000Z" };

  const cases = [
    [{ ...base }, "awaiting"],
    [{ ...base, expires_at: "2026-12-07T12:00:00.000Z" }, "expired"],
    [{ ...base, superseded_at: "2026-12-08T11:00:00.000Z" }, "superseded"],
    [{ ...base, revoked_at: "2026-12-08T11:00:00.000Z" }, "revoked"],
    [{ ...base, used_at: "2026-12-08T11:00:00.000Z" }, "used"],
  ] as const;

  for (const [invite, expected] of cases) {
    const actual = getManagerInviteStatus(invite, now);
    if (actual !== expected) {
      throw new Error(`Esperado ${expected}, recebido ${actual}`);
    }
  }
});

Deno.test("valida técnico e múltiplas equipes sem impor limite artificial", () => {
  const teams = Array.from({ length: 12 }, (_, index) => ({
    team_name: `Equipe ${index + 1}`,
    cartola_team_id: String(1000 + index),
    serie: (["A", "B", "C"] as const)[index % 3],
  } satisfies { team_name: string; cartola_team_id: string; serie: "A" | "B" | "C" }));

  const result = validateManagerRegistrationInput({
    display_name: "  Técnico de Teste  ",
    season: 2027,
    teams,
  });

  if (result.display_name !== "Técnico de Teste" || result.teams.length !== 12) {
    throw new Error("O cadastro deve normalizar o nome e aceitar todas as equipes.");
  }
});

Deno.test("rejeita IDs Cartola duplicados no mesmo cadastro", () => {
  let rejected = false;
  try {
    validateManagerRegistrationInput({
      display_name: "Técnico",
      season: 2027,
      teams: [
        { team_name: "Equipe A", cartola_team_id: "123", serie: "A" },
        { team_name: "Equipe B", cartola_team_id: "123", serie: "B" },
      ],
    });
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("IDs Cartola duplicados deveriam ser rejeitados.");
});

Deno.test("rejeita cadastro sem equipe e temporada inválida", () => {
  const invalidInputs: Array<{
    display_name: string;
    season: number;
    teams: Array<{ team_name: string; cartola_team_id: string; serie: "A" | "B" | "C" }>;
  }> = [
    { display_name: "Técnico", season: 2027, teams: [] },
    {
      display_name: "Técnico",
      season: 2017,
      teams: [{ team_name: "Equipe", cartola_team_id: "123", serie: "A" }],
    },
  ];

  for (const input of invalidInputs) {
    let rejected = false;
    try {
      validateManagerRegistrationInput(input);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error("Entrada inválida deveria ser rejeitada.");
  }
});

Deno.test("rejeita série fora de A, B ou C", () => {
  let rejected = false;
  try {
    validateManagerRegistrationInput({
      display_name: "Técnico",
      season: 2027,
      teams: [{ team_name: "Equipe", cartola_team_id: "123", serie: "L" as unknown as "A" }],
    });
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Série inválida deveria ser rejeitada.");
});
