# Proposta: varredura de segredos antes de tornar o repositório privado (SEC-16)

**Status:** 2026-12-14. **Camadas 1 e 2 aprovadas e implementadas** (resultados na §7). A camada 3 foi adiada. A mudança de visibilidade continua precisando de autorização própria.
**Pedido:** substituir a proteção do GitHub contra vazamento de segredos, que deixa de existir quando o repositório fica privado, por Gitleaks ou alternativa equivalente, gratuita e de baixa manutenção, já funcionando antes da mudança de visibilidade.
**Contexto:** [`PLANO-VALIDACAO-FUNCIONAL.md`](PLANO-VALIDACAO-FUNCIONAL.md) §10.2 e SEC-16 no [diagnóstico](../DIAGNOSTICO-E-PLANO.md).

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação.

---

## 1. O que existe hoje e o que se perde

| Proteção | Hoje (repositório público) | Privado, conta pessoal, GitHub Free |
|---|---|---|
| Varredura de segredos (alertas) | Ligada. 0 alertas abertos e 0 resolvidos (2026-12-14) | **Some.** O GitHub Secret Protection é pago e só existe para contas Team ou Enterprise Cloud |
| Bloqueio de push com segredo | Ligado | **Some** |
| Proteção de branch e rulesets | Disponíveis, mas não usadas | **Indisponíveis.** Nenhuma verificação pode ser obrigatória para o merge |
| GitHub Actions | Gratuito | US$ 12 por mês incluídos (cerca de 2.000 minutos em Linux, a US$ 0,006 por minuto). **Sem forma de pagamento cadastrada, o uso é bloqueado quando o valor acaba, sem cobrança** |

[F] Fontes: documentação do GitHub ("About GitHub Advanced Security", "About protected branches", "About rulesets", "GitHub Actions billing") e API do GitHub.

**Estado do repositório [F], 2026-12-14:**
- Uma busca por padrões de chave (JWT, chaves do Supabase, chaves privadas, tokens do GitHub, da AWS e do Stripe) nos arquivos atuais e nos 82 commits não achou nada.
- O `.env.example` só tem nomes de variáveis, sem valores sensíveis.
- O projeto não tem hook, pasta `.github`, husky nem pre-commit.

Essa busca não substitui a varredura completa do Gitleaks (§5, passo 1).

## 2. Requisitos

- **Custo:** gratuito, sem conta nova e sem enviar código ou achados a serviços de terceiros.
- **Manutenção:** baixa, sem servidor nem chave de licença.
- **Cobertura:** os dois caminhos por onde o código entra no repositório:
  - commits locais, feitos pelo Claude Code e pelo Antigravity;
  - o que chega ao GitHub por outros meios, como uma edição no site ou um `--no-verify`.
- **Sigilo:** nenhum valor de segredo aparece em logs (opção `--redact`).
- **Prazo:** funcionando e testada antes da mudança de visibilidade.

## 3. Proposta [R]: Gitleaks em duas camadas, mais uma opcional

**Ferramenta [F]:** Gitleaks 8.30.1, de 2026-03-21.
- Licença MIT; é um binário único, que não precisa de conta nem de serviço externo.
- Os comandos atuais são `gitleaks git` e `gitleaks dir`. Os antigos `detect` e `protect` foram descontinuados na 8.19.

### 3.1 Camada 1: antes do commit, na máquina da Ana

- **O que faz:** um hook versionado em `.githooks/pre-commit` (cerca de 15 linhas de shell) roda `gitleaks git --pre-commit --staged --redact --no-banner` e recusa o commit se achar algo.
- **Sem o Gitleaks instalado:** o hook recusa o commit e explica como instalar. [R] Essa falha fechada evita a falsa sensação de proteção.
- **Ativação:** `brew install gitleaks` e `git config core.hooksPath .githooks`, uma vez em cada clone.
  - O Git não ativa hooks sozinho.
  - Não proponho ativar pelo `pnpm install`, porque esse comando também roda no build da Vercel.
