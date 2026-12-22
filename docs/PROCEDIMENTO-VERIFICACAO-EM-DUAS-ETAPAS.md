# Procedimento: verificação em duas etapas da administração (SEC-18)

> Preparado em 2026-12-22 e revisto no mesmo dia duas vezes: primeiro a regra definitiva no banco; depois a conferência da sessão atual a cada chamada.
>
> **Publicado em 2026-12-22** (#92, `0f00649`), com autorização da Ana, na ordem do §4 (horários em UTC):
> - passo 1: sessões das duas contas encerradas pelo banco às 22:06:53;
> - passo 2: migrations às 22:07:13;
> - passo 3: deploy às 22:08:28;
> - passo 4: autenticador ativado numa das duas contas. A outra ainda não entrou e, até ativar, não age como administração;
> - passo 5: conferido.
>
> O registro completo está no log do `DIAGNOSTICO-E-PLANO.md`. Decisão de origem: "MFA para todo o painel administrativo, com implantação segura para evitar bloqueio das contas existentes" (`docs/PROPOSTA-FERRAMENTAS-IA.md` §2).

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação

## 1. A regra

**Nenhuma conta age como administração sem o segundo fator e sem uma sessão verificada que ainda exista**: nem no painel, nem direto na API do banco.

**Painel** (telas e ações): além da senha, o código de 6 números de um aplicativo autenticador (TOTP).
- **Conta com fator, sessão só com a senha (aal1):** a tela "Verificação em duas etapas" (`/login/verificacao`) pede o código.
- **Conta sem fator:** a tela "Ativar a verificação em duas etapas" (`/login/ativar-verificacao`):
  - mostra o código QR e a chave e pede o primeiro código;
  - não há bloqueio: a própria sessão com a senha ativa;
  - a tela pede uma entrada com a senha há até 15 minutos. É defesa adicional: a proteção contra sessões antigas é o encerramento delas (§3).
- **Página Segurança** (menu do painel):
  - lista os aplicativos da conta;
  - cadastra outro (o Auth exige a sessão verificada);
  - remove um, mas nunca o único.
- **Cada ação do painel** (`requireAdmin`, [`src/server/auth.ts`](../src/server/auth.ts)) confere a sessão no Auth e depois pergunta ao banco (`is_admin()`). Valem a mesma regra e a mesma recusa, inclusive nas ações que usam a service role (o envio e a limpeza de imagens), que não passam pela RLS.
- **Service role no painel** (conferido em 2026-12-22) [F]:
  - só as imagens a usam: envio, registro e limpeza, em [`src/server/catalogo/imagens.ts`](../src/server/catalogo/imagens.ts), que não é Server Action;
  - essas funções só rodam dentro das ações de produto, depois do `requireAdmin`;
  - nenhuma leitura do painel usa a service role: as páginas leem com a sessão da pessoa, pela RLS, que passa por `is_admin()`;
  - os outros dois usos da service role são da loja, para o cliente: o acompanhamento e a confirmação do pedido;
  - teste: [`tests/unit/service-role-admin.test.ts`](../tests/unit/service-role-admin.test.ts), com controle positivo.
- **O texto "Se perder o aparelho"** da página Segurança segue a recuperação do §5: sessões encerradas e aplicativos removidos, senha nova se houver dúvida, cadastro logo em seguida e conferência.
- **Onde fica no código:**
  - [`src/lib/auth/segundo-fator.ts`](../src/lib/auth/segundo-fator.ts): as regras das telas;
  - [`src/proxy.ts`](../src/proxy.ts), o layout do painel, `requireAdmin` e a ação de login: as conferências.

**Banco** (migration `20261228000002_segundo_fator.sql`). A cada chamada, `is_admin()` confere o estado atual da sessão do token no Auth, e não só o que o token diz. A conta vale como administração só quando:
1. tem o papel admin;
2. o token é de sessão verificada (aal2);
3. a sessão do token (`session_id`) ainda existe em `auth.sessions`, é da mesma conta, continua aal2 e não passou do prazo (`not_after`);
4. o fator que verificou a sessão (`factor_id`) ainda existe e está verificado.

É a verificação que a documentação do Supabase indica para impedir o uso de um token depois do "Sair" ([Sessions](https://supabase.com/docs/guides/auth/sessions), seção "How to ensure an access token (JWT) cannot be used after a user signs out"). A regra só lê as tabelas do próprio Auth. Não há gerenciamento próprio de sessões. O custo são três buscas por chave primária a cada chamada [I].

Consequências [F] (§2):
- **Token só de senha:** não vale como administração.
- **Sessão encerrada** ("Sair", em qualquer escopo, ou `DELETE` em `auth.sessions`): o token dela deixa de valer **na hora**, mesmo dentro da validade de até 1 h. O PostgREST só confere a assinatura; quem recusa é `is_admin()`.
- **Fator da sessão removido pela própria conta:** o Auth rebaixa a sessão para aal1, e o token aal2 que ela já tinha deixa de valer.
- **Fator removido pela dona do projeto:**
  - pelo botão do painel do Supabase (API de administração) ou por SQL, o Auth mantém a sessão como aal2, e a renovação continua dando tokens aal2;
  - a condição 4 recusa todos eles.
- **Último fator removido:** a senha sozinha não devolve a administração. Sem fator, a conta não age como administração até cadastrar um de novo.
- **Titularidade:** o token de uma conta com o `session_id` de outra não vale.

**Cadastro e recuperação não dependem de `is_admin()`.** O cadastro do fator é feito no Auth, com a sessão da senha, e o painel leva a conta sem fator à ativação. Por isso a regra não bloqueia o cadastro inicial nem a recuperação (§5).

**Supabase local:** o TOTP foi ligado no [`supabase/config.toml`](../supabase/config.toml). Na produção, o TOTP vem ligado por padrão em todo projeto e é gratuito, segundo a documentação do Supabase [F]. Conferir antes de publicar (§4).

## 2. Comportamentos confirmados [F]

Testes:
- [`tests/e2e/painel-segundo-fator.mjs`](../tests/e2e/painel-segundo-fator.mjs): o painel, e a API direta com tokens reais;
- [`supabase/tests/segundo_fator.sql`](../supabase/tests/segundo_fator.sql): cada condição da regra;
- [`tests/unit/segundo-fator.test.ts`](../tests/unit/segundo-fator.test.ts) e [`tests/unit/require-admin.test.ts`](../tests/unit/require-admin.test.ts).

**No Auth local (GoTrue v2.188.1):**
1. **Ativar um fator encerra as outras sessões da conta que estão só com a senha (aal1).** As sessões aal2 continuam. A renovação das encerradas falha (`refresh_token_not_found`).
2. **Uma sessão encerrada não cadastra fator**, nem com o token ainda dentro da validade: o Auth responde `403 session_not_found`. O mesmo vale no `GET /user`, e por isso o painel já recusava essa sessão. Vale para o "Sair" do painel, que encerra **todas** as sessões da conta, e para o `DELETE` em `auth.sessions`.
3. **"Sair" em qualquer escopo** (`global`, `others`, `local`) apaga as linhas das sessões em `auth.sessions`. Na regra anterior, o token aal2 delas continuava valendo como administração na API do banco até expirar (`exp − iat` = 3.600 s). Na regra atual, deixa de valer na hora.
4. **Remover pela API da conta o fator que a sessão usou** rebaixa a sessão para aal1, com `factor_id` nulo, e a renovação passa a dar aal1. O token aal2 de antes continuava valendo até expirar; agora não vale.
5. **Remover um fator pela API de administração** (`DELETE /admin/users/<id>/factors/<id>`, o botão do painel do Supabase) **ou por SQL não mexe nas sessões.** Elas ficam aal2, com o `factor_id` de um fator que não existe, e a renovação continua dando aal2. Não há chave estrangeira entre `auth.sessions.factor_id` e `auth.mfa_factors`, nem no local, nem na produção. Na regra anterior, uma sessão assim seguiria como administração **sem prazo**. Agora, a condição 4 a recusa.
6. Com o fator, uma entrada nova só com a senha (aal1) não abre o painel e não vale como administração. Também não cadastra nem remove fator: o Auth responde 403 (`insufficient_aal`) ao cadastro e 422 à remoção.
7. **Sem fator** (conta nova, último fator removido ou recuperação), a senha sozinha não vale como administração, e a entrada leva à ativação.
8. O Auth aceita o mesmo código mais de uma vez dentro da janela de 30 s e também o da janela anterior. É uma limitação do Supabase, sem efeito prático aqui [I].

**Na produção** (2026-12-22; só o catálogo, numa transação `READ ONLY`, sem ler linhas):
- `auth.sessions` tem `aal`, `factor_id` e `not_after`, e `factor_id` também não tem chave estrangeira;
- os níveis são `aal1`, `aal2` e `aal3`, e os estados do fator, `unverified` e `verified`;
- `is_admin()` pertence ao `postgres`, que pode ler `auth.users`, `auth.sessions` e `auth.mfa_factors`. Isso importa porque um erro de permissão dentro de `is_admin()` derrubaria também as consultas dos clientes: as políticas das tabelas avaliam a função para todos;
- o Auth de produção é mais novo que o local (versão do esquema `20261116120000` contra `20260302000000`). A regra não depende do comportamento dele nos itens 4 e 5: ela recusa nos dois casos.

## 3. O risco das sessões antigas e como ele fecha

**O risco:** enquanto uma conta não tem fator, o Auth deixa qualquer sessão válida dela cadastrar o primeiro, sem pedir a senha de novo. Uma sessão antiga, esquecida noutro aparelho (há sessões sem uso desde abril a junho, SEC-18), poderia cadastrar um fator pela API antes da pessoa e ficar com a administração. A exigência de senha recente vale só na tela, e por isso não basta.

**Como fecha, sem depender da tela:**
1. as sessões das duas contas de administração são **encerradas antes da publicação** (§4, passo 1);
2. depois disso, nenhuma sessão antiga cadastra fator (§2, item 2);
3. os tokens delas, ainda dentro da validade, não valem como administração no banco: a sessão não existe mais (§1, condição 3).

A única porta que sobra é entrar com a senha. Por isso a senha e a raiz da recuperação, a conta dona do projeto no Supabase, precisam estar protegidas (§4, passo 0).

## 4. Ordem de publicação (cada passo com autorização)

0. **Antes:**
   - TOTP ligado na produção, nas configurações de Multi-Factor do Auth, no painel do Supabase. Pela Management API, os campos `mfa_totp_enroll_enabled` e `mfa_totp_verify_enabled`, lendo só esses dois. É só leitura;
   - quem usa cada uma das duas contas de administração tem um aplicativo autenticador instalado e, [R], um segundo aparelho ou um gerenciador de senhas com TOTP;
   - a conta dona do projeto no Supabase, que é a raiz da recuperação, com a verificação em duas etapas ligada; o mesmo no GitHub e na Vercel;
   - backup e linha de base, como nas publicações anteriores.
1. **Encerrar as sessões das duas contas** (é revogação de sessões reais). Duas formas:
   - em cada conta, entrar e clicar em "Sair", que encerra todas as sessões dela, inclusive as antigas;
   - ou, se a senha de uma conta não estiver à mão, `DELETE FROM auth.sessions WHERE user_id = '<id>'`, pela dona do projeto.

   Conferência: nenhuma sessão dessas contas (só leitura).
2. **Migrations** (`20261228000000` a `20261228000002`). A partir daqui, nenhuma conta age como administração no banco até ativar o fator. O painel publicado, ainda o anterior, fica sem dados por alguns minutos. Ninguém está conectado, por causa do passo 1. A loja continua: para os clientes, `is_admin()` só responde "não".
3. **Deploy do app.** O painel leva cada conta de administração à ativação.
4. **Ativação nas duas contas:**
   - entrar com a senha e ativar em até 15 minutos;
   - [R] cadastrar logo um segundo aplicativo, na página Segurança.

   A conta que não ativar no dia não age como administração em lugar nenhum até ativar. Nada fica aberto.
5. **Conferência, só de leitura:**
   - fatores verificados por conta de administração;
   - nenhuma sessão aal1 restante dessas contas;
   - cada sessão aal2 delas ligada a um fator verificado.

**Se o deploy falhar** entre os passos 2 e 3: `is_admin()` **não volta**. O painel fica indisponível até o app novo entrar, e a loja continua (§7).

## 5. Recuperação de acesso

**Princípio:** a recuperação nunca devolve a administração só com a senha.
- **Entre a remoção dos fatores e a nova ativação:** a conta não age como administração em lugar nenhum.
- **O que a senha permite nesse intervalo:** só cadastrar o primeiro fator. É inevitável para recuperar sem o fator antigo. Por isso o intervalo é curto e acompanhado, e termina com uma conferência.

| Situação | Como recuperar |
|---|---|
| Perdeu um dos aplicativos | Entra com o outro. Na página Segurança, cadastra o novo aparelho e depois remove o perdido. Remover o fator rebaixa as sessões ligadas a ele, e o banco deixa de aceitá-las na hora (§2, item 4) |
| Perdeu todos | Ver os passos abaixo |
| Esqueceu a senha | O login do painel não tem "esqueci a senha". A dona do projeto envia a recuperação ou define uma senha nova pelo painel do Supabase (Authentication → Users). A senha nova não dispensa o código: o fator continua |
| Perdeu a senha e o aplicativo | Os passos de "Perdeu todos", com a senha nova obrigatória |
| Conta nova de administração | O papel é dado logo antes de a pessoa ativar, com ela presente. Até ativar, a conta não age como administração. Depois, a mesma conferência do passo 4 abaixo |

**Perdeu todos os aplicativos**, com a dona do projeto e a pessoa disponíveis ao mesmo tempo:
1. **Senha nova, se houver dúvida sobre ela:** por exemplo, se o aparelho perdido guardava a senha num gerenciador ou tinha o navegador conectado. A dona do projeto define a senha nova no painel do Supabase (Authentication → Users) e a entrega à pessoa por outro canal.
2. **Remover as sessões e os fatores da conta, numa transação**, pelo SQL Editor ou pela Management API:
   ```sql
   BEGIN;
   DELETE FROM auth.sessions WHERE user_id = '<id da conta>';
   DELETE FROM auth.mfa_factors WHERE user_id = '<id da conta>';
   COMMIT;
   ```
   As sessões saem primeiro, para nenhuma sessão antiga cadastrar o fator no lugar da pessoa (§3). Os tokens já emitidos deixam de valer na hora (§1, condições 3 e 4). **Não use só o botão de remover fator do painel do Supabase:** ele deixa as sessões aal2 no Auth (§2, item 5). O banco já não as aceitaria, mas, sem fator, uma delas poderia cadastrar um fator novo antes da pessoa.
3. **A pessoa entra com a senha e ativa o fator logo em seguida.**
4. **Conferência, só de leitura, antes de dar o caso por encerrado:** a conta tem exatamente um fator verificado, criado depois do passo 2, com o nome que a pessoa viu na tela. Se não tiver, repita a partir do passo 1, com senha nova.

Os passos 2 e 3 foram testados no local, inclusive a recusa imediata do token de antes da recuperação.

[R] Guardar a chave do aplicativo no mesmo gerenciador da senha facilita a recuperação, mas junta os dois fatores num lugar só. Prefira um segundo aparelho.

## 6. Operações pela Management API em nome de uma conta de administração

Na etapa 3a, a configuração foi feita por SQL com a identidade da conta de administração (`request.jwt.claims`). **Agora essa identidade precisa apontar para uma sessão verificada que exista**, senão `is_admin()` recusa e nada é gravado (42501).

**Como fazer:**
1. A conta entra no painel com o código pouco antes.
2. O SQL usa a sessão verificada mais recente dela entre as que a regra aceita. O filtro do fator é necessário: a sessão mais recente pode ser uma que o Auth mantém aal2 depois que o fator dela foi removido (§2, item 5). O teste local pegou isso.
   ```sql
   SELECT set_config('request.jwt.claims',
            json_build_object('sub', s.user_id, 'role', 'authenticated', 'aal', 'aal2', 'session_id', s.id)::text, true)
     FROM auth.sessions s
     JOIN auth.mfa_factors f ON f.id = s.factor_id AND f.user_id = s.user_id AND f.status = 'verified'
    WHERE s.user_id = '<id da conta>' AND s.aal = 'aal2' AND (s.not_after IS NULL OR s.not_after > now())
    ORDER BY s.updated_at DESC NULLS LAST
    LIMIT 1;
   SET LOCAL ROLE authenticated;
   ```
3. A operação vem em seguida, na mesma transação.

**Por que assim:**
- nada é gravado nas tabelas do Auth;
- cada uso fica ligado a uma sessão real, aberta com o código;
- sem uma sessão verificada, a operação para sozinha, e se a conta sair no meio, a próxima chamada também para;
- cada uso continua registrado no log do diagnóstico.

Criar uma sessão por SQL também funcionaria, mas seria fabricar uma sessão verificada sem o código, numa tabela que é do Auth. [R] Não fazer na produção.

**Nos testes locais, as contas são fictícias e não entram pelo Auth.** Cada uma ganha uma sessão de teste aal2, com o id da conta, ligada a um fator verificado. O fator de teste só é criado se a conta não tiver um.
- Nos testes de banco: `pg_temp.declaracoes` e `pg_temp.sessao_de_teste`, em [`supabase/tests/_harness.sql`](../supabase/tests/_harness.sql).
- Nos testes em JavaScript: `sessaoDeTeste` e `declaracoesDeAdmin`, em [`tests/helpers/segundo-fator.mjs`](../tests/helpers/segundo-fator.mjs).
- Só no banco local; a regra é a mesma da produção.

O SQL do passo 2 foi testado no local (`tests/e2e/painel-segundo-fator.mjs`):
- com uma sessão verificada viva, ele age como administração;
- depois da recuperação, sem sessão, nada passa.

## 7. Reverter

- **Não voltar à regra só com o papel** (`20261207000001_s1_acesso_admin.sql`). Ela devolveria a administração só com a senha, e o token de uma sessão encerrada voltaria a valer até expirar.
- **Se o app precisar voltar:** só o app volta.
  - O app anterior não pede o código, então o painel fica indisponível até o app novo entrar.
  - A loja continua.
  - Os fatores cadastrados ficam e não atrapalham.
- **Se a conferência da sessão der problema** (por exemplo, uma mudança no Auth da produção que recuse sessões legítimas):
  - o caminho é corrigir a regra;
  - como medida provisória, com autorização e registro, a versão anterior desta migration, que exige o papel e o aal2 do token, sem a sessão. Ela ainda exige o código, mas perde a recusa imediata das sessões encerradas.
  ```sql
  CREATE OR REPLACE FUNCTION public.is_admin()
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT coalesce(
      (SELECT u.raw_app_meta_data ->> 'role' = 'admin' AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
         FROM auth.users u WHERE u.id = auth.uid()),
      false)
  $$;
  REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
  ```

## 8. O que continua em aberto

- **As sessões continuam sem prazo de validade:**
  - o tempo limite de sessão é recurso do plano Pro (OPS-0);
  - uma sessão já verificada num aparelho esquecido continua válida até alguém sair;
  - o "Sair" do painel encerra todas as sessões da conta, e o banco deixa de aceitá-las na hora.
- **Se o tempo limite for ligado no futuro** (Pro), a documentação do Supabase avisa que as sessões vencidas pelo prazo ou pela inatividade não saem da tabela na hora: só na renovação seguinte. `is_admin()` confere o `not_after`, mas não a inatividade. Nesse caso, o token de uma sessão vencida por inatividade valeria até expirar (até 1 h). [R] Revisar a regra junto com essa mudança.
- **A recuperação depende da conta dona do projeto no Supabase** (§5), que precisa da própria verificação em duas etapas.
