# Procedimento: verificação em duas etapas da administração (SEC-18)

> Preparado em 2026-12-22, **só no ambiente local**. A publicação, a ativação nas contas reais e qualquer mudança nas sessões de produção dependem de autorização da Ana. Decisão de origem: "MFA para todo o painel administrativo, com implantação segura para evitar bloqueio das contas existentes" (`docs/PROPOSTA-FERRAMENTAS-IA.md` §2).

**Legenda:** [F] fato verificado · [I] inferência · [R] recomendação

## 1. O que muda

- **Painel inteiro** (telas e ações): além da senha, o código de 6 números de um aplicativo autenticador (TOTP).
  - Conta **com** fator, sessão só com a senha (aal1): a tela "Verificação em duas etapas" (`/login/verificacao`) pede o código.
  - Conta **sem** fator: a tela "Ativar a verificação em duas etapas" (`/login/ativar-verificacao`):
    - mostra o código QR e a chave e pede o primeiro código;
    - não há bloqueio, porque a própria sessão com a senha ativa;
    - por segurança, a ativação pede uma entrada com a senha há até 15 minutos: uma sessão antiga, esquecida noutro aparelho, precisa entrar de novo antes.
  - Página **Segurança** (menu do painel):
    - lista os aplicativos da conta;
    - cadastra outro (o Auth exige a sessão verificada);
    - remove um, mas nunca o único.
  - Onde fica no código:
    - [`src/lib/auth/segundo-fator.ts`](../src/lib/auth/segundo-fator.ts): as regras;
    - [`src/proxy.ts`](../src/proxy.ts), o layout do painel e `requireAdmin` ([`src/server/auth.ts`](../src/server/auth.ts)): as conferências.
- **Banco** (migration `20261228000002_segundo_fator.sql`): `is_admin()` exige aal2 de quem já tem fator verificado.
  - Vale para todas as políticas e funções que usam `is_admin()`, inclusive direto pela API.
  - Conta sem fator continua aceita com aal1. Exigir aal2 dela não protege nada, porque quem tem a senha cadastra um fator. Exigir também travaria a publicação: entre a migration e o app novo, o painel publicado ficaria sem acesso ao banco.
- **Supabase local**: o TOTP foi ligado no [`supabase/config.toml`](../supabase/config.toml). Na produção, o TOTP vem ligado por padrão em todo projeto e é gratuito (documentação do Supabase) [F]; conferir antes de publicar (§3).

## 2. Comportamentos confirmados no ambiente local [F]

Testes: [`tests/e2e/painel-segundo-fator.mjs`](../tests/e2e/painel-segundo-fator.mjs) (23 verificações), [`supabase/tests/segundo_fator.sql`](../supabase/tests/segundo_fator.sql) e [`tests/unit/segundo-fator.test.ts`](../tests/unit/segundo-fator.test.ts).

1. **Ativar o fator encerra as outras sessões da conta que estão só com a senha.** É o Auth que faz isso, ao confirmar um fator.
   - A renovação delas passa a falhar (`refresh_token_not_found`).
   - O token já emitido de uma delas deixa de valer como administração no banco **na hora**, porque `is_admin()` confere o fator.
   - Por isso, ativar o fator resolve o principal problema do SEC-18 (as sessões antigas de abril a junho) sem uma revogação à parte.
2. Com o fator, uma entrada nova só com a senha (aal1):
   - não abre o painel;
   - não passa por `is_admin()`;
   - não cadastra nem remove fator: o Auth responde 403 e 422 (`insufficient_aal`).
3. Remover o aplicativo que a sessão usou por último rebaixa a sessão para aal1, e o painel pede o código de outro aplicativo.
4. O Auth aceita o mesmo código mais de uma vez dentro da janela de 30 s e também o da janela anterior. É uma limitação do Supabase, sem efeito prático aqui [I].
5. Sem os fatores (removidos no banco, como na recuperação do §5), a entrada seguinte volta à ativação.

## 3. Antes de publicar