- **Cobertura [I]:** vale para o Claude Code e o Antigravity se os dois trabalham nesta mesma pasta. A Ana confirma.
- **Limite [F]:** `git commit --no-verify` pula o hook, e uma edição feita direto no site do GitHub não passa por ele. A camada 2 cobre esses casos.

### 3.2 Camada 2: no GitHub, a cada push e PR

**O workflow `.github/workflows/segredos.yml`:**
- roda em todo `push` (de qualquer branch) e em todo `pull_request`;
- tem só `permissions: contents: read` e não usa nenhum segredo;
- usa `actions/checkout` fixado por hash, com o histórico completo;
- baixa o Gitleaks 8.30.1 do GitHub Releases e confere o SHA-256 fixado no próprio workflow;
- faz um **autoteste:** gera um segredo sintético numa pasta temporária, fora do repositório, e exige que o Gitleaks o detecte. Isso prova que o binário e as regras funcionam, sem gravar segredo no Git;
- varre o **histórico inteiro** com `--redact`. São 82 commits e 5,9 MB, o que leva segundos. Varrer tudo é mais simples e mais seguro do que calcular intervalos de commits.

**Por que não a gitleaks-action oficial [F]:**
- desde a v2, ela não tem licença MIT;
- em conta pessoal ela não pede chave, mas passaria a pedir se o repositório fosse para uma organização;
- ela roda código de terceiros com o token do workflow.

Chamar o binário direto evita os três problemas, com o mesmo motor de busca.

**Custo:**
- [I] Menos de 1 minuto por execução. Com 100 a 200 execuções por mês, o gasto fica em torno de US$ 0,60 a 1,20, dentro dos US$ 12 incluídos.
- [F] Sem forma de pagamento cadastrada, não há como haver cobrança.
- A Ana confere no Billing do GitHub se existe forma de pagamento. Se existir, define orçamento zero para o Actions.

**Limite: a verificação não pode ser obrigatória [F].** Num repositório privado do plano gratuito, ela só avisa: o PR mostra a falha e o GitHub manda e-mail.
- [R] Regra de processo: nenhum merge na `main` com a verificação "segredos" falhando ou pendente. Antes de cada merge, confiro `gh pr checks`.
- Tornar a verificação obrigatória exigiria o GitHub Pro (US$ 4 por mês). Não recomendo agora.

**Limite: ela detecta depois do push.**
- Num repositório privado, só quem tem acesso veria o segredo.
- Mas a Vercel publica o que chega à `main`. Um segredo que vá parar no código do navegador fica público, seja qual for a visibilidade do repositório.
- **Diante de um achado real, troque o segredo primeiro.** Apagar o commit não basta.

### 3.3 Camada 3 (opcional): dados da loja que não são credenciais

- O Gitleaks procura credenciais. Ele não reconhece o número do WhatsApp, a chave PIX nem os e-mails, que a regra do projeto ("nada sensível no Git") também protege.
- **Proposta:** um arquivo de regras só local, fora do repositório (`~/.config/essencia-arte/gitleaks-local.toml`, com permissão 600), com os valores exatos. Quando o arquivo existe, o hook faz uma segunda verificação com ele.
  - Os valores nunca vão para o Git.
  - Não surge cópia nova de dado sensível: esses valores já estão no `.env.local` da mesma máquina.
- **Limite:** a camada 2 não tem esse arquivo.
- **[R] Incluir.** O custo é um arquivo, e ele cobre o tipo de vazamento mais provável neste projeto.

## 4. Alternativas consideradas

| Opção | Por que não |
|---|---|
| Manter o repositório público | Contraria a decisão do SEC-16 |
| GitHub Secret Protection | Pago e só para contas Team ou Enterprise Cloud. Exigiria passar o repositório para uma organização, o que tira o direito ao Vercel Hobby (OPS-11) |
| TruffleHog | Licença AGPL-3.0. O diferencial é checar se a chave funciona, tentando usá-la no serviço que a emitiu (dá para desligar). É mais pesado do que precisamos |
| detect-secrets (Yelp) | Licença Apache-2.0, mas exige Python e um arquivo de linha de base que precisa ser mantido a cada mudança |
| Frameworks pre-commit ou husky | Mais uma dependência (Python ou npm) só para instalar um hook de 15 linhas |
| gitleaks-action | §3.2 |

