# Procedimento: desativação provisória do PIX e publicação do modo demonstração

**Status:** 2026-12-15. **Publicado.** O modo demonstração está no ar desde 20:16 UTC, com a trava do banco ligada desde 16:16 UTC e o cadastro desligado no Auth. O resultado e o incidente do primeiro build estão na §5.
**Contexto:** [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md) §2 e §3. A implementação está no PR do modo demonstração.

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação.

---

## 1. O que existe e o que cada trava cobre

| Trava | Onde | Cobre | Liga com |
|---|---|---|---|
| **A. Sem `PIX_KEY`** | Variável da Vercel | A versão publicada: o servidor recusa toda compra antes de gravar (item 38) | Remover a variável e publicar de novo |
| **B. Modo demonstração do app** | `MODO_DEMONSTRACAO`, lida pelo servidor em tempo de execução; o navegador segue o servidor (HIG-20, §6). **Seguro por padrão (§7):** num build de produção, só `MODO_DEMONSTRACAO=0` deixa vender; sem a variável, vazia ou com outro valor, demonstração. Em desenvolvimento, vazia ou `"0"` é a loja comum. O nome antigo, `NEXT_PUBLIC_MODO_DEMONSTRACAO`, não tem mais efeito | A versão publicada com este PR: compra simulada só com dados de exemplo (cliente e endereço, sem consulta de CEP fora do site), nenhum PIX (nem o gravado, nem no painel), nenhum WhatsApp, cadastro recusado no servidor | Variável e um novo deploy |
| **C. Chave do banco** | `public.configuracao_loja.modo_demonstracao` (migration `20261218000000`) | **Qualquer versão do app**, inclusive deployments antigos restaurados: o banco recusa pedido novo (EA008). **Na dúvida, recusa:** sem a linha, ou com qualquer valor que não seja `false`. A linha não pode ser apagada nem a tabela esvaziada, e `alterado_em` marca sozinho cada mudança | Um `UPDATE` feito pelo dono do banco |
| **D. Cadastro desligado no Auth** | `disable_signup` do Supabase Auth | Quem chamar a API do Supabase direto, sem passar pelo app | Uma alteração de configuração do Auth |

**[F] Deployments antigos (verificado em 2026-12-15):** os endereços próprios dos 6 últimos deployments de produção redirecionam para o login da Vercel (proteção de deployments). Só o domínio `essencia-arte.vercel.app` é público. O que ainda fica de fora:
- uma restauração de versão antiga ("Instant Rollback" ou "Promote");
- o desligamento dessa proteção.

A trava C cobre os dois casos. As variáveis da Vercel valem só para deploys novos: um deployment antigo guarda as da época, inclusive a `PIX_KEY`.

## 2. Procedimento A: desativação provisória do PIX (sem código; pode vir antes do resto)

Quem faz: a Ana, no painel da Vercel. Não precisa do PR.

1. **Antes:** abrir `/admin/pedidos` e anotar que não há alerta "PIX com problema".
2. **Vercel → Settings → Environment Variables:** remover `PIX_KEY` de **Production**.
   - [R] Remover também `NEXT_PUBLIC_WHATSAPP_NUMBER`. Ele entra no código enviado ao navegador, então qualquer pessoa consegue ler o número, mesmo sem clicar. Sem ele, os botões abrem o WhatsApp sem destino.
3. **Deployments → último deploy de produção → Redeploy.** Sem isso, a mudança não vale.
4. **Conferir, só lendo:** em `/admin/pedidos`, o alerta "PIX com problema: o site não está aceitando pedidos" aparece. **Não** fazer compra de teste em produção.
5. **Reverter:** recolocar as variáveis e publicar de novo.

**Limite:** a mensagem ao cliente ainda fala em WhatsApp, e a montagem e a sacola funcionam normalmente até a recusa final.

## 3. Procedimento B: publicação do modo demonstração

Ordem pensada para que nenhuma etapa intermediária mude o comportamento por acidente. **Cada passo com escrita precisa da autorização da Ana.**

