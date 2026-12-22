# Procedimento: verificação em duas etapas da administração (SEC-18)

> Preparado em 2026-12-22, **só no ambiente local**, e revisto no mesmo dia (regra definitiva no banco). A publicação, o encerramento das sessões reais e a ativação nas contas reais dependem de autorização da Ana. Decisão de origem: "MFA para todo o painel administrativo, com implantação segura para evitar bloqueio das contas existentes" (`docs/PROPOSTA-FERRAMENTAS-IA.md` §2).

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação

## 1. A regra

**Nenhuma conta age como administração sem o segundo fator**: nem no painel, nem direto na API do banco.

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
- **Onde fica no código:**
  - [`src/lib/auth/segundo-fator.ts`](../src/lib/auth/segundo-fator.ts): as regras;
  - [`src/proxy.ts`](../src/proxy.ts), o layout do painel, `requireAdmin` ([`src/server/auth.ts`](../src/server/auth.ts)) e a ação de login: as conferências.

**Banco** (migration `20261228000002_segundo_fator.sql`): `is_admin()` só aceita a **sessão verificada (aal2)** de uma conta de administração, em todas as políticas e funções que a usam. Consequências:
- um token só de senha não vale como administração;
- o token de uma sessão já encerrada, ainda dentro da validade de até 1 h, também não: o PostgREST só confere a assinatura, mas o token diz aal1;
- remover o último fator não devolve o acesso só com a senha: sem fator, a conta não age como administração até cadastrar um de novo.

**Cadastro e recuperação não dependem do banco.** O cadastro do fator é feito no Auth, com a sessão da senha, e o painel leva a conta sem fator à ativação, que não usa `is_admin()`. Por isso a regra definitiva não bloqueia o cadastro inicial nem a recuperação (§5).

**Supabase local:** o TOTP foi ligado no [`supabase/config.toml`](../supabase/config.toml). Na produção, o TOTP vem ligado por padrão em todo projeto e é gratuito, segundo a documentação do Supabase [F]; conferir antes de publicar (§4).

## 2. Comportamentos confirmados no ambiente local [F]

Testes:
- [`tests/e2e/painel-segundo-fator.mjs`](../tests/e2e/painel-segundo-fator.mjs);
- [`supabase/tests/segundo_fator.sql`](../supabase/tests/segundo_fator.sql);
- [`tests/unit/segundo-fator.test.ts`](../tests/unit/segundo-fator.test.ts).

Comportamentos:
1. **Ativar o fator encerra as outras sessões da conta que estão só com a senha.** É o Auth que faz isso, ao confirmar um fator. A renovação delas passa a falhar (`refresh_token_not_found`).
2. **Uma sessão encerrada não cadastra fator**, nem com o token ainda dentro da validade. O Auth responde `403 session_not_found`, porque confere a sessão, não só o token. Vale para o "Sair" do painel, que encerra **todas** as sessões da conta, e para o `DELETE` em `auth.sessions`.
3. Com o fator, uma entrada nova só com a senha (aal1) não abre o painel, não vale como administração no banco e não cadastra nem remove fator: o Auth responde 403 e 422 (`insufficient_aal`).
4. **Sem fator** (conta nova, último fator removido ou recuperação), a senha sozinha não vale como administração no banco, e a entrada leva à ativação.
5. Remover o aplicativo que a sessão usou por último rebaixa a sessão para aal1, e o painel pede o código de outro aplicativo.
6. O Auth aceita o mesmo código mais de uma vez dentro da janela de 30 s e também o da janela anterior. É uma limitação do Supabase, sem efeito prático aqui [I].

## 3. O risco das sessões antigas e como ele fecha

**O risco:** enquanto uma conta não tem fator, o Auth deixa qualquer sessão válida dela cadastrar o primeiro, sem pedir a senha de novo. Uma sessão antiga, esquecida noutro aparelho (há sessões sem uso desde abril a junho, SEC-18), poderia cadastrar um fator pela API antes da pessoa e ficar com a administração. A exigência de senha recente vale só na tela, e por isso não basta.

