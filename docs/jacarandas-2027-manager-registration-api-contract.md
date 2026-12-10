# Liga Jacarandás 2027 — Contrato das operações

> Implementação preparada na branch de desenvolvimento. Ainda não implantada no Supabase de produção.

## Isolamento e segurança

- O fluxo novo usa exclusivamente a Edge Function `manager-registration`.
- O fluxo legado `invite-codes`, `redeem_invite_code()`, `Register.tsx` e o trigger `handle_new_user()` permanecem intocados.
- A service role é usada somente no servidor; nunca é enviada ao navegador.
- As tabelas novas não são acessadas diretamente pelo frontend.
- Ações administrativas validam a sessão e o papel `admin` no servidor.
- O arquivo `supabase/migrations/20261210153745_jacarandas_2027_manager_registration.sql` foi gerado pelo Supabase CLI oficial e contém o SQL revisado. O arquivo está apenas preparado na branch: não foi aplicado a nenhum banco. O arquivo `docs/sql/jacarandas-2027-manager-registration-schema-draft.sql` permanece como referência de revisão.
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

A configuração foi conferida pelo administrador; ainda não foi feito um teste ponta a ponta com uma conta Auth real. A ausência de sessão após `signUp` deve ser tratada como falha de configuração ou de fluxo, e não como cadastro concluído.

## Testes executados na branch

- Testes unitários Deno do helper de convites e validações.
- Verificação de tipos da Edge Function.
- Build e testes unitários do frontend.
- Testes de integração PostgreSQL em banco descartável, incluindo criação, renovação, substituição, resgate, séries A/B/C, upsert da mesma equipe, bloqueio de transferência, revogação, rate limit e privilégios.
- CI aprovado no commit `1e845f22549bca14f99d6eb83f2905413c416f88`, execução [#48346476185](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48346476185): testes unitários, build, testes Deno, verificação de tipos e integração PostgreSQL em banco descartável.
- Um smoke test separado do Supabase Auth foi retirado do CI porque o container isolado exigia a inicialização completa do schema interno `auth`; a tentativa não validou o fluxo de cadastro e não deve ser interpretada como falha da implementação.
- O teste ponta a ponta com Auth real continua pendente; não foi criado usuário de teste nem alterada configuração remota por ferramentas.
- A migration preparada foi conferida byte a byte contra o conteúdo SQL do rascunho, removendo somente o `BEGIN`/`COMMIT` externo e os comentários de pendências, e o CI do commit `79ce85dcd43236dfe28b2e1e9307adb9c4f05bb3` passou na execução [#48582883928](https://github.com/fkmello/liga-2.0-launchpad/actions/runs/48582883928).

Esses testes não substituem o teste ponta a ponta com a configuração real de Supabase Auth.

## Pendências antes de produção

1. Fazer teste ponta a ponta com Auth real em ambiente isolado, sem criar recursos pagos.
2. Revalidar o schema remoto, privilégios e RLS imediatamente antes da implantação. A migration já está preparada em `supabase/migrations/20261210153745_jacarandas_2027_manager_registration.sql`; sua geração não aplicou alterações ao banco. A compatibilidade do índice de upsert, colunas e políticas atuais foi conferida em leitura em 10/12/2026.
3. Aplicar migration e publicar a Edge Function somente após autorização expressa.
4. Integrar a PR somente após autorização expressa.