| Passo | O quê | Quem | Efeito até o passo seguinte |
|---|---|---|---|
| 1 | Linha de base (`pnpm linha-de-base`) e backup completo (`pnpm backup:completo`) | Claude, com autorização | Nenhum (só leitura e cópia fora do repositório) |
| 2 | **Migration e trava ligada na mesma transação:** um POST único à Management API, com uma trava no início (o histórico tem as 26 migrations atuais e a tabela ainda não existe), a migration, o registro dela no histórico e o `UPDATE ... SET modo_demonstracao = true`. **A trava liga antes da publicação do app**, sem janela para pedidos reais (ajuste dos revisores). Ensaiado antes numa restauração local da estrutura de produção | Claude, autorizado | O banco recusa pedido novo. [F] O app publicado hoje trata o EA008 como recusa definitiva: "Não foi possível registrar o pedido agora. Nada foi gravado", sem repetir |
| 3 | Vercel, **Production**: criar `NEXT_PUBLIC_MODO_DEMONSTRACAO=1`; remover `PIX_KEY` e `NEXT_PUBLIC_WHATSAPP_NUMBER` | Ana | Nenhum até o próximo deploy |
| 4 | Merge do PR na `main`, depois da confirmação da Ana sobre o passo 3 e com as verificações do PR aprovadas. O deploy sai já em modo demonstração | Claude, autorizado | A loja publicada vira demonstração |
| 5 | Auth: `disable_signup = true`, só essa chave, com a configuração gravada antes e depois, como no SEC-15 | Claude, autorizado | A API do Supabase também recusa cadastro. O login dos admins continua funcionando |

**Conferências depois do passo 5 (sem escrita):**
- `/` mostra a faixa "Loja de demonstração", e `/demonstracao` responde 200.
- O código enviado ao navegador não contém o número da loja. Conferido por comparação, sem imprimir o número.
- Uma compra simulada no navegador termina em "Pedido simulado!", com código `DEMO-` e sem PIX. A impressão do banco (pedidos, itens, clientes, contas, origens, livro e estoque) fica igual antes e depois. Essa compra só lê o catálogo.
- No banco: `configuracao_loja.modo_demonstracao = true`.
- No Auth: `disable_signup = true` na configuração pública.
- **A Ana confere** em `/admin/pedidos` o aviso "Modo demonstração: a loja não aceita pedidos nem gera PIX".
- Linha de base: muda só o que a migration acrescentou.

**Reativação comercial controlada:** só por decisão registrada da Ana, com autorização para cada passo. Ordem:
1. Conferir o motivo e os requisitos que estavam adiados (OPS-11, OPS-12 e OPS-13).
2. Linha de base e backup.
3. **Definir `MODO_DEMONSTRACAO=0`, explícito,** em Production (sem ela, a publicação continua em demonstração: §7), recolocar `PIX_KEY` e `NEXT_PUBLIC_WHATSAPP_NUMBER` na Vercel e publicar de novo. Enquanto a chave do banco estiver ligada, nada é vendido.
4. `disable_signup = false`.
5. **Por último**, desligar a chave do banco: `UPDATE public.configuracao_loja SET modo_demonstracao = false;`. `alterado_em` registra a hora.
6. Uma compra real de baixo valor, já com autorização própria.

Nada do fluxo comercial foi removido, e os testes locais continuam exercitando esse fluxo.

## 4. O que este procedimento não resolve (pendências registradas)

- **Dados atuais:** 3 contas, 3 clientes e 14 pedidos de teste cancelados continuam no banco. Trocá-los por dados fictícios é outra decisão, com autorização própria (`PLANO-PORTFOLIO.md` §3). **Anonimizados em 2026-12-16** (`PROCEDIMENTO-ANONIMIZACAO.md`).
- **OPS-7:** sem o ping diário, a demonstração pausa em 7 dias. **Conferido em 2026-12-21** (diagnóstico, OPS-7).
- **SEC-18:** sessões de admin. As contas já estão decididas: a Ana confirmou a manutenção das duas contas de administração (2026-12-16).
- **COE-30:** textos da vitrine. Desde 2026-12-21, na etapa do conteúdo do catálogo (diagnóstico §0).

