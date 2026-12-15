# Procedimento: desativação provisória do PIX e publicação do modo demonstração

**Status:** 2026-12-15. Procedimento revisto depois dos ajustes finais dos revisores. A execução está autorizada (backup, validação da restauração, linha de base, migration com a trava ligada, merge depois das variáveis da Ana, cadastro desligado e conferências), e o resultado fica na §5.
**Contexto:** [`PLANO-PORTFOLIO.md`](PLANO-PORTFOLIO.md) §2 e §3. A implementação está no PR do modo demonstração.

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação.

---

## 1. O que existe e o que cada trava cobre

| Trava | Onde | Cobre | Liga com |
|---|---|---|---|
| **A. Sem `PIX_KEY`** | Variável da Vercel | A versão publicada: o servidor recusa toda compra antes de gravar (item 38) | Remover a variável e publicar de novo |
| **B. Modo demonstração do app** | `NEXT_PUBLIC_MODO_DEMONSTRACAO=1` na Vercel. Na dúvida, demonstração: só a ausência da variável, `""` ou `"0"` deixam vender | A versão publicada com este PR: compra simulada só com dados de exemplo (cliente e endereço, sem consulta de CEP fora do site), nenhum PIX (nem o gravado, nem no painel), nenhum WhatsApp, cadastro recusado no servidor | Variável e um novo deploy |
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
3. Remover `NEXT_PUBLIC_MODO_DEMONSTRACAO` e recolocar `PIX_KEY` e `NEXT_PUBLIC_WHATSAPP_NUMBER` na Vercel, e publicar de novo. Enquanto a chave do banco estiver ligada, nada é vendido.
4. `disable_signup = false`.
5. **Por último**, desligar a chave do banco: `UPDATE public.configuracao_loja SET modo_demonstracao = false;`. `alterado_em` registra a hora.
6. Uma compra real de baixo valor, já com autorização própria.

Nada do fluxo comercial foi removido, e os testes locais continuam exercitando esse fluxo.

## 4. O que este procedimento não resolve (pendências registradas)

- **Dados atuais:** 3 contas, 3 clientes e 14 pedidos de teste cancelados continuam no banco. Trocá-los por dados fictícios é outra decisão, com autorização própria (`PLANO-PORTFOLIO.md` §3).
- **OPS-7:** sem o ping diário, a demonstração pausa em 7 dias.
- **SEC-18:** contas e sessões de admin.
- **COE-30:** textos da vitrine.
