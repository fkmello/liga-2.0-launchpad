# Liga Jacarandás 2027 — Contrato das operações

> Implementação preparada na branch de desenvolvimento. Ainda não implantada no Supabase de produção.

## Isolamento e segurança

- O fluxo novo usa exclusivamente a Edge Function `manager-registration`.
- O fluxo legado `invite-codes`, `redeem_invite_code()`, `Register.tsx` e o trigger `handle_new_user()` permanecem intocados.
- A service role é usada somente no servidor; nunca é enviada ao navegador.
- As tabelas novas não são acessadas diretamente pelo frontend.
- Ações administrativas validam a sessão e o papel `admin` no servidor.
- A migration `supabase/migrations/20261211164316_jacarandas_2027_manager_registration.sql` foi aplicada ao Supabase de produção em 11/12/2026 e sua versão foi alinhada ao histórico remoto. O arquivo `docs/sql/jacarandas-2027-manager-registration-schema-draft.sql` permanece como referência de revisão.
- Em 10/12/2026 foi feita conferência remota somente de leitura: `user_teams` contém `user_id`, `id_cartola`, `team_name`, `serie` e `league`; seu índice único `(user_id, id_cartola, league)` corresponde exatamente ao alvo do `ON CONFLICT` do resgate. As colunas obrigatórias `profiles.team_name` e `profiles.cartoleiro_name` também são atualizadas pela RPC.

## Edge Function `manager-registration`

### Ações administrativas — exigem autenticação e papel admin

- `GET?action=accounts`: lista contas Auth disponíveis para associação, com paginação; contas já ligadas a outro técnico não são oferecidas.
- `GET?action=list`: lista técnicos, inscrições, equipes e histórico de convites, com paginação.
- `POST?action=create`: cria técnico, inscrição sazonal, equipes e primeiro convite em uma transação.
- `POST?action=renew`: emite novo código para inscrição ainda pendente e sem resgate; invalida o código anterior.
- `POST?action=revoke`: revoga convite ainda não utilizado.

O código bruto é devolvido ao administrador somente na criação ou renovação. O banco armazena apenas o hash SHA-256.

### Ações do participante

- `POST?action=validate`: endpoint público; normaliza e valida o código. Responde somente se está válido, sem revelar identidade, e-mail, equipes ou conta associada.
- `POST?action=redeem`: exige sessão autenticada; revalida o convite e conclui o vínculo em uma transação.

A validação e o resgate usam rate limit persistente por HMAC. O IP bruto não é armazenado. No resgate, o limite considera também a identidade autenticada.

## Regras de cadastro

- Um técnico pode ter uma ou várias equipes.
- Cada equipe informa nome, ID Cartola externo e série A/B/C.
- A série é preservada no snapshot sazonal e copiada para `user_teams.serie`.
- Todas as equipes deste fluxo usam `user_teams.league = 'brasileirao'`.
- O ID interno de `league_cartola_teams` é distinto do identificador externo `cartola_team_id`.
- Um ID Cartola não pode ser cadastrado para outro técnico nem transferido para outra conta.
- A verificação de titularidade é feita antes da gravação. Uma condição de corrida extremamente rara com um fluxo legado foi avaliada e aceita como risco residual; não será criada restrição global nem alterada a tabela legada `user_teams`.
- Se a equipe já estiver vinculada à mesma conta, o resgate atualiza a linha existente sem duplicá-la.
- O resgate atualiza o perfil com o nome do técnico e o nome da primeira equipe.
- O convite é de uso único; resgates concorrentes ou repetidos são bloqueados.

## Renovação e estados do convite

A renovação só é permitida enquanto a inscrição estiver pendente e nenhum convite tiver sido utilizado. O código anterior é marcado como substituído e permanece no histórico. Uma inscrição resgatada não pode receber novo convite.

O estado exibido é derivado dos campos do convite, nesta ordem: utilizado, revogado, substituído, expirado e aguardando.

## Autenticação e confirmação de e-mail

A tela `/join-2027` permite validar o código, entrar com conta existente ou criar conta. No cadastro novo, o participante informa o e-mail duas vezes; a aplicação valida o formato e compara os dois campos antes de chamar `signUp`. O código pendente é mantido temporariamente no `localStorage` do navegador para concluir o resgate após a autenticação.

**Configuração conferida manualmente no Dashboard em 09/12/2026, conforme informação do administrador do projeto:**
- `Confirm email`: OFF.
- `Allow new users to sign up`: ON.

Com a confirmação desligada, o fluxo espera que `signUp` retorne uma sessão e que o componente global conclua o resgate automaticamente. A confirmação dupla reduz erros de digitação, mas não comprova a titularidade do endereço: o Supabase considera confirmado o e-mail informado sem verificar acesso à caixa postal.

