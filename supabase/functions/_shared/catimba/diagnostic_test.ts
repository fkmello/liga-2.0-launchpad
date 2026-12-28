import { assertEquals, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildTestTargets, findExactTeamRecord } from "./diagnostic.ts";

Deno.test("gera quatro consultas agrupadas pelos três primeiros caracteres", () => {
  const targets = buildTestTargets();
  assertEquals(targets.length, 4);
  assertEquals(targets.find((x) => x.teamName === "SC JACARANDAS" && x.kind === "lineups")?.prefix, "0e1");
  assertEquals(targets.find((x) => x.teamName === "Kamellouco FC" && x.kind === "round_ranking")?.prefix, "4b7");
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
  assertEquals(match?.record.nome, "SC JACARANDAS");
  assertNotEquals(match?.record.id, other);
});

Deno.test("aceita arquivos que usam o UUID completo como chave", () => {
  const wanted = "4b70e4e3-db76-4ebd-8061-c33c00ed541b";
  const match = findExactTeamRecord({ [wanted]: { nome: "Kamellouco FC", pontos: 8 } }, wanted);
  assertEquals(match?.record.nome, "Kamellouco FC");
});
