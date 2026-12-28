import { buildTestTargets, findExactTeamRecord } from "./diagnostic.ts";

function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: esperado ${String(expected)}, recebido ${String(actual)}`);
  }
}

Deno.test("gera quatro consultas agrupadas pelos três primeiros caracteres", () => {
  const targets = buildTestTargets();
  assertEquals(targets.length, 4, "quantidade de consultas");
  assertEquals(
    targets.find((x) => x.teamName === "SC JACARANDAS" && x.kind === "lineups")?.prefix,
    "0e1",
    "prefixo do SC JACARANDAS",
  );
  assertEquals(
    targets.find((x) => x.teamName === "Kamellouco FC" && x.kind === "round_ranking")?.prefix,
    "4b7",
    "prefixo do Kamellouco FC",
  );
});

Deno.test("seleciona somente o UUID completo, não outro time com o mesmo prefixo", () => {
  const wanted = "0e19b0a1-7f8f-483e-bec8-5dc34ed03408";
  const other = "0e1aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const payload = {
    times: [
      { id: other, nome: "Outro time do mesmo prefixo", pontos: 99 },
      { id: wanted, nome: "SC JACARANDAS", pontos: 12.5 },
    ],
  };
  const match = findExactTeamRecord(payload, wanted);
  assertEquals(match?.record.nome, "SC JACARANDAS", "registro encontrado");
  assertEquals(match?.record.id, wanted, "UUID completo do registro");
});

Deno.test("não aceita correspondência apenas pelo prefixo", () => {
  const wanted = "4b70e4e3-db76-4ebd-8061-c33c00ed541b";
  const payload = { times: [{ id: "4b7ffffffff-ffff-4fff-8fff-ffffffffffff", nome: "Time incorreto" }] };
  assertEquals(findExactTeamRecord(payload, wanted), null, "não deve associar time com UUID diferente");
});

Deno.test("aceita arquivos que usam o UUID completo como chave", () => {
  const wanted = "4b70e4e3-db76-4ebd-8061-c33c00ed541b";
  const match = findExactTeamRecord({ [wanted]: { nome: "Kamellouco FC", pontos: 8 } }, wanted);
  assertEquals(match?.record.nome, "Kamellouco FC", "registro indexado pelo UUID");
});
