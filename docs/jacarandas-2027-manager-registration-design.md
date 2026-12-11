# Liga Jacarandás 2027 — Identidade permanente, equipes e convites

## Objetivo e escopo

Definir a base técnica do cadastro antecipado de técnicos para a temporada 2027, sem misturar esse fluxo com os convites legados usados por Brasileirão, Campeões e Copa do Mundo.

Este documento descreve a arquitetura e os critérios de segurança. Não cria tabelas, não altera Auth, não executa migrations e não publica mudanças em produção.

## Decisões funcionais confirmadas

- Um técnico é uma identidade permanente, independente da conta de acesso.
- Um técnico pode possuir uma ou várias equipes Cartola.
- Uma equipe Cartola (identificada pelo ID Cartola) pertence permanentemente a um único técnico e nunca pode ser transferida.
- O nome da equipe pode mudar entre temporadas; o nome usado em cada temporada deve ser preservado como snapshot.
- A conta do aplicativo é opcional no cadastro administrativo. Se já existir, o administrador a seleciona em uma lista com nome e e-mail. Não associar por semelhança de nomes.
- Se ainda não existir conta, a identidade do técnico e suas equipes ficam cadastradas sem usuário Auth associado.
- Um convite corresponde ao cadastro de um técnico em uma temporada e autoriza a inscrição de todas as equipes daquele técnico naquela temporada.
- Um cadastro pode receber novos convites enquanto não for resgatado. Cada renovação invalida o anterior e mantém o histórico.
- Depois do resgate, não se pode emitir outro convite para repetir a inscrição da mesma pessoa/temporada.
- O código é uma autorização de inscrição, não uma senha de login.
- O histórico de 2018–2026 será associado em etapa separada, somente quando a identidade puder ser confirmada. Não inferir correspondências ambíguas.

## Modelo de dados proposto

Os nomes abaixo são conceituais e podem ser ajustados durante a implementação.

### 1. `league_managers`

Identidade permanente do técnico.

Campos principais:
- `id uuid primary key`
- `display_name text not null`
- `auth_user_id uuid null unique references auth.users(id) on delete set null`
- `created_at`, `updated_at`
- `created_by uuid` para auditoria administrativa

Regras:
- Não há unicidade pelo nome: podem existir homônimos.
- Um usuário Auth pode estar associado a no máximo um técnico.
- A exclusão de uma conta Auth não apaga a identidade histórica do técnico.
- Alteração de associação de conta deve ser ação administrativa explícita e auditável.

### 2. `league_cartola_teams`

Identidade permanente de cada equipe Cartola.

Campos principais:
- `id uuid primary key`
- `manager_id uuid not null references league_managers(id) on delete restrict`
- `cartola_team_id text not null unique`
- `created_at`, `created_by`

Regras:
- O ID Cartola é a chave de identidade, não o nome exibido.
- A restrição UNIQUE global impede que o mesmo ID seja cadastrado para duas pessoas.
- Deve existir também uma restrição UNIQUE (`id`, `manager_id`) para permitir chaves estrangeiras compostas nas inscrições sazonais.
- Não haverá operação comum de transferência de equipe.
- Correção excepcional de titularidade exigirá procedimento administrativo auditável, fora do fluxo normal.

### 3. `league_manager_seasons`

Representa a participação de um técnico em uma temporada específica.

Campos principais:
- `id uuid primary key`
- `manager_id uuid not null references league_managers(id) on delete restrict`
- `season integer not null`
- `status text not null`
- `created_at`, `created_by`

Restrições:
- UNIQUE (`manager_id`, `season`).
- UNIQUE (`id`, `manager_id`) para validar o proprietário em chaves estrangeiras compostas.

### 4. `league_team_seasons`

Snapshot dos nomes e dados das equipes em cada temporada.

Campos principais:
- `id uuid primary key`
- `manager_season_id uuid not null`
- `manager_id uuid not null`
- `cartola_team_id uuid not null`
- `team_name_snapshot text not null`
- `created_at`

