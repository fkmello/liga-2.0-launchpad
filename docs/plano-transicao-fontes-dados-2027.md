# Plano técnico de transição de fontes de dados — temporada 2027

**Projeto:** Liga Jacarandás  
**Revisão do código:** 23/12/2026  
**Base analisada:** `main`, commit `ba9c4a483391286737e6bd0e60c3fddcf2a62cce`  
**Status:** diagnóstico e planejamento; nenhuma alteração funcional, migration, sincronização ou publicação foi realizada nesta etapa.

## 1. Objetivo e premissas

O Cartola Oficial foi encerrado para 2027, segundo a informação recebida do responsável pela Liga. A Liga Jacarandás utiliza hoje APIs do Cartola para obter dados de equipes, escalações, pontuações, partidas e status do mercado. A nova plataforma Parciais Catimba ainda não teve seus endpoints e contratos de dados disponibilizados/validados nesta análise.

O objetivo é preparar a transição sem presumir como será a API nova e sem comprometer:
- o histórico da Liga (2018–2026);
- os nomes históricos das equipes e técnicos;
- os IDs Cartola antigos usados para referência histórica e escudos;
- as regras, torneios, classificações, pódios e dados administrativos;
- a operação atual da aplicação enquanto a temporada 2026 estiver sendo encerrada/consultada.

**Decisão recomendada:** não trocar URLs nem alterar produção agora. Primeiro obter e documentar o contrato real da nova fonte; em paralelo, preparar uma camada de integração independente do fornecedor e manter a planilha como alternativa possível.

## 2. Diagnóstico executivo

A arquitetura já possui uma separação útil entre coleta, normalização, cache e apresentação, principalmente no pipeline de torneios. Isso reduz o risco de reconstruir telas e regras.

Entretanto, a dependência Cartola não está concentrada em um único lugar. Há pelo menos três trilhas distintas:

1. **Torneios sincronizados pelo pipeline:** usam adapters, registry, status providers e cache normalizado.
2. **Liga Clássica:** possui uma Edge Function própria com URLs e formato de resposta Cartola diretamente codificados.
3. **Dados ao vivo do time e parciais:** a Edge Function `cartola` traduz respostas Cartola para o formato consumido pelo frontend; a lógica interna conhece estruturas específicas do Cartola.

Também há referências Cartola em rotinas de planilha, sobretudo para recuperar escudos por ID. Essas referências visuais não devem ser confundidas com a fonte de pontuação de 2027.

**Conclusão:** a mudança é viável sem reconstruir o aplicativo, mas não é apenas substituir um endpoint. Será necessário implementar e testar adaptadores para os diferentes contratos de dados.

## 3. Mapa dos pontos de dependência

| Área | Arquivos / componentes identificados | Dependência atual | Impacto esperado |
|---|---|---|---|
| Cliente de equipe e status | `supabase/functions/_shared/providers/cartola-brasileirao/api-client.ts` | Base `api.cartola.globo.com`; `/time/id/{id}`, `/time/id/{id}/{rodada}`, `/mercado/status` | Alta para sincronização de torneios |
| Adaptadores de torneios | `_shared/providers/cartola-brasileirao/adapter.ts`, adapters de Série B/C, Copa do Brasil, Libertadores e Sul-Americana | Normalizam times, rodadas, resultados e pontuações a partir do formato Cartola | Média/alta; estrutura reaproveitável |
| Copa do Mundo | `_shared/providers/cartola-copa/api-client.ts`, `_shared/providers/cartola-copa/adapter.ts` | Base `api.copa.cartola.globo.com` | Depende do escopo da competição em 2027; não alterar sem decisão específica |
| Registro de torneios | `supabase/functions/_shared/tournament/registry.ts` | Todas as definições atuais listadas usam `activeSync: 'api'` e adapters Cartola; cron usa status provider Cartola | Alta para ativar novo provedor ou planilha |
| Status do mercado para cron | `supabase/functions/_shared/tournament/statusProviders.ts` | Provedores `cartola` e `cartola_copa`, com URL e formato Cartola | Alta; precisa de status equivalente ou regra alternativa |
| Sincronização de torneios | `supabase/functions/sync-tournament-api/index.ts`, `tournament-cron-dispatcher/index.ts` | O registry escolhe adapters e status provider; dados persistidos em `sheets_cache` | Média/alta; orquestração e cache podem ser preservados |
| Liga Clássica | `supabase/functions/sync-classic-league/index.ts` | Constante `API` Cartola; `/mercado/status`; `/time/id/{id}/{rodada}`; campo `pontos_campeonato` | Muito alta; fluxo independente precisa de novo adapter |
| Dados de time / escalação / parciais | `supabase/functions/cartola/index.ts` | Bases Cartola; `/time/id`, `/mercado/status`, `/atletas/pontuados`, `/partidas`; estruturas específicas de atletas e partidas | Muito alta para experiência ao vivo |
| Hooks de frontend | `src/config/cartolaEndpoint.ts`, `src/hooks/useCartolaTeam.ts`, `src/hooks/usePartialScores.ts` | Chamam a Edge Function `cartola` e consomem o contrato de resposta dela | Média; preferível manter o contrato interno estável |
| Dados auxiliares de planilha | `supabase/functions/sync-sheets/index.ts`, `google-sheets/index.ts`, `src/hooks/useGoogleSheets.ts`, `src/lib/sheetsCache.ts` | Google Sheets; alguns caminhos consultam Cartola apenas para escudos | Baixa/média para a fonte de pontuação; atenção aos IDs Cartola |
| Cache e normalização de torneios | `_shared/cache/sheetsCacheRepository.ts`, `_shared/sync/pipeline/*`, `src/hooks/useTournamentPayload.ts` | Contrato normalizado e cacheados em Supabase | Ponto forte: deve ser preservado |

