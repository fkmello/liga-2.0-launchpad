# Liga Jacarandás 2027 — Contrato das operações

> Implementação preparada na branch de desenvolvimento. Ainda não implantada no Supabase de produção.

## Isolamento e segurança

- O fluxo novo usa exclusivamente a Edge Function `manager-registration`.
- O fluxo legado `invite-codes`, `redeem_invite_code()`, `Register.tsx` e o trigger `handle_new_user()` permanecem intocados.
- A service role é usada somente no servidor; nunca é enviada ao navegador.
- As tabelas novas não são acessadas diretamente pelo frontend.
- Ações administrativas validam a sessão e o papel `admin` no servidor.
- O SQL em `docs/sql/jacarandas-2027-manager-registration-schema-draft.sql` continua sendo rascunho, não uma migration executável.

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
- Se a equipe já estiver vinculada à mesma conta, o resgate atualiza a linha existente sem duplicá-la.
- O resgate atualiza o perfil com o nome do técnico e o nome da primeira equipe.
- O convite é de uso único; resgates concorrentes ou repetidos são bloqueados.

## Renovação e estados do convite

A renovação só é permitida enquanto a inscrição estiver pendente e nenhum convite tiver sido utilizado. O código anterior é marcado como substituído e permanece no histórico. Uma inscrição resgatada não pode receber novo convite.

O estado exibido é derivado dos campos do convite, nesta ordem: utilizado, revogado, substituído, expirado e aguardando.

## Autenticação e confirmação de e-mail

A tela `/join-2027` permite validar o código, entrar com conta existente ou criar conta. O código pendente é mantido temporariamente no `localStorage` do navegador para concluir o resgate após autenticação. Se o Supabase exigir confirmação de e-mail, o participante deve retornar ao aplicativo no mesmo navegador após confirmar; também poderá informar novamente o código se necessário.

A configuração efetiva de confirmação de e-mail e URLs de redirecionamento do projeto ainda precisa ser conferida manualmente no Dashboard do Supabase antes da publicação. Não se presume que esteja habilitada ou desabilitada.

## Testes executados na branch

- Testes unitários Deno do helper de convites e validações.
- Verificação de tipos da Edge Function.
- Build e testes unitários do frontend.
- Testes de integração PostgreSQL em banco descartável, incluindo criação, renovação, substituição, resgate, séries A/B/C, upsert da mesma equipe, bloqueio de transferência, revogação, rate limit e privilégios.

Esses testes não substituem o teste ponta a ponta com a configuração real de Supabase Auth.

## Pendências antes de produção

1. Conferir manualmente a configuração de confirmação de e-mail e URLs de redirecionamento no Supabase Auth.
2. Fazer teste ponta a ponta em ambiente isolado com Auth real.
3. Revisar e transformar o SQL rascunho em migration somente após aprovação.
4. Aplicar migration e publicar a Edge Function somente após autorização expressa.
5. Integrar a PR somente após autorização expressa.