## 5. Implementação, depois de aprovada

1. **Varredura completa.** Instalar o Gitleaks no Mac da Ana (Homebrew) e varrer o histórico completo com `--redact`, com o relatório fora do repositório.
   - Esperado: 0 achados (§1).
   - Achado real: trocar o segredo e registrar.
   - Falso positivo: registrar no `.gitleaksignore` pela impressão digital do achado, nunca pelo valor.
2. **Um PR** com `.githooks/pre-commit`, `.github/workflows/segredos.yml` e uma seção no README: instalar, ativar e o que fazer diante de um achado. Nada muda no app, no banco ou na Vercel.
3. **Testes, sem nenhum segredo real:**
   - Hook, num repositório temporário fora do projeto:
     - um arquivo com token sintético é recusado;
     - sem esse arquivo, o commit passa;
     - sem o Gitleaks instalado, o commit é recusado com a mensagem de instalação.
   - CI:
     - o autoteste detecta o sintético;
     - a varredura passa no PR e na `main`.
   - Os logs não mostram valores.
4. **Ativar o hook no clone da Ana** e registrar.
5. **Só então mudar a visibilidade**, seguindo o roteiro do SEC-16 (§10.2 do plano) e junto com o OPS-11. Depois, conferir o deploy da Vercel e o acesso do conector do GitHub usado pelo ChatGPT.

**Critérios de aceite:**
- os testes do passo 3 passam;
- a varredura do histórico está tratada;
- o custo é zero;
- a verificação já rodou em pelo menos um PR real antes da mudança de visibilidade.

**Manutenção:** atualizar a versão do Gitleaks uma ou duas vezes por ano. Isso significa trocar a versão e o hash no workflow e rodar `brew upgrade` no Mac. Não há servidor, conta nem chave.

## 6. O que depende da Ana

- Aprovar a proposta: as camadas 1 e 2 e, se quiser, a 3.
- Confirmar que o Claude Code e o Antigravity trabalham nesta mesma pasta.
- No Billing do GitHub, conferir se há forma de pagamento. Se houver, definir orçamento zero para o Actions.

## 7. Implementação (2026-12-14)

Aprovada para as camadas 1 e 2. A camada 3 ficou adiada.

### 7.1 Ambientes de trabalho encontrados [F]

Procurei, nesta máquina, todos os clones do repositório e os editores e agentes que apontam para eles. Não parti do pressuposto de que todos usam a mesma pasta.

| Ambiente | Situação | Hook |
|---|---|---|
| Clone `~/Code/EssenciaArte/essencia-arte` | **Em uso:** Claude Code e Antigravity IDE (último uso em 2026-12-14). Uma única árvore de trabalho | **Ativado e verificado:** `pnpm segredos:verificar` com 6 de 6 OK |
| Clone `~/Documents/EssenciaArte/essencia-arte` | **Parado:** último commit em 2026-04-29, com **6** arquivos alterados sem commit e **40** não versionados (corrigido em 2026-12-15: a primeira leitura cortou a lista), e uma referência corrompida ("main 2"). Investigação em [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md) §11. Não tem commits sem envio. Só editores e agentes usados até maio apontam para ele | **Não ativado:** essa cópia nem tem o hook, e atualizá-la mexeria nas alterações sem commit. A Ana decide entre arquivá-la e atualizá-la. Se algo for enviado a partir dela, o workflow pega |
| ChatGPT | Lê pelo conector do GitHub e não grava (informado pelos revisores) | Não se aplica |
| GitHub (merges por squash, edições pelo site) | Não passam por hook local | Cobertos pelo workflow |

### 7.2 Varredura inicial do histórico [F]