## 5. Resultado da publicação (2026-12-15) [F]

| Hora (UTC) | Passo | Evidência |
|---|---|---|
| 16:11 | Backup completo | `completo-producao-2026-12-15-16-11-59-ccca`: 48 tabelas e 419 linhas conferidas contra o banco |
| 16:15 | Validação da restauração (só a estrutura, num Supabase local descartável) | 18 de 18 verificações |
| 16:15 | Linha de base | 26 migrations, 16 tabelas, 3 contas |
| 16:16 | Ensaio local da aplicação: estado da produção recriado numa transação desfeita, o mesmo SQL aplicado e um pedido de teste recusado com EA008 | O banco local voltou ao estado anterior |
| 16:16:35 | **Migration e trava ligada**, num POST único com trava de pré-condições (26 migrations, `create_order_from_cart` da 39b, nomes livres) | HTTP 201. A linha de base mudou **só** no que a migration acrescentou, e o código das funções é igual ao local (md5) |
| ~20:10 | A Ana criou `NEXT_PUBLIC_MODO_DEMONSTRACAO=1` em Production. `PIX_KEY` e/ou `NEXT_PUBLIC_WHATSAPP_NUMBER` foram mantidas (decisão dela) | Resposta da Ana |
| ~20:12 | Merge do PR #57 (`d986627`), depois das verificações aprovadas (segredos e prévia) | Deploy concluído |
| 20:13:26 | `disable_signup = true` no Auth | Das 244 chaves, só ela mudou; configuração pública com `disable_signup: true`; serviço saudável (200) |
| ~20:16 | **Novo build** (commit vazio `c8fedab`), por causa do incidente abaixo | O código do navegador passou a conter o modo demonstração |
| 20:17 | Conferências finais | 6 de 6 (abaixo); linha de base sem nenhuma mudança desde 16:16 |

**Incidente: o primeiro build saiu sem a variável no navegador.**
- **Sintoma [F]:** o servidor renderizava a página em modo demonstração, porque lê a variável em tempo de execução. O código enviado ao navegador, porém, foi compilado **sem** ela: nenhum trecho da demonstração nos arquivos JS. Depois da hidratação, a interface voltava a ser a comercial (links de WhatsApp, consulta de CEP no ViaCEP, campos editáveis).
- **Causa [I]:** a variável não estava disponível no momento do build. Por exemplo, foi criada enquanto ele rodava.
- **Exposição [F]:** cerca de 4 minutos. As travas do servidor (compra recusada, nenhum PIX, cadastro recusado) e a trava do banco seguraram tudo. A linha de base mostra que nada foi gravado desde 16:16.
- **Correção:** um build novo, com a variável presente. Conferido nos arquivos JS e no navegador.
- **Prevenção:** registrada como HIG-20, para a flag do navegador seguir a do servidor em tempo de execução.

**Conferências finais (produção, guarda na rede do navegador: só ações de leitura e `simularCompra`; nada de escrita no Supabase; WhatsApp e ViaCEP bloqueados):**
- **Computador e iPhone:**
  - a faixa da demonstração aparece;
  - os dados de exemplo estão travados;
  - o "Pedido simulado" sai com código `DEMO-`;
  - nenhum PIX na página (nem "000201", nem "br.gov.bcb.pix").
- **Correios:** CEP de exemplo, sem nenhuma consulta de CEP fora do site.
- **Cadastro:** aviso na tela e botão desativado. `/demonstracao` responde 200.
- **Ações chamadas:** só `getCartProductImages` e `simularCompra`. Nada foi bloqueado e não houve erro de JavaScript.
- **Banco:** linha de base igual antes e depois. A trava continua ligada, com 14 pedidos, 3 contas e 3 clientes, como antes.
- **Número do WhatsApp:** o número do `.env.local` não aparece no HTML nem nos 16 arquivos JS da página inicial. [I] Ou a variável foi removida na Vercel, ou lá o valor é outro.

