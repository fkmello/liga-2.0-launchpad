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