A configuração foi conferida pelo administrador. Em 10/12/2026, o CI executou teste isolado do Auth local: `signUp` retornou sessão, `getUser` confirmou a conta e `signInWithPassword` funcionou. O teste integrado também confirmou que o trigger cria o perfil necessário antes do resgate. Isso valida o ambiente local descartável; não altera nem comprova por si só a configuração remota de produção. A ausência de sessão após `signUp` deve ser tratada como falha de configuração ou de fluxo, e não como cadastro concluído.

### Cobertura ponta a ponta de ciclo de vida dos convites

O teste `scripts/test-manager-registration-e2e.mjs`, executado com Supabase local descartável e runtime real da Edge Function, cobre também:

- Técnico associado previamente a uma conta: uma conta diferente recebe HTTP 403; o convite permanece disponível e nenhuma equipe é vinculada à conta errada. A conta correta consegue resgatar normalmente.
- Renovação: novo código é válido, código anterior deixa de ser válido e ambos os registros permanecem no histórico, com o anterior marcado como substituído.
- Revogação: código revogado deixa de ser válido e o registro fica marcado como revogado, sem ser marcado como utilizado.

CI aprovado no commit `1b473413366cef546d1477bbecd51bae1bed887f`, execução [#48687977189](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48687977189), com sucesso nos três jobs: `test`, `postgres-integration` e `supabase-auth-e2e`. A cobertura usa ambiente local descartável; não representa teste contra Auth ou dados de produção.

### Cobertura ponta a ponta de resgates concorrentes

O mesmo script `scripts/test-manager-registration-e2e.mjs` também executa duas chamadas de resgate simultâneas, autenticadas por contas locais distintas, para o mesmo convite. O cenário exige exatamente um resgate bem-sucedido e um rejeitado e verifica que:

- O técnico e a inscrição ficam associados à conta vencedora.
- O convite é consumido pela conta vencedora.
- As equipes são vinculadas somente à conta vencedora.
- A conta perdedora não recebe nenhuma equipe.

**Aprovado** no commit `f10c8ba660b5e7343a4b9797e69a1e2bfca2564b`, CI [#48690579565](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48690579565), com sucesso nos três jobs: `supabase-auth-e2e`, `test` e `postgres-integration`. O teste usa Supabase local descartável e não altera dados de produção.

## Testes executados na branch

- Testes unitários Deno do helper de convites e validações; verificação de tipos da Edge Function; testes unitários e build do frontend.
- Testes de integração PostgreSQL em banco descartável, incluindo criação, renovação, substituição, resgate, séries A/B/C, upsert da mesma equipe, bloqueio de transferência, revogação, rate limit e privilégios.
- Teste isolado de Supabase Auth local: `signUp` retornou sessão autenticada, `getUser` confirmou a identidade e `signInWithPassword` funcionou.
- Teste ponta a ponta com Supabase local e runtime real da Edge Function `manager-registration`: criação administrativa, validação pública, cadastro de usuário novo, resgate autenticado, sincronização do perfil, consumo do convite e vínculo das três equipes A/B/C. Log final: **PASS**.
- Teste E2E de conta existente, bloqueio de resgate por conta errada (HTTP 403), renovação, revogação e preservação do histórico dos convites.
- Teste E2E de concorrência: duas contas disputando o mesmo convite; exatamente uma vence e somente ela recebe as equipes.
- CI completo aprovado no commit `f10c8ba660b5e7343a4b9797e69a1e2bfca2564b`: [Execução #48690579565](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48690579565), com sucesso nos três jobs `supabase-auth-e2e`, `test` e `postgres-integration`.
- CI completo aprovado no commit `1b473413366cef546d1477bbecd51bae1bed887f`: [Execução #48687977189](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48687977189), com sucesso nos três jobs.
- CI completo aprovado no commit `6e8e8be9f1dff4e71bfbe7e1c42fe82db9b1ef41`:
  - [Execução #48595823315](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48595823315)
  - [Execução #48595803413](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48595803413)
  - Ambas concluíram com sucesso nos jobs `test`, `postgres-integration` e `supabase-auth-e2e`.
- A migration preparada foi conferida byte a byte contra o conteúdo SQL do rascunho, removendo somente o `BEGIN`/`COMMIT` externo e os comentários de pendências. O CI do commit `79ce85dcd43236dfe28b2e1e9307adb9c4f05bb3` passou na [execução #48582883928](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48582883928).

Os testes Auth e ponta a ponta usam exclusivamente Supabase local descartável. Eles validam o comportamento do código e das migrations no ambiente isolado, mas não substituem a revisão final do schema/configuração remota antes de implantação.

## Pendências antes de produção

1. Migration aplicada e verificada no Supabase de produção; as seis tabelas novas estão com RLS habilitado e vazias.
2. Edge Function `manager-registration` publicada e ativa (versão 1, `verify_jwt=false`; a própria função exige sessão para ações privadas e valida o papel admin).
3. Concluir o CI após o alinhamento do timestamp da migration, atualizar o estado/documentação da PR e integrar a PR `#47`.
4. Após a integração, confirmar o deployment de produção do Vercel e executar uma verificação funcional real com um cadastro controlado, sem criar dados fictícios sem autorização.