| Alvo | Cobertura | Achados |
|---|---|---|
| GitHub (cópia espelho) | 15 branches, 54 refs de PR (inclusive de branches já apagadas) e nenhuma tag; 187 commits analisados | 0 |
| Clone em uso | Todas as refs e o reflog; 219 commits analisados | 0 |
| Clone antigo | Alterações sem commit | 0 |

Os relatórios, com os valores ocultos, estão em `../backups/segredos-varredura-<data>/`, fora do repositório (pasta 700, arquivos 600).

### 7.3 O que foi implementado

**Arquivos:**
- `.githooks/pre-commit`;
- `.github/workflows/segredos.yml`;
- `scripts/verificar-segredos.sh` (`pnpm segredos:verificar`);
- as regras no README e no `AGENTS.md`.

**Diferenças em relação à §3:**
- **Gatilho:** o workflow roda em `push` e sob demanda, sem `pull_request`. A verificação fica ligada ao commit e aparece no PR do mesmo jeito. Assim, cada envio roda uma vez, não duas.
- **Cobertura:** o workflow varre todas as branches, tags e **refs de PR**, e não só a branch enviada. As refs de PR guardam 64 commits de branches já apagadas, que o GitHub continua servindo. O token, só de leitura, é usado apenas para baixá-las.
- **Concorrência:** um envio novo na mesma branch cancela a execução anterior. Como cada execução varre tudo, nada fica sem verificação, mas uma execução intermediária pode aparecer como "cancelada". A regra de merge vale para o último commit.
- **Ativação verificável:** `pnpm segredos:verificar`, pedido dos revisores.

**Dependências fixadas e limites:**
- runner `ubuntu-24.04`;
- `actions/checkout` v7.0.1 pelo hash de commit;
- Gitleaks 8.30.1 pelo SHA-256, conferido em três fontes: o arquivo de checksums da release, o download e o resumo do GitHub;
- permissão `contents: read`, sem credencial persistida;
- limite de 5 minutos.

### 7.4 Testes [F]

**Hook, com `git commit` real num repositório temporário:**
- o commit limpo é aceito;
- o commit com segredo sintético é recusado (regra `github-pat`), sem o valor na saída;
- a recusa se repete com o PATH mínimo de um cliente gráfico (`/usr/bin:/bin`);
- sem o Gitleaks instalado (link do Homebrew removido por instantes e restaurado), o commit é recusado com a instrução de instalação.

**`pnpm segredos:verificar` no clone em uso:**
- antes da ativação: 2 falhas, como esperado;
- depois da ativação: 6 de 6 OK;
- o teste não altera o índice nem os objetos do repositório (contagem e hash iguais antes e depois).

**Commits deste PR:** passaram pelo hook.

**Workflow no GitHub:**

| Execução | Commit | Resultado | Duração |
|---|---|---|---|
| 1ª | `fd0cb3f` | Sucesso: checksum OK, autoteste OK, 124 commits analisados | 6 s |
| 2ª, com as refs de PR | `51c89d8` | Sucesso: 54 refs de PR, 194 commits a varrer, 189 analisados, nenhum achado | 6 s |

Nos logs não há nenhum valor de segredo nem de token.

### 7.5 Cobrança do Actions

- **Hoje [F]:** com o repositório público, o Actions não custa nada.
- **No privado [F]:** o plano inclui US$ 12 por mês. Cada execução é cobrada como 1 minuto (US$ 0,006).
- **Estimativa [I]:** houve 40 envios nos últimos 30 dias (API de eventos do GitHub), o que dá cerca de US$ 0,24 por mês, 2% do valor incluído.
- **Sem forma de pagamento cadastrada [F]:** o uso é bloqueado quando o valor incluído acaba, e não há cobrança.
- **Confirmação pendente:** a API de cobrança exige uma permissão que o token atual não tem, e ampliar o token seria mudar uma credencial. **A Ana confere** em Settings → Billing and licensing se há forma de pagamento e, se houver, o orçamento do Actions. **Isso é pré-condição para a mudança de visibilidade.**