**O que ainda depende da Ana:**
- **Painel:** em `/admin/pedidos`, o aviso "Modo demonstração"; na página de um pedido antigo, "o PIX gravado neste pedido não é exibido".
- [R] **Vercel:** remover `PIX_KEY` e `NEXT_PUBLIC_WHATSAPP_NUMBER`. Na demonstração, o app não as usa: a chave fica só no servidor, e o número entraria no código do navegador.

## 6. HIG-20: uma fonte só para o modo (correção preparada, não publicada)

**O problema, reproduzido no local [F]** (`pnpm test:hidratacao`, antes da correção):
- **Build sem a variável e servidor com ela** (o incidente): o HTML vem com a faixa, mas o React acusa o erro #418 (divergência de hidratação) e redesenha a loja comercial no navegador. Passaram 1 de 5 verificações.
- **O inverso:** com a variável no build, o servidor também usa o valor do build e ignora a configuração em execução.
- **Causa [F]:** com o prefixo `NEXT_PUBLIC_`, o Next troca a leitura pelo valor do build no navegador e, quando há valor, também no servidor, até no acesso `process.env[nome]` (conferido no código compilado). Sem valor no build, o servidor lê em tempo de execução. Por isso servidor e navegador interpretavam a variável cada um do seu jeito.

**A correção:**
- O **servidor** decide, em tempo de execução, pela variável `MODO_DEMONSTRACAO`, sem o prefixo, que o Next nunca troca.
- O **layout raiz** fica dinâmico (`connection()`) e grava a decisão no `<html>` (`data-modo-demonstracao`). Assim nenhuma página guarda o modo fixado no build.
- O **navegador** só lê o atributo: sem ele, demonstração. Ele nunca lê a variável.
- **Transição:** sem `MODO_DEMONSTRACAO`, vale a antiga `NEXT_PUBLIC_MODO_DEMONSTRACAO`, lida só no servidor. Por isso a correção pode ser publicada **sem mudar nada na Vercel**: a produção continua em demonstração.
- As travas do servidor e do banco não mudam.

**Testes [F] (local):**
- `pnpm test:hidratacao`: 13 de 13. Inclui o cenário exato do incidente, a variável nova, a ausência e a transição, sem erro de hidratação em nenhum.
- Unidade: 278 de 278, com uma guarda: só `src/lib/demonstracao.ts` lê o nome antigo, e ninguém lê a variável fora dele.
- Modo demonstração: 14 de 14. Trava do banco: 3 de 3. Banco: 316 de 316.
- Suítes comerciais sem falha.
- No código compilado: o servidor lê `process.env["MODO_DEMONSTRACAO"]` em tempo de execução, e a única página pré-renderizada é a de erro global, que tem o próprio `<html>`.

**Publicação (depende da revisão do PR), sem mudança na Vercel:**
1. Merge do PR. A produção segue em demonstração pela transição.
2. Conferir: o `<html>` com `data-modo-demonstracao="1"`, a faixa depois da hidratação, nenhum erro #418 e a compra simulada com a linha de base igual.

**Depois, para encerrar a transição (Ana, na Vercel, e um PR pequeno):**
1. Criar `MODO_DEMONSTRACAO=1` em Production e publicar de novo.
2. Conferir o `<html>` com "1".
3. Remover `NEXT_PUBLIC_MODO_DEMONSTRACAO`.
4. Num PR, retirar a transição de `src/lib/demonstracao.ts`.

**Substituído em 2026-12-21 pela §7:** com o padrão seguro, a transição sai do código sem depender da ordem dos passos na Vercel.

## 7. HIG-20, seguro por padrão (2026-12-21; aprovado pela Ana e pelos revisores, opção B)