Restrições:
- FK composta (`manager_season_id`, `manager_id`) → `league_manager_seasons(id, manager_id)`.
- FK composta (`cartola_team_id`, `manager_id`) → `league_cartola_teams(id, manager_id)`.
- UNIQUE (`manager_season_id`, `cartola_team_id`).
- Essas FKs compostas garantem no próprio banco que uma inscrição sazonal só contenha equipes pertencentes ao mesmo técnico, mesmo se uma chamada administrativa enviar IDs inconsistentes.
- Uma equipe Cartola só pode aparecer uma vez por temporada na Liga Jacarandás.
- A quantidade de equipes por técnico não será limitada artificialmente.

### 5. `league_manager_invites`

Histórico de convites de cada inscrição de temporada.

Campos principais:
- `id uuid primary key`
- `manager_season_id uuid not null references league_manager_seasons(id) on delete restrict`
- `code_hash text not null unique`
- `is_current boolean not null default true`
- `expires_at timestamptz not null`
- `created_at timestamptz not null`
- `created_by uuid`
- `superseded_at timestamptz null`
- `revoked_at timestamptz null`
- `used_at timestamptz null`
- `used_by uuid null references auth.users(id) on delete set null`

Restrições e regras:
- Índice único parcial garante no máximo um convite atual por inscrição de temporada.
- O código bruto não será armazenado: será exibido uma única vez ao administrador quando gerado; o banco guarda somente seu hash.
- Renovar marca o convite anterior como substituído e cria outro, sem apagar o histórico.
- Um convite expirado não apaga o cadastro do técnico nem suas equipes.
- O convite utilizado encerra a possibilidade de renovação daquela inscrição.
- Estado apresentado na interface será derivado dos campos: aguardando, expirado, substituído, revogado ou utilizado.
- Validade inicial sugerida: 7 dias, podendo ser ajustada em configuração antes da implementação.

## Segurança e acesso

### Isolamento de dados

As novas tabelas não serão acessadas diretamente pelo navegador. O frontend chamará Edge Functions específicas, que validarão a sessão e as permissões. As funções usarão credenciais administrativas apenas no servidor.

As tabelas terão RLS habilitado e não receberão privilégios diretos de leitura/escrita para `anon` ou `authenticated`. Não expor dados pessoais ou a lista de contas a endpoints públicos.

A partir das mudanças de Data API do Supabase em 2026, não se deve presumir que tabelas novas em `public` estarão automaticamente expostas; ainda assim, o desenho não dependerá dessa exposição.

### Seleção de conta existente

- O painel administrativo consulta a lista por Edge Function protegida por verificação de administrador.
- A lista deve ser paginada no servidor; não depender do limite atual de 1.000 usuários.
- Mostrar nome e e-mail para ajudar a identificar a conta correta.
- O frontend envia o ID Auth selecionado; o backend valida que esse usuário existe e que ainda não está associado a outro técnico.
- Nunca associar automaticamente pelo nome ou e-mail digitado.

### Resgate de convite

- Para técnico já associado a uma conta, o resgate exige sessão autenticada cujo `auth.uid()` seja exatamente o `auth_user_id` associado.
- Para técnico sem conta, o participante cria sua própria conta e, depois de autenticado, resgata o convite. A primeira associação de conta ocorre atomicamente com o resgate.
- O resgate valida todas as equipes e efetua a associação em uma única transação.
- O código não autentica o usuário e não substitui a senha.
- O endpoint público de validação retorna apenas o tipo de fluxo necessário, sem e-mail, nome completo ou dados das equipes.
- Aplicar limite de tentativas e respostas genéricas para reduzir enumeração de códigos.
- Decisão de implementação: o código validado fica temporariamente em `localStorage` para permitir o resgate automático quando a sessão surgir após `signUp`; ele é removido após resgate bem-sucedido. Em caso de falha, permanece para permitir nova tentativa no mesmo navegador.
- A configuração de Auth escolhida para este projeto mantém `Confirm email` desligado e `Allow new users to sign up` ligado. Isso permite esperar uma sessão imediata após `signUp`, mas não comprova que o usuário controla o endereço de e-mail informado.

### Compatibilidade com o fluxo atual

Não reutilizar diretamente:
- `public.invite_codes`
- `public.redeem_invite_code`
- o fluxo atual de `Register.tsx` e `Login.tsx` que grava/consome `pending_invite_code`

O resgate atual insere registros em `user_teams` e bloqueia usuários que já possuem equipes nessa tabela. Isso não representa o modelo de identidade permanente da Liga Jacarandás e pode interferir em outras ligas.