### Observações específicas

- O arquivo `src/config/tournamentApiMap.ts` centraliza a escolha de base/torneio usada pelo frontend, mas não elimina as URLs Cartola existentes nas Edge Functions.
- `src/config/cartolaEndpoint.ts` centraliza a URL da Edge Function interna, não a URL upstream do fornecedor.
- O registry de torneios aceita `activeSync: 'sheet' | 'api' | 'hybrid'`, e os tipos de adapters distinguem `source_type: 'sheet' | 'api' | 'manual'`. Essa flexibilidade é útil, mas as definições atualmente registradas usam adapters de API Cartola. Não foi identificado, nesta revisão, um adapter genérico de planilha plugado no registry para substituir todos os torneios automaticamente.
- `sync-sheets` ainda consulta Cartola para obter escudos em alguns fluxos. Isso é uma dependência visual/auxiliar e pode ser removida ou substituída por escudos já armazenados, sem que isso determine a fonte das pontuações.
- O contrato atual de equipes usa `id_cartola` em diversos pontos. A nova plataforma pode usar identificadores diferentes; não se deve assumir que IDs antigos e novos serão iguais.

## 4. Dados que a nova fonte precisará fornecer

A lista abaixo é um contrato de necessidades da Liga, não uma afirmação de que a Parciais Catimba já oferece esses campos.

### 4.1 Necessidades essenciais

| Dado | Uso na Liga | Observações para validar |
|---|---|---|
| ID estável da equipe na nova plataforma | Relacionar equipe, técnico, escalação e pontuação | Pode ser diferente do ID Cartola; armazenar separado |
| Nome da equipe e nome do técnico | Exibição e administração | Definir se nomes podem mudar durante a temporada |
| Escudo/avatar e URL | Identidade visual | Definir formato, estabilidade e política de cache |
| Rodada atual e estado do mercado | Controle de rodada, janelas e cron | Precisamos conhecer todos os estados e suas transições |
| Pontuação acumulada por equipe | Classificação geral e Liga Clássica | Confirmar precisão, arredondamento e momento de atualização |
| Pontuação da equipe por rodada | Snapshots, comparações, turnos e períodos | Confirmar se é dado final ou parcial |
| Escalação da equipe | Tela de time e análises | Titulares, reservas, capitão, posições e atletas |
| Pontuação parcial dos atletas/equipe | Acompanhamento ao vivo e confrontos | Frequência de atualização, substituições e pontuação ao vivo |
| Partidas, clubes e horários | Status de jogos e cálculo de parciais | Fuso horário, estados de jogo e adiamentos |
| Atletas pontuados e identificadores | Cálculo/indicação de atletas que pontuaram | IDs estáveis e regras de pontuação |

### 4.2 Dados importantes para validar

- Pontuação definitiva após o fechamento da rodada e possibilidade de retificação posterior.
- Histórico consultável de rodadas anteriores.
- Paginação, limites de requisição, autenticação, rate limits e política de uso.
- CORS e possibilidade de chamada apenas pelo backend (preferível).
- Disponibilidade, SLA, erros HTTP e comportamento durante instabilidade.
- Identificadores e campos que representam status de mercado, partidas e escalações.
- Se a API cobre somente o fantasy principal ou também competições/telas auxiliares.
- Se há endpoints documentados oficialmente e autorização para uso automatizado.

## 5. Estratégia de arquitetura recomendada

### 5.1 Criar uma camada de fornecedor

A aplicação deve consumir contratos internos neutros, sem espalhar nomes ou estruturas do fornecedor pelas telas.