**A regra (`src/lib/demonstracao.ts`):**

| Ambiente | Sem a variável, ou vazia | `0` | Qualquer outro valor (`1`, `true`, `sim`, `00`, `false`…) |
|---|---|---|---|
| Build de produção: Vercel (produção e prévias) e `next start` | **Demonstração** | Loja comum | Demonstração |
| Desenvolvimento e testes: `next dev`, `pnpm dev:local`, Vitest | Loja comum | Loja comum | Demonstração |

- **"Publicado"** sai do `NODE_ENV`, que o Next fixa no build. Não depende da hospedagem nem das variáveis de sistema da Vercel. As prévias, que usam o banco de produção, ficam protegidas pela mesma regra.
- **Uma regra para os dois caminhos:** sem argumento, e com `env` (o PIX passa o `process.env` explicitamente). Um teste confere que, publicado e sem a variável, nem a compra nem o PIX funcionam.
- **O nome antigo**, `NEXT_PUBLIC_MODO_DEMONSTRACAO`, não é lido em lugar nenhum (um teste confere): com `0`, ele não habilita a loja; com `1`, não muda nada.
- **A trava do banco (C) não muda:** continua independente do app.
- **Testes locais do fluxo comercial:** inalterados no `pnpm dev:local`. Num build de produção local (`next start`), passam a declarar `MODO_DEMONSTRACAO=0`, como o `test:hidratacao` faz.

**Testes [F] (local):**
- unidade: os dois regimes com a ausência, vazios, `0` com espaços e oito valores digitados errado; o caminho do PIX; o nome antigo sem efeito. Controle negativo: com o módulo anterior, os 5 testes novos falham;
- `test:hidratacao` 19/19, com dois builds de produção e sete execuções: sem a variável, vazia e só com o nome antigo `0` dão demonstração; `0` explícito dá loja comum, inclusive com o nome antigo no build; nenhuma divergência de hidratação;
- `test:demonstracao` 16/16; `test:demonstracao --trava-banco` 4/4 (o app comum, sem a variável, recebe a recusa do banco);
- `test:checkout` 21/21 no app comum (o fluxo comercial local continua inteiro).

**Antes de publicar (Ana, na Vercel, só olhar):** em Production e em Preview, inclusive as variáveis marcadas para todos os ambientes:
1. `MODO_DEMONSTRACAO` não pode estar com `0`. Ausente ou `1`: tanto faz, os dois dão demonstração.
2. `NODE_ENV` não deve estar definida: um valor próprio poderia mudar o regime do build [I]. O Next fixa `production` no `next build`, e é isso que a regra usa.
3. `NEXT_PUBLIC_MODO_DEMONSTRACAO`: indiferente. Pode ser apagada quando quiser, sem nova publicação.

**Depois de publicar:** o `<html>` com `"1"`, a loja 12/12 (compra simulada) e a linha de base igual. **Prova opcional do padrão seguro:** a Ana retira a variável só em Preview e abre a prévia de um PR qualquer: tem de mostrar a demonstração.

**Resultado da publicação (2026-12-21) [F]:**
- **Vercel, sem mudança:** sem `MODO_DEMONSTRACAO` nem `NODE_ENV`; a variável antiga vale `1`, só em Production, e não tem mais efeito.
- **Prévia do PR #89:** a demonstração apareceu (HTTP 200, `data-modo-demonstracao="1"`, faixa), sem variável nenhuma.
- **Produção:**
  - #89 em `ec5b65c`, publicado às 21:59:20 UTC;
  - `<html>` com `"1"`, pelo padrão seguro;
  - loja 12/12 e as conferências da vitrine 5/5;
  - linha de base igual antes e depois.
- **Limpeza opcional (Ana, quando quiser, sem nova publicação):** apagar `NEXT_PUBLIC_MODO_DEMONSTRACAO` da Vercel. Criar `MODO_DEMONSTRACAO=1` também é opcional, porque a ausência já é demonstração.