O trigger atual `handle_new_user()` cria automaticamente `profiles` e `user_roles`. O novo fluxo deve deixar esse comportamento existente operar normalmente, sem inserir esses registros novamente.

Não alterar o trigger de Auth nem a função atual de resgate para implementar a nova inscrição, salvo se uma necessidade comprovada for identificada e aprovada separadamente.

## Fluxo administrativo proposto

1. Administrador abre “Novo cadastro”.
2. Informa nome do técnico.
3. Adiciona uma ou mais equipes, cada uma com nome e ID Cartola.
4. Opcionalmente seleciona uma conta existente em lista paginada (nome + e-mail).
5. Backend valida IDs Cartola duplicados, vínculo permanente e consistência da conta.
6. Salva técnico, equipes e inscrição de temporada em transação.
7. Gera convite e exibe o código para copiar/encaminhar por WhatsApp.
8. Na tela de detalhes, administrador consulta o estado do convite e pode renovar se ainda não utilizado.

## Fluxo do participante proposto

1. Participante informa o código na tela de entrada.
2. Backend verifica se o convite está válido e informa apenas se o fluxo exige login de conta existente ou criação de conta.
3. Se já houver conta vinculada, participante informa e-mail e senha e autentica normalmente.
4. Se não houver conta vinculada, participante cria sua conta com e-mail e senha.
5. No cadastro novo, o formulário pede o e-mail duas vezes e compara os valores antes de criar a conta.
6. Com `Confirm email` desligado, o Supabase deve retornar uma sessão; o componente global usa o código temporário e conclui o resgate automaticamente.
7. Depois de autenticado, o backend confere a identidade da conta e resgata o convite atomicamente.
8. Todas as equipes cadastradas para aquele técnico são inscritas na temporada.

## Configuração e verificações de Auth

Em 09/12/2026, o administrador confirmou manualmente no Dashboard do Supabase:
- `Confirm email`: OFF.
- `Allow new users to sign up`: ON.

Com a confirmação desligada, o Supabase considera confirmado o endereço informado sem provar que o participante controla a caixa postal. A comparação dos dois campos reduz erros de digitação, mas não substitui verificação de posse.

A validação ponta a ponta com Supabase Auth e a Edge Function foi concluída em ambiente local descartável em 10/12/2026. Em 11/12/2026, a migration foi aplicada ao Supabase de produção e a Edge Function `manager-registration` foi publicada e verificada como ativa. A lista administrativa de contas usa paginação.

## Plano de implementação

1. **Schema e segurança:** migrations versionadas para as tabelas, índices, RLS, grants e restrições; validar em ambiente isolado antes de produção.
2. **Backend administrativo:** Edge Function para listar contas paginadas, criar/editar técnicos e equipes, gerar/renovar/listar convites.
3. **Backend do participante:** validação mínima do código, autenticação e resgate transacional.
4. **Painel administrativo:** telas de listagem, cadastro, detalhes e histórico de convites.
5. **Entrada do participante:** tela de código e ramificações de login/cadastro.
6. **Testes:** foram executados testes unitários, de tipos, build do frontend, integração PostgreSQL e ponta a ponta local com Auth/Edge Function. A cobertura E2E aprovada inclui cadastro novo, conta existente previamente vinculada, bloqueio de resgate por conta errada, renovação (código anterior invalidado e histórico preservado) e revogação (código revogado inválido e não marcado como utilizado). O fluxo completo de interface/browser ainda não foi automatizado; a validação funcional final com uma conta real de produção permanece como etapa de aceite após a integração do código.
7. **Histórico legado:** associação de 2018–2026 com confirmação explícita, sem inferências ambíguas.

## Critérios de aceite da primeira etapa

- Nenhuma tabela legada ou função de convite atual é alterada.
- IDs Cartola não podem pertencer a dois técnicos.
- Um técnico pode ter qualquer quantidade de equipes.
- A conta Auth permanece opcional e separada da identidade do técnico.
- O histórico de convites é preservado.
- Todas as operações sensíveis são feitas no servidor e em transações.
- RLS está habilitado; clientes não recebem acesso direto às novas tabelas.
- Nenhuma migration é aplicada em produção antes de validação isolada e revisão do diff.