Conceito proposto (não implementado nesta etapa):

- `FantasyProvider`: contrato comum para consultar status, equipes, pontuação por rodada, escalação, parciais, atletas e partidas.
- `ParciaisCatimbaProvider`: implementação baseada exclusivamente na documentação/contratos reais publicados.
- `CartolaLegacyProvider`: adaptador histórico, mantido apenas enquanto for necessário consultar dados antigos ou para compatibilidade de temporadas encerradas.
- `GoogleSheetsProvider`: fonte alternativa para os dados que possam ser alimentados por planilha.
- Normalizadores convertem a resposta de cada fonte para os tipos internos já usados pelas telas e pelo pipeline.

Não é necessário criar todos esses módulos de uma vez. A prioridade é isolar primeiro as dependências da Liga Clássica e da Edge Function `cartola`, sem alterar a semântica do aplicativo.

### 5.2 Separar identidade interna de identificador externo

Não reutilizar o campo `id_cartola` como se fosse o ID universal da equipe.

Recomendação:
- preservar `id_cartola` para histórico e referência antiga;
- criar/usar um identificador interno estável da equipe na Liga;
- guardar o ID do novo fornecedor em campo próprio, associado ao fornecedor e temporada;
- permitir que uma mesma equipe interna tenha IDs externos diferentes em fornecedores/temporadas diferentes;
- manter os nomes históricos de 2018–2025 exatamente como registrados, e não reescrevê-los com nomes retornados por uma API atual.

A escolha de alteração de schema só deve ocorrer depois de revisar o modelo atual de equipes e relacionamentos, com backup e migration revisada.

### 5.3 Manter o contrato interno das telas

O frontend deve continuar chamando funções internas do Supabase e recebendo os tipos que já conhece. O fornecedor novo deve ser traduzido no backend.

Isso reduz:
- dependência do frontend de endpoints externos;
- exposição de credenciais ou tokens;
- alterações em várias telas quando a API mudar;
- risco de diferenças de payload chegarem diretamente aos componentes.

### 5.4 Tratar status do mercado como um contrato separado

Não presumir que o novo fantasy usará os mesmos números/estados do Cartola. Criar um mapeamento explícito para estados internos (por exemplo: fechado, aberto, em andamento, encerrado), somente depois de conhecer os estados reais do novo jogo.

O cron deve depender do status normalizado, não de códigos numéricos específicos do fornecedor.

## 6. Plano B: Google Sheets

A integração com Google Sheets e a infraestrutura de cache já existem, mas isso não significa que todas as telas e sincronizações da Liga Clássica possam ser alimentadas por planilha sem trabalho adicional.

Se for necessário usar planilhas:
1. Definir abas/colunas padronizadas para cadastro, status, pontuação acumulada, pontuação por rodada e, se possível, dados ao vivo.
2. Definir quem atualiza os dados e com qual frequência.
3. Criar validação de integridade: total esperado de equipes, IDs únicos, rodada correta, ausência de duplicidades e valores numéricos.
4. Importar os dados para os mesmos contratos/cache internos usados pela aplicação.
5. Não deixar o frontend depender diretamente de uma estrutura de planilha.
6. Planejar como serão registrados horários de captura e origem dos dados para auditoria.
7. Manter a planilha como fallback manual quando a API estiver indisponível, se isso for operacionalmente viável.

A planilha pode ser fonte principal, complementar ou contingencial. Essa decisão depende do que a API nova oferecer e da capacidade de atualização manual.

## 7. Riscos e cuidados

| Risco | Mitigação proposta |
|---|---|
| IDs do novo fantasy diferentes dos IDs Cartola | Mapeamento por equipe interna; nunca sobrescrever IDs históricos |
| Campos ou semântica diferentes | Normalização e testes com payloads reais |
| Status do mercado incompatível | Mapeamento explícito de estados e testes do cron |
| Pontuação parcial confundida com pontuação final | Distinguir claramente parcial/final e horário da captura |
| API não fornecer histórico | Armazenar snapshots próprios a partir do início de 2027 |
| API instável ou com limites | Retry controlado, cache, backoff e observabilidade |
| Dados incompletos causarem gravação incorreta | Validar cobertura e consistência antes de publicar snapshots |
| Planilha manual desatualizada | Carimbo de data/hora, validação e indicação da fonte |
| Escudos antigos dependerem de Cartola | Preservar imagens já armazenadas; não exigir API antiga para renderização |
| Mudança afetar histórico | Separar dados por temporada e preservar tabelas/arquivos históricos |

## 8. Roteiro de execução

