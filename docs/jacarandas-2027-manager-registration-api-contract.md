# Liga Jacarandás 2027 — Contrato preliminar das operações

> Documento de preparação. Não representa endpoints implantados. Nenhuma função foi publicada ou conectada ao Supabase.

## Princípios de isolamento

- Usar Edge Functions novas e exclusivas para o cadastro Jacarandás.
- Não modificar `invite-codes`, `redeem_invite_code`, `Register.tsx` ou o trigger `handle_new_user()` nesta etapa.
- As funções administrativas devem validar o token com Auth e conferir `user_roles.role = 'admin'` no servidor.
- Nunca enviar service role ao navegador.
- O navegador não acessa diretamente as tabelas novas.
- Operações que gravam várias tabelas devem ser atômicas no banco; não simular transação com várias chamadas REST independentes.

## Edge Function administrativa (rascunho de implementação)\n\nA função isolada `manager-registration` implementa as ações administrativas `accounts`, `list`, `create`, `renew` e `revoke`. Todas exigem sessão autenticada e validação de `user_roles.role = 'admin'` no servidor. A listagem de contas usa paginação da API Admin Auth (até 100 por página) e exclui contas já vinculadas. O código bruto é devolvido somente na criação/renovação; apenas o hash é armazenado.\n\nAs ações de gravação chamam RPCs transacionais com privilégios restritos. O SQL permanece rascunho e precisa ser revisado/testado antes de virar migration.\n\n## Operações administrativas planejadas

### `manager-registration?action=list` — GET

Lista técnicos e suas inscrições, com paginação.

Resposta mínima:
- técnico: `id`, `display_name`, `auth_user_id`
- temporada: `id`, `season`, `status`
- equipes: `id` (ID interno do registro da equipe), `cartola_team_id` (ID externo da equipe no Cartola), `team_name_snapshot`, `cartola_team_id` (externo), `serie` (`A`, `B` ou `C`)
- convite: datas e estado derivado, nunca `code_hash`

### `manager-registration?action=accounts` — GET

Lista contas Auth para seleção pelo administrador.
- Paginação real usando página/perPage da API Admin.
- Retornar somente `user_id`, nome de perfil e e-mail.
- Não carregar todos os usuários em uma única página.
- Não associar automaticamente por nome ou e-mail.
- Excluir da seleção contas já vinculadas a outro técnico; o servidor valida novamente no salvamento.

### `manager-registration?action=create` — POST

Entrada:
- `display_name`
- `season` (inicialmente 2027)
- `auth_user_id` opcional
- `teams[]`: `team_name`, `cartola_team_id`, `serie` (`A`, `B` ou `C`)

Validações:
- Nome e equipes não vazios.
- Pelo menos uma equipe.
- Cada equipe deve informar `serie` como `A`, `B` ou `C`; a série é armazenada no snapshot da temporada, pois pode mudar nos anos seguintes.
- No resgate, inserir `user_teams.serie` com A/B/C e `user_teams.league` com `brasileirao` para todas as equipes. Os códigos antigos `L` e `W` não fazem parte do novo fluxo.
- IDs externos do Cartola sem duplicidade dentro do pedido e sem titularidade anterior. O campo `league_cartola_teams.id` é o ID interno; `league_cartola_teams.cartola_team_id` é o identificador externo do Cartola.
- Conta Auth existente e não vinculada a outro técnico.
- Um cadastro por técnico/temporada.
- Criação do técnico, equipes, snapshot sazonal e primeiro convite em uma única transação.

Resposta: cadastro resumido + código bruto do convite uma única vez + validade. O código bruto não deve ser persistido.

### `manager-registration?action=renew` — POST

Entrada: `manager_season_id`.

- Permitir renovação somente se `league_manager_seasons.status = 'pending'` e não existir convite com `used_at` preenchido; inscrições encerradas ou registradas não podem receber novos códigos.
- O banco também deve impedir uma segunda emissão após resgate: o índice de unicidade mantém o convite utilizado ocupando a vaga da inscrição.
- Marcar o convite anterior como substituído e criar o próximo atomicamente.
- O novo código invalida o anterior.
- Preservar todos os convites antigos para auditoria.
- Retornar o novo código bruto uma única vez.

### `manager-registration?action=revoke` — POST

Entrada: `invite_id`.

- Revogar somente convite ainda não utilizado/substituído.
- Não apagar técnico, equipes, inscrição ou histórico.

## Operações do participante planejadas

### `manager-registration?action=validate` — POST público

Entrada: código.

- Normalizar e calcular SHA-256 no servidor.
- Resposta genérica para código inexistente, expirado, substituído, revogado ou utilizado.
- Para código válido, retornar somente o tipo de próximo passo necessário (conta vinculada ou criação de conta), sem e-mail, nome ou lista de equipes.
- Implementar rate limit persistente antes de disponibilizar publicamente: limite por IP usando HMAC com segredo do servidor; persistir somente o HMAC, nunca o IP em texto. A validação responde apenas se o código está válido, sem revelar nome, e-mail, equipes ou se há conta previamente vinculada.

### `manager-registration?action=redeem` — POST autenticado

Entrada: código.

- Revalidar tudo no momento do resgate; não confiar em uma validação anterior.
- Se houver conta previamente vinculada, exigir que o usuário autenticado seja exatamente ela.
- Se não houver conta vinculada, associar a conta autenticada somente dentro da mesma transação que conclui o resgate.
- Inserir todas as equipes da inscrição em conjunto em `user_teams`, com `serie` A/B/C e `league = 'brasileirao'`.
- Se a mesma equipe já estiver vinculada à mesma conta no Brasileirão, atualizar nome/série sem duplicar. Se o ID Cartola estiver vinculado a outra conta em qualquer liga, bloquear a transferência.
- Atualizar o perfil com o nome do técnico e o nome da primeira equipe.
- Marcar convite como utilizado e inscrição como registrada na mesma transação.
- Impedir resgate concorrente, repetido ou com usuário diferente.

## Segurança de validação e resgate\n\n- `manager_registration_consume_rate_limit` aplica janelas persistentes de 60 segundos para `validate` e `redeem`; a Edge Function calcula HMAC do IP de origem e, no resgate, também do ID do usuário. Nenhum IP em texto é armazenado.\n- `manager_registration_redeem` bloqueia o convite com `FOR UPDATE`, valida conta/técnico/equipes e conclui a associação em uma única transação.\n- A série sazonal é copiada para `user_teams.serie`; todas as equipes deste fluxo usam `user_teams.league = 'brasileirao'`.\n\n## Estado apresentado na interface

O estado é derivado dos campos do convite:
1. utilizado, se `used_at` estiver preenchido;
2. revogado, se `revoked_at` estiver preenchido;
3. substituído, se `superseded_at` estiver preenchido;
4. expirado, se ainda estiver pendente e `expires_at <= now()`;
5. aguardando, nos demais casos.

## Pontos ainda não fechados

- Estratégia de rate limit persistente no banco, sem armazenamento desnecessário de IP.
- RPCs transacionais e tratamento de concorrência.
- Confirmação de e-mail do Supabase Auth e o retorno do participante após confirmação.
- Regras de edição de nome de técnico e snapshot de equipe depois do cadastro.
- Política de correção excepcional de titularidade de ID Cartola, mantendo o bloqueio de transferência no fluxo normal.