**Como fecha, sem depender da tela:**
1. as sessões das duas contas de administração são **encerradas antes da publicação** (§4, passo 1);
2. depois disso, nenhuma sessão antiga cadastra fator (§2, item 2);
3. os tokens delas ainda dentro da validade não valem como administração no banco (regra do §1).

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
2. **Migrations** (`20261228000000` a `20261228000002`). A partir daqui, nenhuma conta age como administração no banco até ativar o fator. O painel publicado, ainda o anterior, fica sem dados por alguns minutos. Ninguém está conectado, por causa do passo 1.
3. **Deploy do app.** O painel leva cada conta de administração à ativação.
4. **Ativação nas duas contas:**
   - entrar com a senha e ativar em até 15 minutos;
   - [R] cadastrar logo um segundo aplicativo, na página Segurança.

   A conta que não ativar no dia não age como administração em lugar nenhum até ativar. Nada fica aberto.
5. **Conferência, só de leitura:** fatores verificados por conta de administração; nenhuma sessão aal1 restante dessas contas.

**Se o deploy falhar** entre os passos 2 e 3: voltar `is_admin()` à definição anterior (§7) até o app novo entrar.

## 5. Recuperação de acesso

| Situação | Como recuperar |
|---|---|
| Perdeu um dos aplicativos | Entra com o outro; na página Segurança, cadastra o novo aparelho e depois remove o perdido |
| Perdeu todos | A dona do projeto no Supabase remove os fatores **e as sessões** da conta, pelo SQL Editor ou pela Management API: `DELETE FROM auth.mfa_factors WHERE user_id = '<id da conta>'; DELETE FROM auth.sessions WHERE user_id = '<id da conta>';`. As sessões saem para nenhuma sessão antiga cadastrar o fator no lugar da pessoa (§3). Na entrada seguinte, com a senha, a pessoa ativa de novo. Testado no local |
| Esqueceu a senha | O login do painel não tem "esqueci a senha". A dona do projeto envia a recuperação ou define uma senha nova pelo painel do Supabase (Authentication → Users) |
| Perdeu a senha e o aplicativo | As duas linhas acima, nessa ordem |
| Conta nova de administração | A pessoa entra com a senha e ativa o fator antes de qualquer ação; até lá, não age como administração |

[R] Guardar a chave do aplicativo no mesmo gerenciador da senha facilita a recuperação, mas junta os dois fatores num lugar só. Prefira um segundo aparelho.

## 6. Operações pela Management API em nome de uma conta de administração

Na etapa 3a, a configuração foi feita por SQL com a identidade da conta de administração (`request.jwt.claims`). Essas declarações agora precisam incluir `"aal": "aal2"`, senão `is_admin()` recusa. É o equivalente a uma sessão verificada, usado só por quem já tem o acesso de dona do projeto, e cada uso fica registrado no log do diagnóstico. Os testes locais fazem o mesmo: as sessões simuladas são verificadas (`supabase/tests/_harness.sql`).

## 7. Reverter

- **App:** voltar ao deploy anterior **junto com** `is_admin()`. O app anterior não pede o código, então, com a regra nova, nenhuma conta agiria como administração.
- **Banco:** recriar `is_admin()` como em `20261207000001_s1_acesso_admin.sql`, com as mesmas permissões. O SQL está no cabeçalho da migration.

Os fatores cadastrados ficam e não atrapalham.

## 8. O que continua em aberto

- **As sessões continuam sem prazo de validade:**
  - o tempo limite de sessão é recurso do plano Pro (OPS-0);
  - uma sessão já verificada num aparelho esquecido continua válida até alguém sair;
  - o "Sair" do painel encerra todas as sessões da conta.
- **A recuperação depende da conta dona do projeto no Supabase** (§5), que precisa da própria verificação em duas etapas.
