# Auditoria de reconciliação das migrations Supabase

**Data da inspeção:** 2026-12-06  
**Projeto:** `qibuwyrzeqazafknkiqm`  
**Repositório:** `fkmello/liga-2.0-launchpad`  
**Branch de trabalho:** `feature/historical-league-records`  
**PR relacionada:** [#46](https://github.com/fkmello/liga-2.0-launchpad/pull/46)

## Objetivo e limites

Documentar a divergência entre os arquivos SQL versionados em `supabase/migrations` e o ledger remoto, antes de promover a fundação do histórico de competições 2018–2025.

Esta inspeção foi somente de leitura. Nenhuma migration foi executada, reparada ou marcada como aplicada; nenhum dado ou objeto foi alterado no Supabase de produção. Não executar `supabase db push` até concluir a reconciliação individual.

A existência atual de um objeto ou valor é evidência de estado, mas **não prova por si só qual migration o criou, quando foi executada ou se o efeito veio de uma alteração posterior**. As classificações abaixo são orientações para investigação, não autorização para registrar migrations como aplicadas.

## Resumo do ledger

- Arquivos SQL em `main/supabase/migrations`: **40**.
- Registros no ledger remoto: **8**.
- Correspondência exata de versão e nome: **4**.
- Mesmo nome com timestamp/versão diferente: **4**.
- Arquivos sem correspondência por versão ou nome: **32**.

### Correspondências exatas

| Versão | Nome registrado |
|---|---|
| `20260827184155` | `2f82982b-8866-485f-b4d3-467ecf610569` |
| `20261204004031` | `season_announcement` |
| `20261204004051` | `restrict_season_announcement_privileges` |
| `20261204114211` | `c5aa3f33-f5a0-4463-a988-44d1a0ad7e3e` |

### Mesmo nome, timestamp diferente

| Arquivo no repositório | Versão no ledger remoto | Observação |
|---|---:|---|
| `20261107153000_classic_league_snapshots.sql` | `20261107154400` | Objetos/constraints correspondentes foram encontrados |
| `20261203215000_allow_final_round_sync_phases.sql` | `20261203214952` | Constraint atual aceita as fases finais |
| `20261031193000_season_history_foundation.sql` | `20261204141324` | Estruturas da fundação de arquivo encontradas |
| `20261101130000_archive_season_history_rpc.sql` | `20261204141346` | RPC correspondente encontrada |

As quatro divergências devem ser reconciliadas individualmente por comparação integral do SQL local com o objeto remoto e, quando possível, com evidências de execução. Não ajustar timestamps nem executar `migration repair` em bloco.

## Os 32 arquivos sem correspondência

### Grupo A — efeitos de estrutura, políticas ou funções observados no banco

Os seguintes arquivos foram classificados como **efeitos atuais compatíveis ou substituídos por implementações posteriores**, com base nas definições e metadados consultados no banco:

1. `20260203111533_2b50e132-fbca-433a-b456-474801713852.sql`
2. `20260211011555_f607232f-bfca-490e-bf43-990588cb2265.sql`
3. `20260211011618_1b23d7ab-9958-493f-be22-bfa2c23e3c1d.sql`
4. `20260211185249_1336f015-253a-4b9e-adbd-3f6f3d3d363f.sql`
5. `20260212160701_8c6eeb9f-5e6a-44f2-acdd-cb009a8e9226.sql`
6. `20260213161101_98130e96-9879-4bc1-9480-5b5657787c8a.sql`
7. `20260213224935_0f5f335e-c2f5-478a-909a-0fa62dfe5ebb.sql`
8. `20260227190006_c16bb72d-c1a3-41df-beea-e6276f1ccd2a.sql`
9. `20260313115328_0a696580-65df-47d9-8f49-43e1f354fcf7.sql`
10. `20260324124815_0cf75938-2741-44f2-8163-1f64b1954f0e.sql`
11. `20260423225146_4a15f18a-d480-46d0-ab66-857f49847e10.sql`
12. `20260424155845_076baa20-7396-4c9a-8401-e6db4fd43a28.sql`
13. `20260424162357_1fde27a9-3763-4b35-8084-1352a7617bd6.sql`
14. `20260520195239_56f8c9fa-1463-46ca-9ec6-53b75ec7d97b.sql`
15. `20260602000931_9f0ea7ec-911e-4dea-b217-1b4e63d74b91.sql`
16. `20260602001146_fd536649-c93d-4289-9cf1-7bf70945b21a.sql`
17. `20260720120634_355b0f60-83b9-46cf-b0fc-62664d239d22.sql`
18. `20260724191256_471dbd4d-0d3f-4161-8bb2-e000a6a97994.sql`
19. `20260730210804_7f711fdb-0e14-49c5-8927-05a99fcc89bc.sql`
20. `20260730211025_edd7550a-898d-438a-b5b8-1c8a0f89ad03.sql`

Evidências consultadas incluem tabelas/colunas públicas, índices, constraints, funções, triggers, políticas RLS, grants, extensões e configurações atuais. Entre os objetos observados estão `user_teams.league`, `profiles.deleted_at`, `tournament_settings.finished`, `league_closed_periods`, `league_disabled_periods`, `sheets_cache`, `tournament_sync_state`, `pg_cron`, `pg_net`, funções de resgate de convites e proteção de campos financeiros.

**Decisão:** não executar novamente apenas porque o ledger não contém os arquivos. Antes de qualquer reconciliação, verificar cada SQL completo e avaliar se o efeito atual foi criado por migration posterior. A presença atual dos objetos não demonstra a execução histórica do arquivo específico.

### Grupo B — operações de dados ou estado operacional; não reaplicar sem investigação específica

| Arquivo | Operação/risco identificado | Evidência e decisão |
|---|---|---|
| `20260427011040_9368d346-02c7-4504-80fe-531ef0ec166a.sql` | Exclusão de vínculos de `copa_mundo` em `user_teams` | Atualmente existem 42 vínculos `copa_mundo`. Não executar novamente. O estado atual não revela se foram recriados depois da exclusão. |
| `20260520174740_b1aa890b-3550-45db-908b-5429e29f0074.sql` | Inserção/alteração de configuração da Copa do Mundo | Estado atual de configurações não prova a execução histórica. Conferir o SQL e o registro antes de qualquer decisão. |
| `20260731161648_734ba2c2-8d2d-4431-b253-7e4352e188f3.sql` | Alteração de estado de sincronização do Brasileirão A | O estado operacional foi atualizado depois. Não reaplicar sobre o estado atual. |
| `20260818172022_631e6ed3-dc99-4ddf-9924-7580c3fd95c4.sql` | Atualização de cache por identificador específico | O registro-alvo não foi confirmado como presente. Não há motivo para repetir uma correção histórica sem identificar seu alvo. |

### Grupo C — reparos históricos de cache de 2026; não reaplicar

Os seis arquivos seguintes fazem correções pontuais no cache `shadow/brasileirao_serie_a/2026`, incluindo dados de confrontos/resultados e classificação:

- `20260818194500_repair_r22.sql`
- `20260818194539_3e29033c-823a-418e-b874-05f2fbe0ef30.sql`
- `20260818204600_repair_r22_final.sql`
- `20260818204954_b05407b7-a680-4fd2-973e-cab5566a35f5.sql`
- `20260818222053_b8fef084-8073-42bb-894f-28dd87a065c5.sql`
- `20260818222637_6a50d894-4fde-4e12-9f22-05adbc8f5450.sql`

A consulta de produção encontrou o cache de 2026 com atualização posterior (3 de dezembro de 2026) e classificação com 20 equipes. Esses arquivos são reparos históricos, não migrations para reexecutar. Preservar o conteúdo atual de 2026.

### Grupo D — função temporária de exportação de autenticação

- `20260827172520_bc489f2f-2f0c-43b7-a6de-956212679c99.sql`: cria a função temporária `__export_auth()`.
- `20260827173530_4804eb62-3dad-4a76-8963-1c35ab79f522.sql`: remove a função temporária.

A função `__export_auth()` não existe no banco no momento da consulta, compatível com o estado final esperado após a remoção. Não recriar nem executar essas migrations como parte da promoção do histórico.

## Verificações de produção relevantes

Consultas somente de leitura confirmaram:

- 21 tabelas no schema `public` foram encontradas no dump de estrutura.
- Tabelas de arquivo de temporada existentes: `season_archives`, `season_archive_standings`, `season_archive_competitions`, `season_archive_events`.
- Uma temporada arquivada de 2026, com nove competições.
- As novas tabelas da PR #46 ainda não existem em produção: `technicians`, `teams`, `season_team_records`, `season_competition_entries`.
- `archive_season_history(jsonb)` existe e valida o estado finalizado; a implementação atual exige `runner_up_name` para competição completa. Portanto, não atende diretamente a pódios de campeão único sem adaptação.
- `tournament_sync_state` aceita as fases `FINAL_SYNC_1` e `FINAL_SYNC_2`.
- Existem 42 registros de `copa_mundo` em `user_teams`.
- Cache `shadow/brasileirao_serie_a/2026` possui atualização posterior em 2026-12-03 e classificação com 20 equipes.

## Decisões de segurança

1. **Não executar `supabase db push`** enquanto o ledger não estiver reconciliado.
2. Não executar `migration repair` em lote.
3. Não marcar os 32 arquivos como aplicados com base apenas na presença atual de objetos.
4. Não reexecutar migrations que excluem/alteram dados de equipes, configurações ou cache de 2026.
5. Não alterar nem reimportar os dados arquivados de 2026.
6. Não alterar o ledger remoto durante esta etapa.
7. Manter a PR #46 como Draft; sem merge ou deploy.
8. Criar a migration oficial da nova fundação somente em ambiente com Supabase CLI, usando `supabase migration new`; o SQL atual da PR permanece em `supabase/drafts`.
9. Antes de promover, testar a migration e importação em PostgreSQL isolado, validar grants/RLS e preparar reversão específica das novas tabelas/dados sem tocar em 2026.

## Próximas etapas recomendadas

1. Revisar integralmente os quatro arquivos com divergência de timestamp e comparar cada definição com o objeto remoto.
2. Para os 20 arquivos do Grupo A, identificar se há migration posterior que substitui o efeito e documentar a cadeia de dependências; não inferir aplicação histórica.
3. Investigar os quatro arquivos do Grupo B por seus alvos e efeitos históricos, sem reaplicar.
4. Manter os seis reparos de cache e as duas migrations temporárias de exportação fora de qualquer tentativa de reexecução.
5. Definir uma estratégia controlada para reconciliar o ledger, com registro individual e evidência para cada versão, ou reconstruir o histórico de migrations em um fluxo separado e aprovado.
6. Só então preparar a migration nova da PR #46 e o plano de importação de 2018–2025.

## Nota sobre o backup

Em 2026-12-06 foram gerados localmente `roles.sql`, `schema.sql` e `data.sql` por `supabase db dump`. A inspeção dos arquivos encontrou os dados de 52 tabelas no dump e 21 definições `CREATE TABLE` no schema. O dump de dados também contém tabelas dos esquemas `auth` e `storage`, inclusive dados sensíveis de autenticação/sessões; manter os arquivos privados e protegidos. A exportação não é um teste de restauração e não cobre integralmente arquivos físicos do Storage, configurações do projeto, secrets ou serviços externos. Não classificar como backup integral restaurável até realizar validação independente de restauração.

---

**Status desta auditoria:** documentação criada para orientar a reconciliação; nenhuma alteração de produção realizada.


## Revisão detalhada das quatro divergências de timestamp (segunda etapa)

Em 2026-12-06, os quatro arquivos locais foram comparados com os objetos atuais do banco por consultas somente de leitura. O ledger remoto contém os mesmos nomes lógicos, mas versões diferentes das datas nos nomes dos arquivos.

### 1. Snapshots da Liga Clássica

- Arquivo local: `20261107153000_classic_league_snapshots.sql`
- Versão no ledger: `20261107154400`
- Resultado: **efeitos estruturais centrais presentes**.

Foram encontrados:
- Tabelas `classic_league_round_snapshots` e `classic_league_team_round_points`, ambas com RLS habilitado.
- PKs, unicidade por temporada/rodada e por snapshot/equipe, FK com `ON DELETE CASCADE`, checks de contagem, status e limites de rodada.
- Índices `classic_league_round_snapshots_season_status_idx` e `classic_league_team_round_points_team_idx`.
- Colunas `baseline_round`, `final_round`, `snapshot_id`, `closure_source` e `updated_at` em `league_closed_periods`.
- Constraints `league_closed_periods_round_bounds_check` e `league_closed_periods_closure_source_check`.
- Privilégios de tabela para `service_role`; não foram encontrados grants a `anon` ou `authenticated` nas duas tabelas de snapshot.

As definições consultadas são compatíveis com o arquivo local. A inspeção de estado não prova que a versão local com timestamp 15:30 foi a migration executada; o ledger aponta 15:44. **Não criar outra migration para repetir esses DDLs nem reparar o ledger ainda.** Preservar a versão remota registrada e obter o SQL exato que foi executado, se disponível, antes de decidir como representar a divergência no repositório.

### 2. Fases finais de sincronização

- Arquivo local: `20261203215000_allow_final_round_sync_phases.sql`
- Versão no ledger: `20261203214952`
- Resultado: **constraint atual compatível com o arquivo local**.

A constraint `tournament_sync_state_last_sync_phase_check` aceita exatamente:
`NONE`, `SYNC_1`, `SYNC_2`, `FINAL_PENDING`, `FINAL_SYNC_1` e `FINAL_SYNC_2`.

A definição atual corresponde ao conjunto do arquivo local. A diferença de oito segundos entre a versão no ledger e o nome do arquivo não demonstra divergência de conteúdo. **Não reaplicar o DROP/ADD constraint nem alterar o ledger por enquanto.** A ação segura é localizar o SQL original associado à versão remota, se houver, e comparar seu conteúdo.

### 3. Fundação do histórico de temporadas

- Arquivo local: `20261031193000_season_history_foundation.sql`
- Versão no ledger: `20261204141324`
- Resultado: **tabelas, constraints, políticas e grants principais presentes e compatíveis**.

Foram encontrados as quatro tabelas `season_archives`, `season_archive_standings`, `season_archive_competitions` e `season_archive_events`, todas com RLS habilitado. As constraints únicas observadas são:
- `season_archives_league_season_key`
- `season_archive_standings_position_key`
- `season_archive_competitions_slug_key`

As políticas atuais correspondem às políticas de leitura autenticada e administração do arquivo previstas no SQL local. Os grants consultados dão SELECT a `authenticated` e privilégios de serviço a `service_role`; não há grants de tabela a `anon`.

Isso confirma o estado estrutural esperado, não a origem histórica nem o conteúdo byte a byte da migration registrada como `20261204141324`. **Não reaplicar a fundação nem marcar a versão local de outubro como aplicada sem identificar o SQL que corresponde à versão remota.**

### 4. RPC de publicação de temporada

- Arquivo local: `20261101130000_archive_season_history_rpc.sql`
- Versão no ledger: `20261204141346`
- Resultado: **definição atual da função compatível com o arquivo local**.

A função `public.archive_season_history(jsonb)` existe como PL/pgSQL, é `SECURITY DEFINER`, tem `search_path` vazio e pertence a `postgres`. O corpo atual inclui a checagem `auth.uid()` e `public.is_admin(auth.uid())`, valida o encerramento da temporada e os arrays de classificação/competições, grava arquivo, posições, competições e evento, e trata violação de unicidade.

A ACL observada concede EXECUTE a `authenticated` e `service_role`; não concede a `PUBLIC` nem a `anon`. Isso é compatível com o SQL local, que revoga de PUBLIC/anon e concede a authenticated. A proteção administrativa no corpo é essencial porque a função é SECURITY DEFINER.

Limitação funcional já conhecida: a validação exige `runner_up_name` quando o status é `complete`, então o RPC legado não representa diretamente competições de campeão único. Não modificar essa função nesta etapa. **Não reaplicar CREATE OR REPLACE nem alterar o ledger.**

## Conclusão da segunda etapa

As quatro divergências apresentam **forte compatibilidade entre o estado remoto e os efeitos dos arquivos locais**, incluindo objetos, constraints, políticas, grants e definição da RPC. Entretanto, nenhuma consulta ao estado atual consegue demonstrar que o conteúdo exato de cada arquivo local é o conteúdo que foi executado na versão registrada no ledger.

Portanto:
- Não há motivo para executar novamente qualquer uma das quatro migrations.
- Não há base suficiente para registrar as versões locais como aplicadas com `migration repair`.
- A hipótese mais segura é que as versões do ledger representam execuções equivalentes ou arquivos com timestamp diferente, mas isso ainda precisa de confirmação do SQL histórico.
- O caminho pendente é obter o SQL original aplicado (por histórico de commits, backup, logs disponíveis ou registro de implantação) e comparar com os arquivos locais.
- Se o SQL original não puder ser recuperado, documentar formalmente a equivalência de estado e planejar uma reconciliação controlada, sem inventar prova de execução nem executar DDL duplicado.

**Estado do banco ao fim desta etapa:** somente leitura; nenhuma alteração realizada.


## Investigação dos quatro arquivos de operações de dados/estado (terceira etapa)

Os quatro SQLs do Grupo B foram lidos integralmente e seus alvos foram consultados em produção, somente leitura. O objetivo foi verificar se há evidência suficiente para determinar se cada operação teve efeito. Nenhuma operação foi repetida.

### 1. Limpeza de inscrições da Copa do Mundo

Arquivo: `20260427011040_9368d346-02c7-4504-80fe-531ef0ec166a.sql`

SQL: `DELETE FROM public.user_teams WHERE league = 'copa_mundo';`

Estado atual: **42 registros** em `user_teams` com `league = 'copa_mundo'`.

Conclusão: o estado atual não prova se o DELETE foi executado e os registros foram recriados posteriormente, ou se a migration nunca foi executada. Como é uma operação destrutiva, não pode ser repetida para “testar” nem marcada como aplicada sem evidência histórica adicional. Preservar os 42 registros atuais.

### 2. Inserção da configuração da Copa do Mundo

Arquivo: `20260520174740_b1aa890b-3550-45db-908b-5429e29f0074.sql`

SQL: `INSERT INTO tournament_settings (slug, enabled) VALUES ('copa-do-mundo', false) ON CONFLICT (slug) DO NOTHING;`

Estado atual do registro:
- `slug = copa-do-mundo`
- `enabled = true`
- `finished = true`
- `updated_at = 2026-10-31 16:09:57.7+00`

Conclusão: por usar `ON CONFLICT DO NOTHING`, o SQL pode ter inserido a linha se ela não existia, ou não ter feito nada se ela já existia. O valor atual `enabled = true` não revela qual cenário ocorreu; pode também ter sido alterado posteriormente. Não inserir novamente nem inferir execução a partir do valor atual.

### 3. Reset de estado da sincronização da Série A

Arquivo: `20260731161648_734ba2c2-8d2d-4431-b253-7e4352e188f3.sql`

SQL: `UPDATE public.tournament_sync_state SET second_sync_done = false, first_sync_at = now() - interval '90 minutes' WHERE league = 'brasileirao_serie_a';`

Estado atual para `brasileirao_serie_a`:
- Temporada e rodadas: 2026, rodada atual/sincronizada 38.
- `second_sync_done = true`.
- `last_sync_phase = FINAL_SYNC_2`.
- `market_status = 6`.
- `first_sync_at = 2026-12-03 22:10:37.401+00`.
- `updated_at = 2026-12-06 16:10:33.438086+00`.

Conclusão: o estado atual foi atualizado depois do período da migration e reflete o encerramento/sincronizações finais de 2026. Não é possível provar se o reset foi executado em julho e depois sobrescrito, ou se nunca ocorreu. Reexecutar agora mudaria o estado operacional da sincronização final e poderia disparar comportamento indesejado. Não reaplicar.

### 4. Atualização de cache usando UUID zero

Arquivo: `20260818172022_631e6ed3-dc99-4ddf-9924-7580c3fd95c4.sql`

SQL: `UPDATE public.sheets_cache SET data = data WHERE id = '00000000-0000-0000-0000-000000000000'::uuid;`

Estado atual: não existe linha em `sheets_cache` com o UUID zero.

Conclusão: se executado quando não havia essa linha, o comando teria atualizado zero registros; se uma linha existisse naquele momento, teria atribuído `data = data`, sem mudar o conteúdo lógico. A ausência atual não permite recuperar o estado passado. O comando é uma operação sem efeito útil demonstrável e não deve ser repetido.

### Conclusão do Grupo B

Nenhum dos quatro arquivos pode ser classificado com segurança como “executado” ou “não executado” usando apenas o estado atual. O DELETE, o reset de sincronização e a inserção condicional não devem ser reaplicados. O UPDATE do UUID zero não tem efeito útil demonstrável.

Para a reconciliação do ledger, manter os quatro casos em estado **histórico indeterminado — não reaplicar**. Se o SQL original/log de implantação não estiver disponível, a decisão sobre registro do ledger precisa ser tomada em procedimento separado, explicitamente documentado e sem executar novamente essas operações.


## Revisão integral dos reparos de cache e da função temporária (quarta etapa)

Em 2026-12-06, os seis arquivos do Grupo C foram lidos integralmente na branch `main`. A consulta de produção foi somente de leitura. Os seis comandos apontam exclusivamente para a chave `shadow/brasileirao_serie_a/2026`; nenhum foi executado nesta investigação.

### Detalhamento dos seis reparos

1. `20260818194500_repair_r22.sql` — substitui integralmente o campo `data` por um grande JSON de cache da Série A 2026, com as fases das rodadas 1 a 38, placares e classificação. Atualiza `synced_at` para `now()`. É uma substituição ampla, não uma correção isolada da rodada 22.
2. `20260818194539_3e29033c-823a-418e-b874-05f2fbe0ef30.sql` — altera o JSON existente com `jsonb_set`, corrigindo a fase `rodada_22` e o campo `classificacao`. Mantém o restante do cache.
3. `20260818204600_repair_r22_final.sql` — também substitui integralmente `data` por um JSON completo das rodadas 1 a 38 e classificação. É outra versão ampla do snapshot, posterior à primeira.
4. `20260818204954_b05407b7-a680-4fd2-973e-cab5566a35f5.sql` — corrige especificamente `fases.rodada_22` e substitui o array `matches` da classificação. O JSON contém uma chave `text` no lugar de `team` para o registro de E.C. Águia Negra RB; não se deve presumir que essa versão seja a final correta.
5. `20260818222053_b8fef084-8073-42bb-894f-28dd87a065c5.sql` — corrige os números de gols pró/contra e saldo de Kamellouco FC no array `classificacao.grupos.geral`, e altera o hash de metadados usando `md5(random()::text)`.
6. `20260818222637_6a50d894-4fde-4e12-9f22-05adbc8f5450.sql` — substitui integralmente o array `classificacao.grupos.geral` pelos 20 registros com os valores corrigidos e também gera novo hash aleatório.

**Conclusão:** são reparos sequenciais e sobrepostos sobre um cache operacional de 2026. Reexecutá-los agora poderia sobrescrever o cache mais recente, reintroduzir placares/classificação de um estágio anterior ou alterar metadados de sincronização. Permanecem classificados como **histórico indeterminado — não reaplicar**. O fato de o cache atual estar correto não permite provar quais desses SQLs foram executados nem a ordem exata em que o estado final foi produzido.

### Verificação atual do cache

Consulta somente de leitura executada em 2026-12-06:
- existe exatamente uma linha para `shadow/brasileirao_serie_a/2026`;
- `synced_at = 2026-12-03 23:20:38.46+00`.

Esse timestamp posterior confirma que o cache foi atualizado após os reparos de agosto, mas não identifica qual reparo foi aplicado. Preservar o registro atual e não executar nenhum dos seis arquivos.

### Função temporária de exportação de Auth

Os dois arquivos foram lidos integralmente:
- `20260827172520_bc489f2f-2f0c-43b7-a6de-956212679c99.sql` cria `public.__export_auth()`, função SQL `SECURITY DEFINER` que retorna dados de `auth.users` e `auth.identities` como JSON; revoga execução de `PUBLIC`, `anon` e `authenticated`, concedendo-a apenas a `service_role`.
- `20260827173530_4804eb62-3dad-4a76-8963-1c35ab79f522.sql` remove a função com `DROP FUNCTION IF EXISTS`.

Nova consulta read-only em 2026-12-06 retornou `to_regprocedure('public.__export_auth()') = NULL`. Portanto, a função não existe atualmente, em conformidade com o estado final esperado após a segunda migration. Como o primeiro SQL concede acesso a dados sensíveis de autenticação à função privilegiada, não há razão para recriá-la. Classificação: **par de migrations temporárias encerrado; não reaplicar**.

## Conclusão da quarta etapa

- Os seis reparos de cache foram inspecionados individualmente e confirmados como alterações direcionadas ao mesmo cache da Série A 2026.
- Os dois SQLs temporários de Auth foram inspecionados; a função está ausente no banco.
- Nenhuma migration foi aplicada, reparada ou marcada como executada.
- Nenhum dado de 2026 foi alterado.
- A reconciliação histórica desses oito arquivos permanece sem prova de execução; a decisão operacional é não reaplicar.


## Revisão dos 20 arquivos do Grupo A (quinta etapa)

Em 2026-12-06, os 20 SQLs do Grupo A foram lidos individualmente na branch `main` e confrontados com o estado atual já consultado no banco. Esta etapa não executou SQL de migration. O estado atual confirma vários efeitos, mas não demonstra que cada arquivo específico foi executado; em diversos casos há uma cadeia de migrations posteriores que alterou ou substituiu o comportamento inicial.

### Cadeias de alterações identificadas

**1. Esquema inicial e controles de acesso**
- `20260203111533_2b50e132-fbca-433a-b456-474801713852.sql` cria os tipos centrais e tabelas iniciais (`user_roles`, `profiles`, `rounds`, `players`, `rankings`, `tournaments`, `tournament_matches`), ativa RLS e define políticas/funções iniciais.
- `20260211011555_f607232f-bfca-490e-bf43-990588cb2265.sql` remove a leitura pública direta de `profiles`, restringe a leitura e cria a view `public_profiles`.
- `20260211011618_1b23d7ab-9958-493f-be22-bfa2c23e3c1d.sql` recria a view com `security_invoker=on`.
- `20260211185249_1336f015-253a-4b9e-adbd-3f6f3d3d363f.sql` recria a view removendo os campos financeiros.
- Estado remoto observado: a view atual usa `security_invoker` e não expõe patrimônio, valor do time ou saldo. A cadeia de mudanças explica por que a definição atual não corresponde às primeiras versões. Não reaplicar as versões iniciais da view.

**2. Convites e equipes**
- `20260212160701_8c6eeb9f-5e6a-44f2-acdd-cb009a8e9226.sql` cria `invite_codes`, `user_teams` e a função `redeem_invite_code`; a política inicial permite SELECT a qualquer usuário autenticado.
- `20260313115328_0a696580-65df-47d9-8f49-43e1f354fcf7.sql` remove essa política ampla e permite que usuários vejam somente códigos que criaram.
- `20260424155845_076baa20-7396-4c9a-8401-e6db4fd43a28.sql` adiciona `user_teams.league`, índice e atualiza a função para gravar a liga.
- `20260424162357_1fde27a9-3763-4b35-8084-1352a7617bd6.sql` substitui o índice único por `(user_id, id_cartola, league)`.
- `20260520195239_56f8c9fa-1463-46ca-9ec6-53b75ec7d97b.sql` atualiza novamente a função para mapear séries `W` e `L` para `copa_mundo` e `campeoes`.
- Estado remoto observado: coluna `league`, índice composto, políticas atuais de leitura/escrita e mapeamento `W/L` estão presentes. A policy ampla de leitura de convites não está mais presente.

**3. Perfis e segurança financeira**
- `20260213161101_98130e96-9879-4bc1-9480-5b5657787c8a.sql` adiciona `profiles.deleted_at`, cria `is_admin` e policy administrativa de UPDATE.
- `20260602001146_fd536649-c93d-4289-9cf1-7bf70945b21a.sql` cria trigger para impedir que usuários alterem os próprios campos financeiros e ajusta a policy de atualização do perfil.
- Estado remoto observado: coluna, função, trigger e policies correspondentes existem. A proteção financeira está presente no banco.

**4. Configurações e períodos**
- `20260213224935_0f5f335e-c2f5-478a-909a-0fa62dfe5ebb.sql` cria `tournament_settings` e configura torneios iniciais.
- `20260423225146_4a15f18a-d480-46d0-ab66-857f49847e10.sql` insere configuração de Champions League com `ON CONFLICT DO NOTHING`.
- `20260720120634_355b0f60-83b9-46cf-b0fc-62664d239d22.sql` adiciona `finished` e marca Champions League como finalizada.
- `20260227190006_c16bb72d-c1a3-41df-beea-e6276f1ccd2a.sql` cria `league_closed_periods`.
- `20260724191256_471dbd4d-0d3f-4161-8bb2-e000a6a97994.sql` cria `league_disabled_periods`.
- Estado remoto observado: tabelas, coluna `finished`, registros e policies correspondentes estão presentes. A inserção condicional de Champions não permite provar se a linha foi criada por esse SQL.

**5. Cache, sincronização e extensões**
- `20260324124815_0cf75938-2741-44f2-8163-1f64b1954f0e.sql` cria `sheets_cache` e policies de leitura/administração.
- `20260730210804_7f711fdb-0e14-49c5-8927-05a99fcc89bc.sql` cria `tournament_sync_state`, índice único, grants, RLS, policy inicial e trigger de atualização.
- `20260730211025_edd7550a-898d-438a-b5b8-1c8a0f89ad03.sql` habilita `pg_cron` e `pg_net`.
- `20260602000931_9f0ea7ec-911e-4dea-b217-1b4e63d74b91.sql` adiciona policies de upload, atualização e exclusão de objetos Storage em buckets específicos.
- Estado remoto observado: tabelas, extensões e policies esperadas existem. A policy de leitura do estado de sincronização foi posteriormente substituída por uma policy para Staff; não restaurar a policy inicial de Admins.

### Observação de segurança identificada para investigação separada

A definição atual de `public.redeem_invite_code(p_code text, p_user_id uuid)` foi consultada diretamente no banco. Ela é `SECURITY DEFINER`, tem `search_path=public` e possui EXECUTE concedido a `authenticated` e `service_role`. O corpo usa o parâmetro `p_user_id` para associar o convite e criar equipes, mas **não valida que `p_user_id = auth.uid()`**.

Isso merece revisão de segurança independente: um usuário autenticado que obtenha um código válido pode tentar chamar a função informando o UUID de outra conta. A análise aqui identifica o risco potencial, mas não executa exploração, não altera a função e não conclui impacto efetivo sem revisar o fluxo de uso, os grants e os mecanismos de emissão/entrega dos códigos. Também é recomendável revisar o uso de `SECURITY DEFINER` com `search_path=public` nas funções de autorização, conforme as recomendações atuais do Supabase.

**Não corrigir esse ponto dentro da reconciliação das migrations sem uma etapa específica de análise, teste e autorização**, pois a função é usada pelo fluxo de cadastro/convites e qualquer mudança pode afetar a entrada de usuários.

### Conclusão do Grupo A

Os 20 arquivos foram revisados e agrupados em cadeias de evolução. As evidências atuais confirmam efeitos de estrutura, policies, funções e extensões; algumas definições iniciais foram substituídas por versões posteriores. Nenhuma dessas evidências, isoladamente, prova a execução histórica de cada arquivo sem registro no ledger.

Decisão mantida: **não reaplicar e não marcar em lote como aplicada**. Para reconciliação, recuperar os SQLs exatos de implantação quando possível; caso contrário, documentar equivalência de estado e tratar o ledger em procedimento controlado, sem executar novamente operações antigas.

**Nota de segurança pendente:** revisar separadamente a autorização de `redeem_invite_code` para impedir que um usuário autenticado forneça o UUID de outra conta.


## Investigação aprofundada da segurança de funções RPC (sexta etapa)

Data: 2026-12-06. Foram lidos os arquivos `src/pages/Register.tsx`, `src/pages/Login.tsx`, `src/contexts/AuthContext.tsx` e `supabase/functions/invite-codes/index.ts`; consultadas as definições e permissões das funções no banco; e executados os Security Advisors do Supabase. Nenhuma função ou permissão foi alterada.

### Fluxo real de cadastro e resgate do convite

1. `Register.tsx` chama a Edge Function `invite-codes?action=validate` sem sessão para validar o código.
2. Depois cria a conta via Supabase Auth e grava o código em `localStorage` como `pending_invite_code`.
3. Após o login, `Login.tsx` recupera o código e chama `invite-codes?action=redeem`, enviando o access token do usuário.
4. A Edge Function valida o JWT com `auth.getClaims(token)` e obtém o UUID autenticado.
5. Em seguida, a Edge Function usa um cliente com `SUPABASE_SERVICE_ROLE_KEY` para chamar `adminClient.rpc('redeem_invite_code', { p_code, p_user_id: userId })`.

Esse caminho normal usa o UUID obtido do token, não um UUID arbitrário enviado pelo navegador. Entretanto, a função SQL está no schema exposto `public` e possui EXECUTE concedido a `authenticated`. Um usuário pode tentar chamar diretamente `POST /rest/v1/rpc/redeem_invite_code`, ignorando a Edge Function e enviando qualquer `p_user_id`. A função SQL atual não compara o parâmetro com `auth.uid()`.

### Evidência direta no banco

Consulta read-only em 2026-12-06 confirmou para `public.redeem_invite_code(text,uuid)`:
- owner: `postgres`;
- `SECURITY DEFINER = true`;
- `EXECUTE`: permitido a `authenticated` e `service_role`;
- `EXECUTE`: negado a `anon`;
- corpo não valida `p_user_id = auth.uid()`;
- corpo verifica se o usuário informado já tem equipes, bloqueia código inexistente/usado/expirado, consome o código e insere as equipes para o UUID informado.

**Avaliação:** vulnerabilidade de autorização BOLA/IDOR na RPC direta, limitada a quem consiga obter um código válido. Um usuário autenticado malicioso com um código válido pode tentar consumir esse código e vincular as equipes ao UUID de outra conta, inclusive impedindo o destinatário correto de resgatá-lo. Não foi executado teste de exploração, não há evidência de abuso e não se afirma que tenha ocorrido incidente. O fluxo normal pela Edge Function reduz a exposição acidental, mas não fecha a rota RPC direta.

### Resultado dos Security Advisors

O Advisor de segurança retornou seis funções `SECURITY DEFINER` executáveis por `authenticated` (todas com owner `postgres`), e nenhuma delas executável por `anon`:
- `archive_season_history(jsonb)`
- `get_or_create_season_announcement()`
- `has_role(uuid,app_role)`
- `is_admin(uuid)`
- `is_staff(uuid)`
- `redeem_invite_code(text,uuid)`

As permissões foram confirmadas com `has_function_privilege`.

Análise de cada grupo:
- `archive_season_history(jsonb)`: o corpo valida `auth.uid()` e exige `public.is_admin(auth.uid())` antes de qualquer gravação. A autorização está dentro da função; o Advisor sinaliza a exposição SECURITY DEFINER, mas não foi identificado bypass equivalente ao parâmetro de usuário do resgate.
- `get_or_create_season_announcement()`: exige usuário autenticado (`auth.uid() IS NOT NULL`) e apenas lê o estado da temporada/insere a mensagem de anúncio correspondente. A chamada autenticada parece fazer parte do uso normal do aplicativo; manter como ponto de revisão, não classificar como vulnerabilidade confirmada.
- `has_role(uuid,app_role)`, `is_admin(uuid)` e `is_staff(uuid)`: recebem UUID arbitrário e retornam se aquele UUID possui uma função administrativa/moderadora. As policies atuais usam esses helpers para avaliar o usuário da sessão, mas a exposição como RPC permite também consultas diretas a UUIDs fornecidos pelo chamador. Isso cria um possível oráculo de enumeração de papéis, não uma concessão de papel nem, por si só, acesso administrativo. Recomenda-se retirar esses helpers do schema exposto (schema privado com grants mínimos) ou substituir por wrappers que derivem a identidade de `auth.uid()`, atualizando as policies de forma coordenada. Não revogar EXECUTE de forma isolada enquanto as policies dependerem dessas funções.
- `redeem_invite_code(text,uuid)`: vulnerabilidade confirmada por inspeção do corpo e permissões, conforme descrito acima.

O Advisor também sinalizou duas tabelas com RLS habilitado e sem policies:
- `classic_league_round_snapshots`
- `classic_league_team_round_points`

Isso tende a bloquear acesso direto por `anon/authenticated`; pode ser intencional se o acesso for exclusivamente por Edge Functions/service role. Confirmar os grants e os caminhos de leitura antes de criar qualquer policy. Não abrir SELECT amplo como correção automática.

Outros alertas do Advisor:
- proteção contra senhas vazadas desabilitada no Auth. É uma configuração de segurança relevante, mas ativá-la pode afetar o cadastro de usuários e deve ser uma decisão separada.
- o Advisor não apresentou, nesta execução, findings adicionais de exposição anônima de funções SECURITY DEFINER.

### Correção recomendada — ainda não implementada

A correção precisa preservar o fluxo atual de cadastro e resgate:
1. Alterar a função SQL para derivar o usuário de `auth.uid()` ou rejeitar explicitamente quando `p_user_id IS DISTINCT FROM auth.uid()`. A checagem deve ocorrer antes de consultar/consumir o convite.
2. Ajustar a Edge Function `invite-codes?action=redeem` para chamar a RPC com um cliente Supabase associado ao JWT do usuário, em vez do cliente global `service_role`. A função SECURITY DEFINER pode então fazer as gravações necessárias, mantendo a identidade do chamador.
3. Manter a validação do token na Edge Function e não aceitar UUID do corpo HTTP.
4. Revisar os grants da RPC e a necessidade de `service_role`; não remover permissões antes de ajustar o caminho de chamada.
5. Adicionar testes de integração: (a) usuário A resgata código para A; (b) usuário A tenta informar UUID de B e recebe erro sem consumir o código; (c) código expirado/usado/inexistente permanece rejeitado; (d) segunda tentativa não duplica equipes; (e) o cadastro/login normal continua funcionando.
6. Testar primeiro em ambiente isolado/CI e validar a chamada com JWT real antes de qualquer implantação.

A checagem de igualdade `p_user_id = auth.uid()` não pode ser adicionada isoladamente mantendo o Edge Function atual como está: ele chama a RPC com o cliente global service role, sem o JWT do usuário associado ao contexto do Postgres; nesse caso `auth.uid()` será NULL e o fluxo legítimo falhará. A correção deve mudar SQL e Edge Function em conjunto.

### Situação e limites

- Nenhum teste de exploração foi executado contra produção.
- Nenhuma conta, código, equipe, função, grant, policy ou configuração foi alterada.
- Nenhuma migration foi criada/aplicada e nenhum deploy de Edge Function foi feito.
- A recomendação é preparar uma correção conjunta na branch, validar no CI e só depois solicitar autorização específica para publicar.


## Conferência das quatro migrations com divergência de timestamp (sétima etapa)

Data: 2026-12-06. Foram recuperados os quatro arquivos locais exatos da branch `main`, conferidos os nomes/versions do ledger remoto e comparados os efeitos estruturais atuais por consultas read-only.

| Arquivo local | Version no ledger remoto | Nome no ledger | Resultado da comparação |
|---|---:|---|---|
| `20261107153000_classic_league_snapshots.sql` | `20261107154400` | `classic_league_snapshots` | Estrutura, constraints, FK, índices, grants e colunas de fechamento compatíveis |
| `20261203215000_allow_final_round_sync_phases.sql` | `20261203214952` | `allow_final_round_sync_phases` | CHECK remoto contém os seis estados definidos no arquivo |
| `20261031193000_season_history_foundation.sql` | `20261204141324` | `season_history_foundation` | Tabelas, colunas, constraints, policies e grants correspondem ao efeito da foundation |
| `20261101130000_archive_season_history_rpc.sql` | `20261204141346` | `archive_season_history_rpc` | Definição remota da função corresponde ao SQL local, incluindo validação de administrador e grants |

### 1. classic_league_snapshots

Arquivo local SHA `65887df36aa4dd41cc2f762ddbc2515905e4d520`. O ledger registra a mesma migration pelo nome, com version 14 minutos posterior ao timestamp do arquivo.

No banco remoto foram confirmados:
- tabelas `classic_league_round_snapshots` e `classic_league_team_round_points`;
- colunas e tipos conforme o SQL;
- constraints de status, contagem, rodada, temporada, unicidade e FK;
- campos `baseline_round`, `final_round`, `snapshot_id`, `closure_source` e `updated_at` em `league_closed_periods`;
- constraints `league_closed_periods_round_bounds_check` e `league_closed_periods_closure_source_check`;
- RLS habilitado nas duas tabelas;
- ACL das duas tabelas: apenas owner `postgres` e `service_role`; sem privilégios de `anon` ou `authenticated`.

O Security Advisor listou as duas tabelas como “RLS Enabled No Policy”. A migration explica explicitamente que os snapshots são lidos/escritos pelo backend privilegiado e revoga todo acesso de `PUBLIC`, `anon` e `authenticated`, concedendo ALL somente a `service_role`. Portanto, esse finding é compatível com o desenho intencional da migration; **não criar policy de leitura pública/autenticada**.

### 2. allow_final_round_sync_phases

Arquivo local SHA `2b5b1f1ad67e374b8ed9143ec7fce47a0f95380e`. O ledger registra a mesma migration com version 8 segundos anterior ao timestamp do arquivo.

O CHECK remoto `tournament_sync_state_last_sync_phase_check` aceita exatamente:
`NONE`, `SYNC_1`, `SYNC_2`, `FINAL_PENDING`, `FINAL_SYNC_1`, `FINAL_SYNC_2`.
Compatibilidade de efeito confirmada. Não há motivo para executar novamente o DROP/ADD constraint.

### 3. season_history_foundation

Arquivo local SHA `a4306dc8327cdac8bd956903ccb1b572c812bab5`. O ledger usa version posterior e nome igual.

As quatro tabelas da fundação existem. A comparação anterior e as consultas atuais confirmam colunas, estados, unicidades, policies de leitura/admin e grants read-only para authenticated, com ALL para service_role. O índice único remoto `(archive_id, tournament_slug)` e as policies de leitura de archives publicados/admin correspondem ao desenho do arquivo.

A fundação não deve ser reaplicada: além do risco de colisões/alterações em policies e constraints, a tabela já contém o arquivo 2026 validado.

### 4. archive_season_history_rpc

Arquivo local SHA `21a63a8fb07d195c7a0d3e85d18cda16e4faab19`. O ledger registra a migration com version de 2026-12-04.

A definição remota de `public.archive_season_history(jsonb)` foi comparada ao arquivo local e corresponde, inclusive:
- `SECURITY DEFINER`, `SET search_path TO ''`;
- validação `auth.uid() IS NOT NULL` e `public.is_admin(auth.uid())`;
- validação de temporada finalizada, classificação, pódios e payload;
- inserção atômica das tabelas de arquivo e evento;
- tratamento de `unique_violation`;
- execução concedida a authenticated e revogada de PUBLIC/anon.

O Advisor também sinaliza essa função por ser SECURITY DEFINER executável por authenticated. Nesse caso, o corpo contém validação explícita de identidade e de papel administrativo antes das gravações. O finding exige revisão consciente, mas não demonstra ausência de autorização.

### Conclusão das quatro divergências

Os quatro registros do ledger correspondem aos quatro arquivos pelo nome e pelos efeitos atuais observados. As divergências são exclusivamente nos timestamps/versions. A evidência é forte de equivalência do estado remoto, mas não prova por si só qual mecanismo implantou cada migration nem autoriza reescrever o ledger.

**Recomendação:** manter os registros remotos como estão e não executar `migration repair` nem `db push` para “corrigir” os timestamps. Guardar a equivalência documentada e fazer qualquer futura reconciliação do histórico em procedimento separado, após confirmar o estado completo do ledger e a convenção adotada pelo projeto.

## Atualização do status da auditoria

- Grupo A (20 migrations estruturais/segurança): revisado por cadeia e comparado ao estado remoto.
- Grupo B (4 alterações de dados não verificáveis): mantido como não reaplicável.
- Grupo C (6 reparos de cache 2026): revisado individualmente; não reaplicar.
- Par temporário de exportação Auth: função ausente no estado remoto, como esperado.
- Quatro divergências de timestamp: equivalência de efeitos confirmada; não reparar ledger automaticamente.
- Segurança RPC: risco em `redeem_invite_code` documentado; correção SQL + Edge Function ainda não implementada.
- Nenhuma alteração em produção foi realizada durante essas etapas.


## Correção preparada para RPCs de autorização (oitava etapa)

Data: 2026-12-06. A correção foi preparada somente na branch `feature/historical-league-records`, sem aplicar SQL ao projeto remoto.

### Resgate de convites

Arquivos:
- `supabase/drafts/redeem_invite_code_identity_guard.sql`
- `supabase/tests/redeem_invite_code_identity_guard.sql`
- `supabase/functions/invite-codes/index.ts`

Mudanças preparadas:
- A função `public.redeem_invite_code(text,uuid)` agora rejeita a operação se `auth.uid()` for NULL ou se `p_user_id` for diferente de `auth.uid()`. A validação ocorre antes de consultar/travar/consumir o código.
- A função continua `SECURITY DEFINER`, necessário para executar as gravações protegidas, mas usa `search_path = ''` e referências qualificadas.
- EXECUTE é revogado de PUBLIC, anon e service_role; concedido a authenticated.
- A Edge Function continua verificando o JWT e obtendo o UUID por `getClaims`, mas a chamada RPC de resgate agora usa cliente request-scoped com a chave pública e o mesmo header Authorization do usuário.
- As operações administrativas de gerar e listar convites continuam usando service_role, sem alteração no seu comportamento.
- A Edge Function trata a rejeição de identidade como HTTP 403.

Testes PostgreSQL isolados cobrem:
- tentativa de resgate de usuário A para UUID de B, sem consumir o código nem criar equipe para B;
- resgate válido de A para A, incluindo o vínculo de equipe e `used_by`;
- usuário que já possui equipe não consome outro convite;
- código expirado, inexistente e já utilizado;
- chamada sem identidade autenticada.

### Helpers de autorização

Arquivos:
- `supabase/drafts/authorization_helper_identity_guards.sql`
- `supabase/tests/authorization_helper_identity_guards.sql`

A inspeção das policies confirmou que `has_role`, `is_admin` e `is_staff` são dependências de várias policies RLS em `public` e `storage`, além de chamadas internas em `archive_season_history` e no trigger `prevent_profile_financial_self_update`. Por isso, não foram movidas para schema privado nem tiveram EXECUTE removido de authenticated.

A correção proposta mantém as assinaturas e os grants necessários, mas cada helper retorna false quando o UUID recebido não corresponde a `auth.uid()`. Também usa `search_path = ''` e referências qualificadas. Isso preserva as policies que passam `auth.uid()`, mas impede a consulta direta do papel de UUIDs arbitrários.

Os testes isolados verificam:
- admin continua reconhecido como admin/staff;
- moderator continua reconhecido como staff/moderator;
- usuário não consegue consultar os papéis de outro UUID;
- chamadas sem UID autenticado retornam false;
- anon não pode executar os helpers e authenticated mantém EXECUTE para uso pelas policies.

### CI e limites

- Workflow run **47673765646**: os testes de resgate passaram após correção da ordem dos cenários no teste (a primeira execução revelou que o bloqueio de usuário com equipes ocorre antes da validação de código expirado; a ordem foi ajustada para testar cada regra isoladamente).
- Workflow run **47673860540**: job PostgreSQL terminou **success**, incluindo a fundação/importação histórica, teste de resgate e teste dos helpers de autorização.
- No momento da atualização deste documento, o job de testes/build frontend ainda estava em execução; seu resultado deve ser conferido antes de considerar o CI completo.
- A validação cobre PostgreSQL isolado e type-check da Edge Function. Ainda não foi executado teste de integração com JWT real contra ambiente Supabase separado.
- Nenhum SQL foi executado no Supabase de produção; nenhum grant/policy/função/conta/convite foi alterado remotamente; nenhuma Edge Function foi implantada.
- Os dois SQLs continuam em `supabase/drafts`, não em `supabase/migrations`. A migration oficial só deve ser criada com `supabase migration new` em ambiente com CLI disponível, depois de revisar o estado final do CI e o plano de reconciliação do ledger.


## Integração real de Auth JWT — validada em Supabase local isolado

Data: 2026-12-06. Workflow run **47677228201** (run #437) terminou **success** nos três jobs: frontend/type-check, PostgreSQL integration e Supabase Auth integration.

O novo teste `supabase/tests/invite-codes-local-auth.integration.sh`:
- cria uma instância Supabase local descartável com CLI e Docker, sem linkar projeto remoto;
- aplica somente schema mínimo de teste e a versão endurecida da RPC;
- registra duas contas de teste pelo serviço Auth local e recebe access tokens reais assinados pelo Auth;
- com JWT de A, chama diretamente a RPC pelo PostgREST indicando UUID de B: a API responde HTTP 403 com `INVITE_USER_ID_MISMATCH`;
- confirma que a tentativa rejeitada não consumiu o convite;
- chama a Edge Function real `invite-codes?action=redeem` com o JWT de A;
- confirma sucesso e consulta diretamente o banco para verificar `used_by = A`, uma equipe vinculada a A e nenhuma equipe vinculada a B;
- encerra e remove a instância local ao final.

Resultado explícito do teste: **Local Supabase Auth + Edge Function + JWT-bound RPC integration: PASS**.

A primeira execução desse teste identificou um problema de compatibilidade no modo de exportação de variáveis do CLI atual; o script foi ajustado para ler `supabase status --output-format json`. A execução seguinte passou. O teste também espera uma resposta da função (HTTP 500 para ação desconhecida) antes de enviar a requisição de resgate, evitando confundir um 502 do gateway com a função pronta.

O commit seguinte acrescentou a chave pública no probe de prontidão. O workflow correspondente está em execução no momento desta atualização; a validação integral já foi aprovada no run #437 antes desse ajuste pequeno no probe.

**Limites:** tudo ocorreu em stack local descartável com contas de teste. Nenhuma credencial real foi usada, nenhuma conta ou convite de produção foi alterado e nenhuma Edge Function foi implantada.


## Revalidação do ledger e plano de reconciliação — 2026-12-06, 17:18 BRT

Foi feita uma nova leitura do projeto e do repositório antes de decidir qualquer alteração.

### Estado atual confirmado

- Projeto Supabase `qibuwyrzeqazafknkiqm`: `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.
- Ledger remoto continua com **8 registros**, exatamente:
  - `20260827184155`
  - `20261107154400`
  - `20261203214952`
  - `20261204004031`
  - `20261204004051`
  - `20261204114211`
  - `20261204141324`
  - `20261204141346`
- Diretório `supabase/migrations` da branch `main`: **40 arquivos**.
- PR #46 permanece aberta, Draft, não merged.
- Nenhuma alteração foi feita no banco remoto durante esta revalidação.

A nova consulta confirma que a fotografia do ledger descrita nas seções anteriores permanece atual: quatro versões coincidem exatamente, quatro têm mesmo nome lógico mas versão diferente e 32 arquivos locais não têm correspondência de versão no ledger.

### Plano seguro — não reparar o ledger agora

A documentação oficial atual do Supabase explica que `migration repair` altera somente a tabela de histórico e não executa/reverte o SQL. Por isso, só deve ser usada quando há evidência suficiente de que o efeito completo da migration já está presente. A mesma documentação orienta comparar `supabase migration list --remote` e usar `db pull --remote` para capturar o estado remoto quando há mudanças fora do fluxo versionado.

Neste projeto, **não é seguro marcar os 32 arquivos como aplicados em lote**: há migrations com operações de dados, exclusões e correções de cache histórico. Também não é seguro executar `db push`, pois ele tentaria aplicar arquivos ausentes do ledger em ordem de timestamp, inclusive SQL que pode conflitar com objetos existentes ou reescrever cache de 2026.

#### Etapa 1 — preservar e alinhar os quatro timestamps divergentes

As quatro migrations divergentes têm efeitos remotos correspondentes, mas as versões locais não são iguais às versões registradas no banco. A solução preferida para avaliação é alinhar os nomes/versões locais às versões efetivamente registradas, preservando o SQL byte a byte, após confirmar que:
- cada versão remota representa exatamente o arquivo local correspondente;
- não há colisão com outro arquivo local;
- não existe diferença de conteúdo entre a migration originalmente executada e o arquivo versionado.

Nenhum rename foi feito nesta etapa. O alinhamento precisa ser revisado como alteração Git isolada, sem tocar no ledger remoto.

#### Etapa 2 — não reexecutar migrations históricas perigosas

Os quatro arquivos de operações de dados, seis reparos do cache da Série A 2026 e duas migrations temporárias de exportação Auth permanecem excluídos de qualquer tentativa de reexecução. Para as 20 migrations estruturais/segurança, a presença atual dos objetos é evidência de estado, mas não prova suficiente de execução individual; a cadeia de dependências e possíveis substituições deve ser mantida documentada.

#### Etapa 3 — reconstruir uma base versionada sem falsificar o histórico

A alternativa tecnicamente mais limpa, caso a reconciliação individual não seja demonstrável, é preparar um **baseline/snapshot do schema remoto atual** em ambiente local e validar que ele recria a estrutura sem depender das migrations antigas. O histórico antigo deve permanecer preservado no Git (em diretório de arquivo separado, se necessário), mas fora da sequência ativa que o CLI aplica. Essa estratégia exige:
- dump de schema atual com CLI v3 e revisão manual;
- teste de bootstrap em banco local vazio;
- confirmação de inclusão de policies, triggers, grants, extensões e objetos relevantes;
- tratamento explícito dos oito registros históricos que já estão no ledger;
- baseline com versão posterior à última versão remota, registrada como aplicada somente depois de comprovar que representa exatamente o estado remoto;
- nenhum seed ou dump de dados de produção aplicado no ambiente de teste.

Essa estratégia é uma proposta, não uma operação iniciada. Não foi criada migration baseline, não foram movidos arquivos e nenhum registro foi reparado.

#### Etapa 4 — nova fundação histórica e segurança

Somente após resolver a estratégia de baseline/reconciliação:
- criar migration oficial usando `supabase migration new` no ambiente Windows do usuário (CLI disponível lá);
- incorporar a fundação histórica e os dois hardenings RPC, após revisão integrada;
- testar tudo em PostgreSQL local vazio e na integração Auth local;
- executar diff/advisors e revisar RLS/grants;
- preparar uma sequência de implantação separada para schema, importação 2018–2025 e Edge Function;
- pedir autorização específica antes de qualquer execução remota, merge ou deploy.

### Observação de versão do CLI

O CLI disponível no computador do usuário foi identificado anteriormente como **3.5.0**. A documentação oficial de migração para CLI v3, atualizada em 20/11/2026, confirma que comandos de banco usam alvo local por padrão e exigem `--remote` para o projeto hospedado; alterações remotas também exigem confirmação. Para qualquer execução futura, usar `supabase migration list --remote` e nunca depender de flags antigas `--linked`/ `--project-ref`. Não executar `db push` até a reconciliação estar aprovada.

### CI após os últimos ajustes do teste JWT

- Workflow run **47677377685 (#438)**: os três jobs terminaram **success**.
- Workflow run **47677448287 (#439)**: os três jobs terminaram **success**.
- Portanto, a branch atual foi validada após o ajuste do probe de prontidão da Edge Function.
- A integração JWT real segue aprovada em stack local descartável; nenhum teste conectou ao banco de produção.

### Estado final desta etapa

- Ledger remoto lido novamente: 8 registros, sem alteração.
- Migrations locais: 40 arquivos, sem alteração.
- Não executados: `migration repair`, `db push`, `db pull`, `apply_migration`, deploy de Edge Function ou merge.
- Não alterados: dados, schema, cache, convites e arquivo 2026 de produção.
- Próxima ação técnica segura: preparar e revisar a estratégia de baseline/reconciliação em uma branch isolada, sem executar operações remotas.


### Revalidação adicional — 06/12/2026, 17:33 UTC

#### Inventário remoto do catálogo público

Consulta somente de leitura ao projeto `qibuwyrzeqazafknkiqm` confirmou:
- 21 tabelas públicas, todas com RLS habilitado;
- 1 view pública (`public_profiles`);
- 9 funções públicas;
- 3 triggers públicos;
- 43 policies RLS;
- 45 índices e 74 constraints;
- 5 enums públicos (`app_role`, `player_position`, `round_status`, `tournament_status`, `tournament_type`);
- 11 schemas não internos no banco (incluindo `auth`, `storage`, `realtime`, `vault`, `cron`, `net`, `extensions` e `supabase_migrations`).

A contagem de funções corresponde às nove assinaturas presentes no dump de schema fornecido: `archive_season_history`, `get_or_create_season_announcement`, `handle_new_user`, `has_role`, `is_admin`, `is_staff`, `prevent_profile_financial_self_update`, `redeem_invite_code` e `update_updated_at_column`. O inventário remoto reforça que o dump compartilhado cobre o schema público, não um backup completo de todos os schemas gerenciados.

#### Atenção: engine de diff configurada

A leitura de `supabase/config.toml` na branch atual mostrou que **não existe seção `[experimental.pgdelta]`**. Pela documentação oficial atual do Supabase, a ausência dessa configuração significa que o projeto continua usando o engine legado `migra`.

Consequência: **não executar `supabase db pull --declarative --remote` nem `supabase db schema declarative generate` com a configuração atual**. A documentação alerta que `db pull --declarative` não deve ser usado com o engine legado: ele pode escrever uma árvore declarativa incompatível com o fluxo subsequente de `db diff`. Nenhuma configuração foi alterada para habilitar pg-delta; a troca de engine exige plano próprio, branch isolada e catch-up migration, não deve ser feita incidentalmente durante esta reconciliação.

O próximo passo local é apenas inspecionar a ajuda dos comandos da CLI 3.5.0 e as opções de `db dump`, sem executar pull, push, repair, reset ou alteração de configuração. A escolha do método de snapshot será feita depois de confirmar as opções reais da versão instalada e a cobertura de schemas/objetos.

#### CI da correção da identidade das equipes

- Commit atual da correção: `b762fdef59feed3d8709e338e3946856213373a0`.
- Workflow run **47679428379 (#441)**: os três jobs (`supabase-auth-integration`, `test` e `postgres-integration`) terminaram **success**.
- O teste PostgreSQL da fundação histórica passou incluindo a nova validação que rejeita equipes sem ID Cartola e sem `source_key`.
- Status Vercel do commit também está **success**.

#### Estado após esta revalidação

- PR #46 continua open, Draft e não merged.
- Ledger remoto continua com as mesmas 8 versões.
- Nenhuma migration, configuração, schema ou dado foi alterado no Supabase remoto.
- Não foi executado `db pull`, `db dump`, `db push`, `migration repair`, `db reset` ou deploy.
- O snapshot/baseline ainda não foi criado.