1. **TOTP ligado na produção:** nas configurações de Multi-Factor do Auth, no painel do Supabase, o aplicativo autenticador (TOTP) com cadastro e verificação ligados. Pela Management API, os campos `mfa_totp_enroll_enabled` e `mfa_totp_verify_enabled` da configuração do Auth, lendo só esses dois (a resposta traz outros dados de configuração). É só leitura, mas pede acesso à produção.
2. **Contas de administração:** as duas confirmadas pela Ana em 2026-12-16. Quem usa cada uma tem um aplicativo autenticador instalado. [R] Ter também um segundo aparelho ou um gerenciador de senhas com TOTP, para o segundo aplicativo (§5).
3. **A raiz da recuperação protegida:**
   - a conta dona do projeto no Supabase, que remove fatores em caso de perda, precisa ter a própria verificação em duas etapas ligada;
   - vale o mesmo para o GitHub e a Vercel.
4. **Backup e linha de base**, como nas publicações anteriores.

## 4. Ordem de publicação

1. **Migrations** (`20261228000000` a `20261228000002`). Ninguém tem fator ainda, então `is_admin()` continua aceitando as sessões atuais, e o painel publicado segue funcionando entre a migration e o deploy.
2. **Deploy do app.** A partir daqui, o painel leva cada conta de administração à ativação.
3. **Ativação nas duas contas, no mesmo dia:**
   - cada pessoa entra com a senha e ativa em até 15 minutos;
   - **efeito:** as outras sessões daquela conta, inclusive as antigas sem uso, são encerradas, e os outros aparelhos precisam entrar de novo, com o código;
   - [R] cadastrar logo um segundo aplicativo, na página Segurança.
4. **Conferência, só de leitura:**
   - fatores verificados por conta de administração;
   - nenhuma sessão aal1 restante dessas contas.
5. **Conta que não for usada:**
   - até ativar, as sessões antigas dela não abrem o painel (vão para a ativação, que pede a senha recente);
   - pela API direta, com um token dessas sessões, ela ainda vale como administração, como hoje;
   - para fechar esse caminho, ativar o fator nela ou encerrar as sessões dela, com autorização.

## 5. Recuperação de acesso

| Situação | Como recuperar |
|---|---|
| Perdeu um dos aplicativos | Entra com o outro; na página Segurança, cadastra o novo aparelho e depois remove o perdido |
| Perdeu todos | A dona do projeto no Supabase remove os fatores da conta, pelo SQL Editor ou pela Management API: `DELETE FROM auth.mfa_factors WHERE user_id = '<id da conta>';` (opcional: `DELETE FROM auth.sessions WHERE user_id = '<id>';`). Na entrada seguinte, a pessoa ativa de novo. Testado no local (§2, item 5) |
| Esqueceu a senha | O login do painel não tem "esqueci a senha". A dona do projeto envia a recuperação ou define uma senha nova pelo painel do Supabase (Authentication → Users) |
| Perdeu a senha e o aplicativo | As duas linhas acima, nessa ordem |

[R] Guardar a chave do aplicativo no mesmo gerenciador da senha facilita a recuperação, mas junta os dois fatores num lugar só. Prefira um segundo aparelho.

## 6. Operações pela Management API em nome de uma conta de administração

Na etapa 3a, a configuração foi feita por SQL com a identidade da conta de administração (`request.jwt.claims`). Com o fator ativo, essas declarações precisam incluir `"aal": "aal2"`, senão `is_admin()` recusa. É o equivalente a uma sessão verificada, usado só por quem já tem o acesso de dona do projeto, e cada uso fica registrado no log do diagnóstico.

## 7. Reverter

- **App:** voltar ao deploy anterior. O painel deixa de pedir o código; os fatores cadastrados ficam e não atrapalham.
- **Banco:** recriar `is_admin()` como em `20261207000001_s1_acesso_admin.sql`, com as mesmas permissões (o SQL está no cabeçalho da migration). Reverter só o banco mantém o código nas telas, mas tira a exigência na API.

## 8. O que continua em aberto

- **As sessões continuam sem prazo de validade:**
  - o tempo limite de sessão é recurso do plano Pro (OPS-0);
  - uma sessão aal2 num aparelho esquecido continua válida até alguém sair;
  - o "Sair" do painel encerra todas as sessões da conta.
- **Encerrar as sessões da conta que não ativar o fator** (§4, item 5) depende de autorização.