### Fase 0 — agora, sem mudanças funcionais
- [x] Mapear dependências mais importantes da API Cartola no código.
- [x] Identificar a arquitetura de adapters, registry, cache e normalização.
- [x] Identificar os pontos críticos da Liga Clássica e das parciais.
- [x] Registrar a possibilidade de planilhas como alternativa.
- [ ] Obter documentação oficial ou exemplos reais da API Parciais Catimba.

### Fase 1 — quando a API for divulgada
- [ ] Guardar documentação e exemplos de resposta de cada endpoint.
- [ ] Preencher uma matriz endpoint → campo → funcionalidade da Liga.
- [ ] Confirmar autenticação, limites, paginação, CORS, frequência e permissões.
- [ ] Identificar os IDs de equipes e atletas e planejar o mapeamento.
- [ ] Decidir quais recursos serão API, planilha ou entrada administrativa.

### Fase 2 — implementação isolada
- [ ] Definir interfaces e tipos internos neutros.
- [ ] Criar adaptador do novo fornecedor sem alterar o fluxo 2026.
- [ ] Criar testes unitários com payloads reais anonimizados.
- [ ] Implementar/ajustar status provider.
- [ ] Adaptar Liga Clássica e snapshots.
- [ ] Adaptar dados de time, escalação e parciais.
- [ ] Implementar fallback por planilha onde necessário.

### Fase 3 — validação antes da ativação
- [ ] Comparar manualmente equipes e pontuações com a fonte oficial.
- [ ] Testar rodada aberta, em andamento, encerrada e retificada.
- [ ] Testar equipes sem escalação, sem pontuação e com ID inválido.
- [ ] Testar duplicidade, ausência de dados e indisponibilidade da API.
- [ ] Validar os 60 participantes da Liga Clássica (ou o total vigente em 2027).
- [ ] Conferir classificações, turnos, mensais, confrontos e pódios.
- [ ] Executar em ambiente isolado/shadow antes de qualquer ativação em produção.

### Fase 4 — ativação controlada
- [ ] Backup antes de qualquer migration ou alteração de dados.
- [ ] Aprovação explícita antes de merge, migration ou deploy em produção.
- [ ] Ativar a fonte 2027 sem alterar temporadas históricas.
- [ ] Monitorar sincronizações e manter plano de rollback.

## 9. Checklist para analisar a API nova

Quando recebermos os endpoints, preencher:

| Pergunta | Resposta / evidência |
|---|---|
| Existe documentação pública oficial? | Pendente |
| A API exige autenticação? | Pendente |
| Como consultar o status do mercado? | Pendente |
| Como obter a lista de equipes e IDs? | Pendente |
| Como consultar pontuação acumulada? | Pendente |
| Como consultar pontuação por rodada? | Pendente |
| Como consultar escalação e reservas? | Pendente |
| Como consultar parciais ao vivo? | Pendente |
| Como consultar partidas e status dos jogos? | Pendente |
| Existe histórico de rodadas? | Pendente |
| Quais são os limites de requisição? | Pendente |
| Os dados podem ser usados por integrações de terceiros? | Pendente |

## 10. Arquivos principais para a próxima etapa

- `supabase/functions/cartola/index.ts` — camada interna de time, escalação, status e parciais.
- `supabase/functions/sync-classic-league/index.ts` — captura de pontuação da Liga Clássica e snapshots.
- `supabase/functions/_shared/providers/cartola-brasileirao/api-client.ts` — cliente Cartola compartilhado.
- `supabase/functions/_shared/providers/cartola-brasileirao/adapter.ts` — normalização para torneios.
- `supabase/functions/_shared/tournament/registry.ts` — seleção de adapters e status provider.
- `supabase/functions/_shared/tournament/statusProviders.ts` — status para cron.
- `supabase/functions/sync-tournament-api/index.ts` — sincronização e persistência no cache.
- `supabase/functions/sync-sheets/index.ts` e `google-sheets/index.ts` — caminho alternativo por planilha.
- `src/hooks/useCartolaTeam.ts`, `usePartialScores.ts`, `useGoogleSheets.ts`, `useTournamentPayload.ts` — contratos consumidos pelo frontend.

## 11. Limites desta revisão

Este documento foi elaborado por inspeção estática dos arquivos listados no repositório na revisão indicada. Não foram realizadas chamadas aos endpoints externos, testes de integração, testes de carga, alterações no banco, migrations, mudanças em Edge Functions, deploy ou publicação. A análise da API Parciais Catimba permanece pendente até haver documentação oficial ou exemplos autorizados de payload.

**Próxima decisão:** aguardar a divulgação dos endpoints e, assim que houver documentação ou exemplos reais, completar a matriz de compatibilidade antes de escolher a arquitetura definitiva para 2027.
