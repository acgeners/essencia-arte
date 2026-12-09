# Essência & Arte — Diagnóstico & Plano de Ação

> Documento de acompanhamento. Última atualização: **2026-12-07**.
> Consolida a auditoria de consultoria (coerência, eficiência, UI, layout, navegação/renderização) **+** a decisão de **descartar a integração Asaas** e seguir **somente com PIX** (QR/copia-e-cola estático com valor e recebedor corretos).
>
> **Legenda de status:** ⬜ Pendente · 🟦 Em andamento · ✅ Feito · ➖ Removido do escopo
> **Legenda de severidade:** 🔴 Alta · 🟡 Média · 🟢 Baixa

---

## 0. Situação em 2026-12-08 (comece por aqui)

**Feito:** Fases 0, 1, 2 (4/6) e 3A na `main` (PRs #1 a #6). Banco de produção sincronizado com as migrations em 2026-12-07. Placar do plano original: **19 de 29 ações concluídas**, 1 adiada (14) e 9 pendentes (17; 3B: 18, 19, 24; Fase 4: 25 a 29). Somam-se 5 ações da Fase S (30 a 34).

**Novo nesta revisão (2026-12-07/08):**
- ✅ **Primeiro teste de compra em produção (2026-12-08, pela usuária):** pedido criado com código, valores conferidos no banco, PIX lido no app do banco, acompanhamento pelo código, pedido aberto e cancelado no painel, estoque devolvido. O teste revelou três bugs antigos que impediam a compra ou a gestão, todos corrigidos e no ar: wizard desfazia as escolhas (**COE-10**, #12), adicionais não abriam (**COE-11**, #13) e o painel não abria nenhum pedido (**COE-12**, #14). PIX configurado na Vercel (**OPS-1**). Não testado: "Confirmar pagamento" no painel.
- ✅ **Fase S (segurança do banco) concluída** (PRs #7, #9 e #10, aplicados em produção em 2026-12-07/08): só admin age como admin; pedidos privados com acompanhamento por código longo; pedido só nasce pelo servidor, que valida tudo contra o catálogo e recalcula o frete. `pnpm test:rls`: 66/66 no banco real. Pendente da área: confirmação de e-mail (SEC-5, adiada). Achado no caminho: o endereço de entrega não chega à loja (**COE-9**, antes de vender).
- 🔴 **Segurança do banco (RLS), confirmada em produção:** qualquer usuário logado tem acesso total de admin, qualquer pessoa lê todos os pedidos com dados pessoais, e o cadastro público com e-mail autoconfirmado torna isso explorável em segundos. Ver **§9**. **Recomendação: esta é a próxima frente.**
- 🔴 **O Supabase (plano gratuito) pausa o banco após ~7 dias sem uso:** a loja ficou fora do ar de ~julho até 2026-12-07. Reativado; volta a pausar. Ver **OPS-0**.
- ✅ **Banco sincronizado:** migrations pendentes aplicadas (função de cancelamento corrigida antes, SEC-6), ajustes feitos à mão registrados em migration, tipos regenerados de produção. Ver **OPS-2**.
- ⚠️ **Duas decisões de produto em aberto:** modelo de categorias (**COE-6**, reaberto) e CPF/CNPJ no checkout (**COE-7**).
- Limpeza: 14 módulos sem uso removidos, README e `.env.example` atualizados (HIG-4/HIG-5).

**Ordem recomendada:** em paralelo, decisões COE-6/COE-7 e conferência da Vercel (OPS-1/3/4) → ~~Fase S~~ ✅ → ~~teste de compra~~ ✅ → ~~endereço de entrega no pedido (COE-9)~~ ✅ → emojis do WhatsApp (COE-14) e número da loja na Vercel (OPS-4) → decisão do frete por item (COE-13) → plano Pro ao começar a vender (OPS-0) → Fase 3B (admin) → Fase 4 (performance e polimento).

---

## 1. Contexto / Onde paramos

O e-commerce está **funcional e bem arquitetado**:
wizard de 5 passos (Produto → Modelo → Personalização → Entrega → Resumo) → sacola (`cart-store`) → checkout dentro do `CartDrawer` → `createOrderAction` (recalcula preço **no servidor**, não confia no cliente) → RPC com baixa de estoque.

**Decisão (2026-06-24):** a integração de pagamento **Asaas foi descartada**. O pagamento será **somente PIX estático** (gerar QR Code / copia-e-cola já com o valor correto e a conta de destino). Confirmação de pagamento é **manual no admin** por enquanto.

**Pontos fortes (manter):**
- Preço centralizado numa única função pura `calculatePrice`.
- Separação correta dos clients Supabase (server / browser / service-role nunca vaza pro client).
- `next/image` bem usado com `sizes`/`fill`; `remotePatterns` do Supabase configurados.
- Copy de ajuda do wizard boa ("opcional", "+R$2,00", explicação dos 50%).
- **Gerador EMV-BR de PIX** em [pix.ts](src/lib/pix.ts) (`generatePixPayload`), ligado ao checkout desde a Fase 1.

---

## 2. PIX — situação e o que falta

A parte difícil já existe. PIX estático é problema de **fiação**, não de implementação.

**Já temos:**
- [pix.ts](src/lib/pix.ts) → `generatePixPayload` (padrão BACEN, CRC16, valor embutido). _(Na época sem uso; ligado na Fase 1 via `createPixPayload`.)_
- `react-qr-code` já nas dependências → renderiza o QR a partir do payload, **sem imagem base64, sem webhook, sem dependência externa**.
- Payload é **determinístico** (chave + recebedor + valor) → pode ser **regenerado em qualquer página** (acompanhar pedido, minha conta) a partir do total. **Não precisa persistir QR nem tabela `payments`.**

**Limitação conhecida (aceita por enquanto):**
- PIX estático por chave **não reconcilia automaticamente** (sem `txid` único por pedido). O lojista vê o PIX cair e **confirma o pedido na mão** no admin (combina com o fluxo de WhatsApp atual).
- Reconciliação automática por pedido exigiria QR **dinâmico** via PSP (cobrança `cob`) — fora de escopo agora, caminho fica aberto.
- Estoque é baixado **na criação** do pedido → PIX abandonado segura estoque. Ok para baixo volume, mas pede uma rotina de cancelar pedidos `awaiting_payment` antigos e devolver estoque (ver EF-5).

| ID | Sev | Tarefa | Onde | Status |
|---|---|---|---|---|
| PIX-1 | 🔴 | Configurar recebedor: `PIX_KEY` **obrigatória** (hoje `.optional()` → QR inválido silencioso) + `MERCHANT_NAME` + `MERCHANT_CITY` | ~~env.ts~~ (removido), `.env.example`, [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts) | ✅ lido direto de `process.env` em `createPixPayload`; sem chave, o checkout cai no fallback WhatsApp. _Correção 2026-12-07: o `env.ts` nunca foi importado, então a "obrigatoriedade" nunca valeu; foi removido (HIG-4)._ Configuração em produção: ver **OPS-1** |
| PIX-2 | 🔴 | Gerar payload no `createOrderAction` (server) com `generatePixPayload({ key, merchantName, merchantCity, amount: depositoTotal })` e retornar a string | [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts), [pix.ts](src/lib/pix.ts) | ✅ `createPixPayload` (valor server-side) |
| PIX-3 | 🔴 | Renderizar com `<QRCode value={payload} />` (react-qr-code) + copia-e-cola = payload, no lugar do `<img src=data:base64>` do Asaas | [cart-drawer.tsx](src/components/public/cart-drawer.tsx) (`PaymentView`) | ✅ `react-qr-code` + copia-e-cola |
| PIX-4 | 🔴 | Arrancar Asaas do checkout: remover seleção PIX/boleto/cartão → **só PIX**; reverter bloco Asaas no action | [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts), [cart-drawer.tsx](src/components/public/cart-drawer.tsx) | ✅ checkout único, só PIX |
| PIX-5 | 🟡 | Sacola multi-item gera **um QR para o total do sinal** (problema "mostra só o 1º QR" some naturalmente) | [cart-drawer.tsx](src/components/public/cart-drawer.tsx) (`handleSubmit`) | ✅ um QR pelo total do sinal |

---

## 3. Coerência interna

| ID | Sev | Problema | Onde | Status |
|---|---|---|---|---|
| COE-1 | 🔴 | **Status do pedido diverge em camadas.** RPC insere `pending_payment`, `ORDER_STATUS` define `awaiting_payment`, filtro do admin usa `confirmed`/`production`. Pedido nasce com status fora do enum; `ORDER_STATUS_TRANSITIONS` nunca valida. **Sem webhook, toda confirmação é manual no admin → este item fica ainda mais crítico.** | [constants.ts](src/lib/constants.ts), [order RPC](supabase/migrations/20260426214158_create_order_rpc.sql), [pedidos/page.tsx](src/app/(admin)/admin/pedidos/page.tsx) | ✅ código alinhado a `pending_payment` (sem migration) |
| COE-2 | 🔴 | **Dois checkouts paralelos e já divergentes** (`CartDrawer` é o vivo; `OrderConfirmation` em `/pedido/confirmacao/preview` duplica form/validação/pagamento). Ambos têm UI Asaas a remover. | [cart-drawer.tsx:466](src/components/public/cart-drawer.tsx#L466) vs ~~order-confirmation.tsx~~ (deletado) | ✅ checkout único no `CartDrawer` |
| COE-3 | 🔴 | **Passo de embalagem inalcançável, mas precificado e exibido.** Wizard tem 5 passos sem packaging, mas `calculatePrice` soma `packagingFee`, RPC grava `p_packaging_id` e Resumo/Confirmação mostram "Embalagem". | [wizard-shell.tsx:29](src/components/public/wizard/wizard-shell.tsx#L29), [step-review.tsx:55](src/components/public/wizard/step-review.tsx#L55) | ✅ removida do fluxo; passo órfão deletado |
| COE-4 | 🟡 | **`domain.ts` é ficção** — tipos (`Product.slug/models`, `Order.orderNumber/depositPaidAt`, `Address` camelCase) não existem no schema real. | [domain.ts](src/types/domain.ts) | ✅ reduzido a `PriceCalculation`/`PriceBreakdown` |
| COE-5 | 🟡 | **Taxa de personalização `2.0` hardcoded em 3 lugares** (preço, resumo lateral, label). | [calculate.ts:27](src/lib/pricing/calculate.ts#L27), [order-summary-panel.tsx:89](src/components/public/wizard/order-summary-panel.tsx#L89), [step-customization.tsx](src/components/public/wizard/step-customization.tsx) | ✅ `PERSONALIZATION_FEE` centralizada |
| COE-6 | 🟡 | **Categoria com duas fontes de verdade.** O admin grava as duas: `products.category_id` = 1ª categoria escolhida e a M2M `product_category_links` = todas ([produtos/actions.ts](src/app/(admin)/admin/produtos/actions.ts)). A listagem e o filtro do admin leem a M2M; a loja lê só `category_id`, então produto com várias categorias aparece na loja só na primeira. _Correção 2026-12-07: a premissa original ("M2M semeada, morta") estava errada; a migration que a dropava foi aplicada, quebrou o admin de produtos e foi revertida (ver log)._ | [expand_relations.sql](supabase/migrations/20260427000003_expand_relations.sql), [products-list.tsx](src/app/(admin)/admin/produtos/products-list.tsx), [products.ts](src/server/queries/admin/products.ts) | ⬜ **decisão de produto:** (a) multi-categoria de verdade (a loja passa a ler a M2M) ou (b) categoria única (o admin deixa de usar a M2M e ela é removida) |
| COE-7 | 🟡 | **CPF/CNPJ pedido no checkout e descartado.** A sacola pede CPF/CNPJ (opcional), mas as colunas onde ele seria gravado (`orders.customer_cpf_cnpj`, `customers.cpf_cnpj`) vinham da migration do Asaas, que nunca foi aplicada: as gravações falhavam em silêncio desde a Fase 1. Removidas em 2026-12-07, sem mudança de comportamento. | [cart-drawer.tsx:553](src/components/public/cart-drawer.tsx#L553), [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts) | ⬜ **decisão:** (a) tirar o campo (PIX estático não precisa; minimização de dados, LGPD) ou (b) criar as colunas, se for necessário para nota fiscal |
| COE-8 | 🔴 | **Estoque lido no formato errado desde o início.** `inventory.option_id` é UNIQUE, então a API devolve o estoque como objeto, mas o código esperava lista. Efeitos: o **painel mostrava 0 para todos os itens** (salvar ali sobrescreveria o estoque real, ex.: Folha de ouro tinha 50); a **vitrine nunca marcou extra esgotado** (Chaveiro, com 0, aparecia disponível e o pedido só falhava no checkout); e salvar um item sem linha de estoque (Embalagem) mostrava "Estoque atualizado!" sem gravar nada. Achado ao testar o S1 no painel; o S1 não causou, mas a leitura pública do estoque que ele abriu só passa a ter efeito com esta correção. | [inventory.ts](src/server/queries/admin/inventory.ts), [catalog.ts](src/server/queries/catalog.ts), [estoque/actions.ts](src/app/(admin)/admin/estoque/actions.ts) | ✅ leitura como objeto; salvar faz upsert |
| COE-9 | 🔴 | **O endereço de entrega não chega à loja.** O wizard consultava o CEP (rua, bairro, cidade, UF), mas **não pedia o número** (correção da descrição original, que dizia que pedia), e nada era gravado: o RPC de pedido não tinha parâmetro de endereço, a tabela `orders` não tinha colunas e a mensagem de WhatsApp não o incluía. Na Transportadora o site não pede endereço (valor e prazo combinados por WhatsApp). Achado no S3. | [step-delivery.tsx](src/components/public/wizard/step-delivery.tsx), [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts), [address.ts](src/lib/address.ts), migration `20261208000002` | ✅ (PR #15, 2026-12-09): campos Rua, Número, Complemento e Bairro no wizard (Correios); servidor valida; 7 colunas `shipping_*` em `orders` + parâmetro opcional no RPC (banco primeiro, app depois); endereço no painel, no resumo e no WhatsApp. Pedido de teste em produção conferido |
| COE-10 | 🔴 | **O wizard desfazia as escolhas do cliente.** A lógica que põe o wizard no ponto pedido pelo link (`?product`, `?category` ou nenhum) rodava a cada mudança de estado, não só na entrada. Efeitos em produção: em `/pedido/novo` (botões da home, favoritos, Minha Conta, banner, sacola) **clicar numa categoria voltava ao início**; com `?category=` **escolher o modelo era desfeito**; com `?product=` o "Voltar" quicava de volta. Só o caminho para a frente a partir de um produto funcionava. Existe desde abril (não veio da Fase S); achado no teste de compra. | [wizard-shell.tsx](src/components/public/wizard/wizard-shell.tsx) | ✅ entrada aplicada uma vez por endereço; depois de "Adicionar à sacola" recomeça do mesmo ponto, como antes |
| COE-11 | 🔴 | **Não dava para escolher adicionais.** Na Personalização, a chave "Adicionais" só contava como ligada com algum extra já marcado, e a lista (onde se marca) só aparecia com ela ligada: clicar não fazia nada. Nenhum pedido conseguia levar extra (Pompom, Folha de ouro, Pingente…). Existe desde o redesign de abril; achado no teste de compra, logo depois do COE-10. | [step-customization.tsx](src/components/public/wizard/step-customization.tsx) | ✅ a chave abre a lista por escolha do cliente; desligar limpa os extras |
| COE-12 | 🔴 | **O painel não abria nenhum pedido.** A página de detalhe lia `params.id` de forma síncrona, o que o Next 16 removeu: o id chegava `undefined`, o banco recusava (`22P02`) e a página caía com "This page couldn't load". Sem ela não dá para ver itens, mudar status nem cancelar. Achado no teste de compra (o pedido em si foi gravado certo). | [pedidos/[id]/page.tsx](src/app/(admin)/admin/pedidos/[id]/page.tsx), [orders.ts](src/server/queries/orders.ts) | ✅ `await params`; id malformado ou inexistente mostra "Pedido não encontrado" |
| COE-13 | 🟡 | **Frete cobrado por item da sacola.** Cada item vira um pedido (nota de arquitetura da Fase 1), e cada um calcula o próprio frete: duas peças pelos Correios = dois fretes no total e na entrada, e o endereço digitado duas vezes. Achado no COE-9. | [calculate.ts](src/lib/pricing/calculate.ts), [cart-drawer.tsx](src/components/public/cart-drawer.tsx) | ⬜ **decisão:** (a) cobrar um frete por envio (ex.: só no primeiro item com Correios para o mesmo CEP) ou (b) migrar para 1 pedido com N itens |
| COE-14 | 🔴 | **Emojis das mensagens de WhatsApp chegavam como "�".** Os links usavam `wa.me`, cujo redirecionamento troca cada emoji por U+FFFD no texto (conferido: `%F0%9F%93%A6` vira `%EF%BF%BD` no `Location`). Atingia o resumo do pedido que o cliente manda (📦, 💰, 💳) e **todas as mensagens de status que o painel manda ao cliente** (👋, 🎉, 📦, 💕, 😍). `api.whatsapp.com/send` leva o texto intacto até o WhatsApp Web (só a prévia da página intermediária, no computador, mostra "�"). Achado no teste do COE-9. | [whatsapp.ts](src/lib/whatsapp.ts) | 🟦 PR: todos os links por um helper único com `api.whatsapp.com/send`; sem número fictício de reserva |
---

## 4. Eficiência

| ID | Sev | Problema | Onde | Status |
|---|---|---|---|---|
| EF-1 | 🔴 | **`force-dynamic` no storefront público inteiro** força render dinâmico de catálogo quase estático em toda request. | [(public)/layout.tsx:1](src/app/(public)/layout.tsx#L1) | ⬜ |
| EF-2 | 🟡 | **`listUsers()` para achar cliente por email** retorna só a 1ª página (~50) → cliente recorrente vira usuário duplicado. | [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts) | ✅ consulta direta na tabela `customers` |
| EF-3 | 🟡 | **Wizard recalcula preço/prazos em todo render** e assina o store inteiro; vários componentes usam `useWizardStore()`/`useCartStore()` **sem seletor**. | [wizard-shell.tsx:55](src/components/public/wizard/wizard-shell.tsx#L55) | ⬜ |
| EF-4 | 🟡 | **Totais da sacola são snapshots congelados** no add-time; se o catálogo mudar de preço, cliente vê um valor e é cobrado outro (server recalcula). | [cart-store.ts](src/stores/cart-store.ts), [cart-drawer.tsx](src/components/public/cart-drawer.tsx) | ⏭️ adiado (baixa prioridade pós-Fase 1) |
| EF-5 | 🟡 | **PIX abandonado segura estoque** (baixado na criação do pedido, sem liberação automática). Pede rotina de cancelar `awaiting_payment` antigos e devolver estoque. | [pedidos/actions.ts](src/app/(admin)/admin/pedidos/actions.ts) | ✅ RPC `cancel_order_restore_stock` no cancelamento (auto-expiry = futuro/pg_cron) |
| EF-6 | 🟢 | `select('*')` + sem paginação no admin (orders/customers); `PAGE_SIZE` existe e nunca é usado. | [queries/orders.ts:24](src/server/queries/orders.ts#L24), [admin/customers.ts:7](src/server/queries/admin/customers.ts#L7) | ⬜ |

---

## 5. UI intuitiva / amigável

> Questão central: vários controles proeminentes são **fachadas que não fazem nada**, e o admin mostra **números falsos**.

| ID | Sev | Problema | Onde | Status |
|---|---|---|---|---|
| UI-1 | 🔴 | **Busca do header é decorativa** — input sem `value`/`onChange`/submit. | [header.tsx](src/components/public/header.tsx), [busca/page.tsx](src/app/(public)/busca/page.tsx) | ✅ busca real (`/busca` + `searchProducts`) |
| UI-2 | 🔴 | **Acompanhamento de pedido é 100% mock** (`setTimeout` retornando dados fixos). | [order-tracking.tsx](src/components/public/order-tracking.tsx) | ✅ busca real por código (`trackOrder`) |
| UI-3 | 🔴 | **Admin nasce vazio + dados fabricados** (dashboard `defaultWidgets: []`, abre em modo customização; receita/relatórios/financeiro mock com selo "em tempo real"). | [admin-home.tsx:73](src/components/admin/admin-home.tsx#L73), [relatorios/page.tsx](src/app/(admin)/admin/relatorios/page.tsx), [financeiro/page.tsx](src/app/(admin)/admin/financeiro/page.tsx) | ⬜ |
| UI-4 | 🔴 | **Busca e filtro de status na lista de pedidos do admin são decorativos** (sem handler); opções de status incompletas. | [pedidos/page.tsx:32](src/app/(admin)/admin/pedidos/page.tsx#L32) | ⬜ |
| UI-5 | 🟡 | **Links de footer quebrados** (`/produtos`, `/contato` não existem; `/#como-funciona` sem âncora; redes sociais `href="#"`). | [footer.tsx](src/components/public/footer.tsx) | ✅ links corrigidos |
| UI-6 | 🟡 | **Nav "Mais Vendidos" rotula errado** — dropdown contém "Nossas Coleções"; "Outlet" leva a wizard sem outlet. | [header.tsx](src/components/public/header.tsx) | ✅ "Coleções"; "Outlet" removido |
| UI-7 | 🟡 | **`Tooltip` existe e nunca é usado**; controles só-ícone dependem de `title=`. Botões "Mudar status" parecem estados, não ações; "Cancelar pedido" não confirma. | [tooltip.tsx](src/components/ui/tooltip.tsx), [status-actions.tsx:22](src/app/(admin)/admin/pedidos/[id]/status-actions.tsx#L22) | ⬜ |
| UI-8 | 🟡 | **Prova social fabricada como fato** ("+500 clientes", depoimentos 5★ "de clientes reais") — risco de credibilidade/legal. | [page.tsx:103](src/app/(public)/page.tsx#L103), [testimonials.tsx](src/components/public/testimonials.tsx) | ✅ depoimentos ilustrativos; stats honestos |
| UI-9 | 🟢 | Labels crípticos: "Cor P."/"Cor S.", enum cru `tassel_color`, "Quantidade Físico". | [pedidos/[id]/page.tsx:91](src/app/(admin)/admin/pedidos/[id]/page.tsx#L91) | ⬜ |

---

## 6. Layout / design

> Visual geral é moderno e amigável. Problemas pontuais:

| ID | Sev | Problema | Onde | Status |
|---|---|---|---|---|
| LAY-1 | 🟡 | **Pill de status truncada** no dashboard: `max-w-[112px] truncate` em `text-[10px]` corta "Pagamento confirmado". | [recent-orders-panel.tsx:74](src/components/admin/recent-orders-panel.tsx#L74) | ⬜ |
| LAY-2 | 🟡 | **Cores literais quebram tema/dark-mode** (`bg-green-100`, `text-red-500`) onde o resto usa tokens semânticos. | [options-list.tsx:101](src/app/(admin)/admin/opcoes/options-list.tsx#L101), [inventory-list.tsx:96](src/app/(admin)/admin/estoque/inventory-list.tsx#L96) | ⬜ |
| LAY-3 | 🟡 | **Botões mortos parecem clicáveis** (Configurações, Relatórios "Exportar", Integrações). | [configuracoes/page.tsx:25](src/app/(admin)/admin/configuracoes/page.tsx#L25) | ⬜ |
| LAY-4 | 🟢 | **`text-[10px]` uppercase por toda parte** — difícil de ler no mobile. | [page.tsx:51](src/app/(public)/page.tsx#L51) | ⬜ |
| LAY-5 | 🟢 | Shells de página inconsistentes (padding duplicado, headings divergentes). | [admin/layout.tsx:36](src/app/(admin)/admin/layout.tsx#L36) | ⬜ |
| LAY-6 | 🟢 | Campo de estado é texto livre (`maxLength={2}`, aceita "XX") em vez de select de UF. | [minha-conta-content.tsx:765](src/components/public/minha-conta-content.tsx#L765) | ⬜ |

---

## 7. Navegação / renderização

| ID | Sev | Problema | Onde | Status |
|---|---|---|---|---|
| NAV-1 | 🟡 | **`priority` na 1ª imagem de todo produto** — na home, todas as primeiras imagens pré-carregam como alta prioridade, anulando a priorização do LCP. | [product-image-carousel.tsx:67](src/components/public/product-image-carousel.tsx#L67) | ⬜ |
| NAV-2 | 🟢 | **Zero `loading.tsx`/`error.tsx`** em ~20 rotas; navegação bloqueia no round-trip do DB sem skeleton. | `src/app/**` | ⬜ |
| NAV-3 | 🟢 | Logo em `<img>` cru (poderia ser `next/image` com import estático). | [header.tsx:114](src/components/public/header.tsx#L114) | ⬜ |
| NAV-✅ | — | `next/image`, `Suspense` no wizard, `<img>` cru só em QR/preview blob — corretos, sem ação. | — | ✅ |

---

## 8. Higiene de repositório

| ID | Sev | Tarefa | Detalhe | Status |
|---|---|---|---|---|
| HIG-1 | 🔴 | **Deletar ~32 arquivos mortos** (`* 2.tsx`/`* 3.tsx` + 2 arquivos `page` **sem extensão** ao lado dos `page.tsx` reais em `pedidos/`). Confirmado por grep: **nenhum é importado.** | Risco de editar arquivo fantasma. | ✅ 34 arquivos + .DS_Store removidos |
| HIG-2 | 🔴 | **Deletar arquivos Asaas** (escopo abandonado): [asaas.ts](src/lib/asaas.ts), [webhooks/asaas/](src/app/api/webhooks/asaas/), migration `20260509000000_asaas_integration.sql`. **NÃO apagar [middleware.ts](src/middleware.ts)** — é o guard de auth do admin. | ✅ webhook + `asaas.ts` + `OrderConfirmation` removidos. _2026-12-07: a migration do Asaas nunca tinha sido aplicada em produção (não há `payments` nem colunas `asaas_*`); arquivo removido, nada dormente no banco._ |
| HIG-3 | 🟡 | **`.gitignore`**: adicionar `scratch/` (892K) e `public/backups/` (300K, servido publicamente). | ✅ `.gitignore` atualizado |
| HIG-4 | 🟡 | **14 módulos sem nenhum import** (varredura 2026-12-07): `lib/env.ts` (schema desatualizado), `lib/supabase/middleware.ts` (substituído por `proxy.ts`), `lib/supabase/types.ts` (cópia antiga de `types/database.ts`), 3 placeholders de 2 linhas (`validators/order.ts`, `server/queries/products.ts`, `server/actions/orders.ts`), 4 passos do wizard antigo (`step-colors/personalization/extras/glitter`), `trust-badges`, `category-quick-nav`, `login-drawer`, `ui/product-card`. | ✅ removidos. **Mantidos** os 15 componentes-base de `components/ui/` ainda sem uso (kit de UI; `tooltip`/`skeleton` previstos em UI-7/NAV-2) |
| HIG-5 | 🟡 | README era o padrão do `create-next-app`; `.env.example` listava variáveis que o código não lê (Sentry, Upstash, `SUPABASE_JWT_SECRET`, `WHATSAPP_BUSINESS_NUMBER`) e omitia as que lê (`ADMIN_EMAILS`, `NEXT_PUBLIC_WHATSAPP_NUMBER`). | ✅ README real; `.env.example` = exatamente o que o código lê |
| HIG-6 | 🟡 | **Zero testes automatizados.** Vitest e Playwright estão nas dependências, mas não há config nem testes. Candidatos óbvios: `calculatePrice`, `generatePixPayload` (CRC16), RLS (após a Fase S). | 🟦 RLS coberto no S1 (`supabase/tests/rls.sql`, `pnpm test:rls`); `calculatePrice` e PIX pendentes |
| HIG-7 | 🟢 | `isAdminUser` duplicado em 3 lugares ([proxy.ts](src/proxy.ts), [admin/layout.tsx](src/app/(admin)/admin/layout.tsx), [admin-fab.tsx](src/components/public/admin-fab.tsx)). Centralizar junto com SEC-1. | ✅ S1: `src/lib/auth/admin.ts` (`ADMIN_EMAILS` deixou de existir) |
| HIG-8 | 🟡 | **`pnpm lint` falha com 7 erros pré-existentes** em `src/` (os relatórios "eslint limpo" das fases anteriores cobriam só os arquivos alterados): 4× `no-explicit-any` ([clientes/page.tsx:60](src/app/(admin)/admin/clientes/page.tsx#L60), [pedidos/[id]/page.tsx:45,61,125](src/app/(admin)/admin/pedidos/[id]/page.tsx#L45)) e 3× `setState` síncrono dentro de effect ([favorites-grid.tsx:44](src/app/(public)/favoritos/favorites-grid.tsx#L44), [favorite-button.tsx:17](src/components/public/favorite-button.tsx#L17), [minha-conta-content.tsx:476](src/components/public/minha-conta-content.tsx#L476)), que causa render em cascata e pede refatoração cuidadosa (hidratação do localStorage). + 4 warnings (`<img>` cru etc.). `scratch/` passou a ser ignorado pelo lint em 2026-12-07. | ⬜ |
| HIG-9 | 🟢 | Arquivos locais fora do git: `scratch/` (backups de código de 29/04, **todos já no histórico do git**; logs; 2 prévias de logo) e `public/backups/` (1 imagem do logo). | ⬜ aguardando decisão |

---

## 9. Segurança (RLS do Supabase)

> **Confirmado em produção em 2026-12-07** (consulta a `pg_policies`): as policies de produção são idênticas às das migrations. A config de Auth tem cadastro público ligado (`disable_signup=false`) e **e-mail autoconfirmado** (`mailer_autoconfirm=true`): qualquer pessoa cria uma conta ativa na hora e, por SEC-1, ganha acesso de admin no banco. _(Depois do S1, criar conta não dá mais poder de admin; ver SEC-5 e SEC-8.)_

| ID | Sev | Problema | Evidência | Status |
|---|---|---|---|---|
| SEC-1 | 🔴 | **Qualquer usuário logado tem acesso total de admin no banco.** As policies "Admin tem acesso total…" usam `USING (auth.uid() IS NOT NULL)`, sem `FOR`, ou seja, valem para SELECT/INSERT/UPDATE/DELETE. Clientes criam conta pela loja (`signUp` em `minha-conta/actions.ts`) e, com a anon key pública + o próprio JWT, podem **alterar/apagar produtos, preços, estoque e pedidos, e ler todos os clientes**. A restrição de admin (`ADMIN_EMAILS`) existe só na aplicação (`proxy.ts`), não no banco. | [schema_inicial.sql:123-129](supabase/migrations/20260426000000_schema_inicial.sql#L123-L129) (categories, products, options, inventory, orders, order_items, order_item_extras); [create_customers.sql:18](supabase/migrations/20260427000001_create_customers.sql#L18) (customers); [create_product_options.sql:18](supabase/migrations/20260427000000_create_product_options.sql#L18) (product_options) | ✅ S1: `public.is_admin()` + policies [20261207000001](supabase/migrations/20261207000001_s1_acesso_admin.sql) |
| SEC-2 | 🔴 | **Qualquer pessoa lê todos os pedidos com dados pessoais.** `orders` tem `FOR SELECT USING (true)`: com a anon key (que vai no bundle do navegador), dá para listar nome, telefone, e-mail, observações e valores de todos os pedidos. Risco LGPD. O comentário da migration diz que "a restrição ocorrerá na aplicação", mas RLS é a única barreira para quem chama a API direto. | [create_customers.sql:45-46](supabase/migrations/20260427000001_create_customers.sql#L45-L46) | ✅ S2: SELECT público removido; cliente vê só os seus; acompanhamento via `track_order()` |
| SEC-3 | 🟡 | **Código do pedido curto demais para ser "senha".** `PED-` + 4 hex = 65.536 combinações, enumerável, e é o único dado exigido no acompanhamento. _(O curinga do `ilike` no acompanhamento foi corrigido para `eq` em 2026-12-07.)_ | [update_order_rpc_customer.sql:68](supabase/migrations/20260427000002_update_order_rpc_customer.sql#L68), [acompanhar/actions.ts](src/app/(public)/pedido/acompanhar/actions.ts) | ✅ S2: códigos novos `PED-` + 8 caracteres (≈1 trilhão de combinações, gerador forte); os antigos continuam válidos |
| SEC-4 | 🟡 | **Preço definido por quem chama.** O RPC `create_order_with_stock_check` (SECURITY DEFINER, executável por anon) recebe subtotal, total, sinal e preço do item como parâmetros; e `orders`/`order_items`/`order_item_extras` aceitam INSERT público direto. O recálculo no servidor só protege quem usa o site: chamando a API direto, dá para criar pedido com qualquer valor. Mitigação atual: o pagamento é conferido à mão (comparar o PIX recebido com o sinal do pedido). | [update_order_rpc_customer.sql](supabase/migrations/20260427000002_update_order_rpc_customer.sql), [schema_inicial.sql:117-120](supabase/migrations/20260426000000_schema_inicial.sql#L117-L120) | ✅ S3: RPC só pela service role; sem INSERT público; o servidor valida e recalcula tudo (ver SEC-9) |
| SEC-5 | 🟡 | **Cadastro aberto com e-mail autoconfirmado.** Qualquer e-mail, inclusive de terceiros, vira conta ativa sem verificação. Combinado com SEC-1, é a porta de entrada. | Config de Auth do projeto | ⬜ |
| SEC-6 | 🔴 | **Função de cancelamento exposta a anônimos** (achado ao revisar a migration antes da 1ª aplicação). `cancel_order_restore_stock` é SECURITY DEFINER e, sem `REVOKE`, qualquer visitante poderia cancelar qualquer pedido (os ids vazam por SEC-2). Corrigida antes de aplicar: exige login + `REVOKE` de anon + `search_path` fixo. Testado: anon recebe `permission denied`. | [cancel_order_restore_stock.sql](supabase/migrations/20260624000001_cancel_order_restore_stock.sql) | ✅ 2026-12-07; S1 troca "logado" por `is_admin()` |
| SEC-7 | 🔴 | **Server actions do painel sem checagem de papel** (achado no S1). As 12 actions de `admin/*/actions.ts` não conferiam quem chamava, e server actions são endpoints públicos (POST). Com SEC-1 aberto, qualquer logado alterava o catálogo por elas; e `createProduct`/`updateProduct` **enviavam as imagens ao Storage com a service role antes de qualquer validação**, o que permitia a um anônimo subir arquivos no bucket público. | [produtos/actions.ts](src/app/(admin)/admin/produtos/actions.ts) (`uploadProductImage`) | ✅ S1: `requireAdmin()` no início de cada action |
| SEC-8 | 🟡 | **Pedido ligado à conta pelo e-mail digitado.** O checkout (`createOrderAction`) procura a conta com o e-mail informado e grava `customer_id`. Como o e-mail não é verificado no cadastro (SEC-5), alguém pode cadastrar o e-mail de outra pessoa antes dela e passar a receber os pedidos dela na própria conta. Hoje não vaza nada a mais (SEC-2 já expõe tudo), mas **o S2 não pode mostrar ao cliente "seus pedidos" sem resolver isto**: ligar o pedido à conta só quando o comprador está logado, ou exigir e-mail confirmado. | [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts) | ✅ S2: o pedido só é ligado à conta do comprador logado; fim da conta criada em silêncio |
| SEC-9 | 🟡 | **O servidor confiava em partes do pedido vindas do navegador** (achado no S3). O frete dos Correios era o valor calculado no navegador (`shippingQuote.price`), e a regra "Correios ou preço cadastrado" vinha de `delivery.type`, também do navegador: dava para pedir frete 0, ou SEDEX pelo preço cadastrado. Extras, cores, glitter e opção de entrega não eram conferidos contra o catálogo: um extra inativo ou fora do produto entrava no pedido com preço 0. Nome e telefone não eram validados no servidor. | [calculate.ts](src/lib/pricing/calculate.ts), [confirmacao/actions.ts](src/app/(public)/pedido/confirmacao/actions.ts) | ✅ S3: frete recalculado pela tabela (`src/lib/pricing/freight.ts`) a partir do CEP e da UF; `validateOrderState` confere cada opção contra o catálogo; nome e telefone validados. Resíduo: a UF vem do navegador (ViaCEP); mentir a UF muda só a faixa da tabela |
**Direção recomendada (a alinhar antes de implementar):**
- SEC-1: ✅ feito no S1. Admin = `app_metadata.role = 'admin'` no Auth (só a service role grava; o app já aceitava essa regra), lido por `public.is_admin()` direto de `auth.users` (vale na hora, sem esperar o token renovar). Procedimento para promover alguém no README.
- SEC-2: remover o SELECT público de `orders`; o cliente logado vê só os seus (`customer_id = auth.uid()`); o acompanhamento público passa a usar uma RPC `SECURITY DEFINER` (`track_order(code)`) que devolve só status, data e nome do produto. **Atenção:** o `trackOrder` atual depende do SELECT público e precisa migrar junto, senão o acompanhamento quebra.
- SEC-3: códigos mais longos para pedidos novos (ex.: 8 caracteres) e/ou exigir o telefone junto com o código.
- SEC-4: **revisto em 2026-12-07:** em vez de recalcular o preço em SQL (duplicaria `calculatePrice` e as duas versões divergiriam), o RPC deixa de ser executável por anon/authenticated e passa a ser chamado só pelo servidor (service role), que já recalcula o preço; e o INSERT público direto nas tabelas de pedido é removido.
- SEC-5: **adiado.** Depois do S1, uma conta nova não ganha poder nenhum, então o cadastro aberto deixa de ser porta de entrada. Ligar a confirmação exige SMTP próprio (a confirmar: o envio padrão do Supabase só entrega para membros da equipe do projeto). Mas ver SEC-8, que depende disto ou de uma mudança no checkout.
- Teste: `pnpm test:rls` (S1). Cada etapa seguinte acrescenta as suas verificações em `supabase/tests/rls.sql`.

---

## 10. Pendências operacionais (antes de vender)

| ID | Sev | Pendência | Detalhe | Status |
|---|---|---|---|---|
| OPS-0 | 🔴 | **Banco pausado (plano gratuito)** | O Supabase pausou o projeto por inatividade e a loja ficou fora do ar (HTTP 500) de ~julho até 2026-12-07. Reativado em 2026-12-07, depois de mudar o papel da conta `acgeners` na organização "Org" para *Developer*: o limite de 2 projetos gratuitos ativos conta para cada Owner/Admin da organização, e a `acgeners` já tinha SatorIA + HostEvent. **Volta a pausar após ~7 dias sem acesso.** Para vender: plano Pro (sem pausa, com backup diário). | 🟦 ativo; Pro quando for vender |
| OPS-1 | 🔴 | **PIX em produção** | Confirmar na Vercel `PIX_KEY`, `PIX_MERCHANT_NAME` (≤25 caracteres, sem acento) e `PIX_MERCHANT_CITY` (≤15). Não foi possível conferir (sem acesso à Vercel). No `.env.local` a chave estava com o nome errado (`NEXT_PUBLIC_PIX_KEY`, que o código não lê): **renomeada para `PIX_KEY` em 2026-12-07**; nome e cidade ainda faltam (o QR sai com "Essencia e Arte / BRASIL"). | ✅ 2026-12-08: as três variáveis na Vercel (Production e Preview). O primeiro QR saiu com a chave de celular sem `+55` (o banco não acharia a chave); corrigida para o formato `+55DDDNÚMERO`. QR lido no app do banco pela usuária (sem pagar). |
| OPS-2 | 🔴 | **Banco de produção sincronizado com as migrations** | 2026-12-07: aplicadas `20260624000001` (cancelamento, com a correção SEC-6) e `20261207000000` (registra `products.option_ids` e o bucket `essencia_arte`, criados à mão, e remove a sobrecarga antiga do RPC de pedido). `20260429000000` (endereços), aplicada à mão no passado, foi registrada no histórico. A migration do Asaas, nunca aplicada, saiu do repositório. A `20260624000000` (drop da M2M) foi aplicada, **revertida** (ver COE-6) e removida. Tipos (`src/types/database.ts`) regenerados de produção. Histórico remoto = arquivos locais (12; 13 com o S1). | ✅ |
| OPS-3 | 🟡 | **Variáveis obsoletas** | `ASAAS_API_KEY`, `ASAAS_API_URL`, `ASAAS_WEBHOOK_TOKEN` e `APP_URL` não são lidas pelo código. Remover do `.env.local` e da Vercel e **revogar a chave no painel do Asaas**. | ⬜ |
| OPS-4 | 🔴 | **WhatsApp e admins em produção** | **Confirmado no teste do COE-9 (2026-12-09): `NEXT_PUBLIC_WHATSAPP_NUMBER` não está na Vercel**, e o resumo do pedido (nome, telefone, endereço) ia para o número fictício `5511999999999`, que pode ser de alguém. Definir na Vercel (só dígitos, com 55 e DDD) e refazer o deploy: a variável entra no código no build. A partir do COE-14, sem ela o WhatsApp abre pedindo para escolher o contato. Depois do S1, `ADMIN_EMAILS` não é mais lida: os admins são marcados no banco (README, "Administradores") e a variável pode sair da Vercel. | ⬜ |
| OPS-5 | 🟡 | **Teste de compra ponta a ponta** | Depois de OPS-1 e OPS-2: montar pedido → PIX → confirmar no admin → acompanhar pelo código → cancelar outro pedido e ver o estoque voltar. | ✅ 2026-12-08: montar, pagar (tela e QR lido no banco), acompanhar, abrir e cancelar no painel, estoque devolvido. Achou COE-10/11/12. Os 3 pedidos de teste (PED-9DTM7EKQ, PED-NRRGKD64, PED-DUBLYMT5) estão cancelados. Não testado: "Confirmar pagamento". |

---

## 11. Plano de ação proposto (lista explicada, por fases)

Ordem recomendada: do menor risco / maior retorno para o mais elaborado. 29 ações em 4 fases (+ Fase S, itens 30 a 34, adicionada em 2026-12-07). Cada item referencia os IDs das seções acima.

### Fase 0 — Limpeza & base coerente _(baixo risco, destrava o resto)_ — ✅ **CONCLUÍDA (2026-06-24)**
- [x] **1. Deletar ~32 arquivos mortos** (`* 2.tsx`, `* 3.tsx`, 2 `page` sem extensão) — `HIG-1` — ✅ 34 arquivos + `.DS_Store` removidos; nenhum era importado.
- [x] **2. Remover Asaas** — `HIG-2` — ✅ concluído junto da Fase 1: webhook, `asaas.ts` e `OrderConfirmation`/preview removidos; constants/types Asaas limpos; `middleware.ts` preservado. _(2026-12-07: a tabela `payments` e as colunas `asaas_*` nunca existiram em produção; a migration foi removida.)_
- [x] **3. `.gitignore` para `scratch/` e `public/backups/`** — `HIG-3` — ✅ entradas adicionadas.
- [x] **4. Unificar o enum de status do pedido** — `COE-1` — ✅ código alinhado ao que o banco grava: `awaiting_payment` → `pending_payment` em `constants.ts`, `status-actions.tsx`, `whatsapp.ts`; filtro do admin agora gera opções de `ORDER_STATUS`. **Sem migration; pedidos existentes seguem válidos.** Isso repara o admin, que antes não conseguia avançar nenhum pedido.
- [x] **5. Limpar `domain.ts`** — `COE-4` — ✅ reduzido aos únicos tipos usados (`PriceCalculation`/`PriceBreakdown`); removida a ficção que duplicava `database.ts`.

### Fase 1 — PIX no checkout único _(bloqueador para vender)_ — ✅ **CONCLUÍDA (2026-06-24)**
- [x] **6. Configurar o recebedor** — `PIX-1` — ✅ via `.env` (`PIX_KEY`, `PIX_MERCHANT_NAME`, `PIX_MERCHANT_CITY`) + `.env.example`. ⚠️ **Pendência operacional: preencher `PIX_KEY`/recebedor no `.env.local`/produção** — sem a chave, o checkout cai no fallback "combine via WhatsApp".
- [x] **7. Consolidar em um único checkout** — `PIX-4`/`COE-2` — ✅ `OrderConfirmation` + rota `/confirmacao/preview` deletados; seleção de boleto/cartão removida → só PIX no `CartDrawer`.
- [x] **8. Gerar o payload PIX no servidor** — `PIX-2` — ✅ action `createPixPayload(amount)` reusa `generatePixPayload`; valor = soma dos sinais calculados no servidor.
- [x] **9. Renderizar QR + copia-e-cola** — `PIX-3` — ✅ `react-qr-code` (`<QRCode value={payload} />`) + botão copiar.
- [x] **10. Um único QR para o total do sinal** — `PIX-5` — ✅ `handleSubmit` soma os sinais e gera um QR só.
- [x] **11. Pedido nasce `pending_payment`, admin confirma na mão** — ✅ (RPC + COE-1); confirmação manual no admin, sem reconciliação automática.

> **Nota de arquitetura:** mantém-se 1 pedido por item da sacola (o RPC cria um pedido por produto), porém com **um único QR PIX** para o total. Migrar para "1 pedido com N itens" continua como melhoria futura (não-bloqueante). PIX estático não persiste cobrança (o payload é regenerável); a tabela `payments` do Asaas nunca chegou a produção.

### Fase 2 — Coerência de fluxo — ✅ **4/6 CONCLUÍDOS (2026-06-24, branch `fase-2-coerencia`; item 17 reaberto em 2026-12-07)**
- [x] **12. Resolver a embalagem** — `COE-3` — ✅ **removida do fluxo**: tirada de `calculate.ts`, `order-summary-panel`, `step-review` e do `p_packaging_id` no action; passo órfão `step-packaging.tsx` deletado; `packagingFee` fora de `PriceCalculation`. Colunas DB + `catalog.packagingOptions` ficam dormentes (feature futura possível).
- [x] **13. Centralizar a taxa de personalização** — `COE-5` — ✅ `PERSONALIZATION_FEE` em `constants.ts`, usada em `calculate.ts`, `order-summary-panel` e no label de `step-customization`.
- [ ] **14. Recalcular o preço da sacola no checkout** — `EF-4` — ⏭️ **adiado**: após a Fase 1 o valor cobrado (QR/pedido) já é server-side correto; resta só reconciliar a *exibição* da sacola (mismatch raro se o catálogo mudar no meio da sessão). Baixa prioridade.
- [x] **15. Buscar cliente por email diretamente** — `EF-2` — ✅ consulta direta na tabela `customers` (email UNIQUE), elimina o `listUsers()` paginado.
- [x] **16. Cancelamento devolve estoque** — `EF-5` — ✅ RPC `cancel_order_restore_stock` (migration) + `updateOrderStatus` chama no cancelamento. ⚠️ Auto-expirar `pending_payment` antigos ainda precisa de pg_cron (futuro).
- [ ] **17. Decidir o modelo de categoria** — `COE-6` — ⬜ **reaberto em 2026-12-07**: a M2M é usada pelo admin (multi-categoria); o drop foi revertido. Decisão de produto pendente (ver COE-6).

### Fase 3 — Confiança da loja — 🟦 **EM ANDAMENTO** (PR A vitrine ✅ na `main` · PR B admin pendente)

**PR A — Vitrine (2026-06-24; merge do PR #3 em 2026-12-07):**
- [x] **20. Acompanhamento de pedido real** — `UI-2` — ✅ busca real por código (action `trackOrder`), timeline com status canônicos + tratamento de cancelado; copy "tempo real" removida. Busca por igualdade exata (`eq`) desde 2026-12-07; ver SEC-2/SEC-3.
- [x] **21. Busca do header real** — `UI-1` — ✅ form → `/busca?q=`; nova página de resultados + query `searchProducts` (ilike por nome).
- [x] **22. Footer e navegação** — `UI-5`/`UI-6` — ✅ footer com links reais (Produtos→/, Como funciona→âncora, WhatsApp real; removidos `/contato` e Instagram morto); "Mais Vendidos"→"Coleções"; "Outlet" removido.
- [x] **23. Prova social suavizada** — `UI-8` — ✅ depoimentos rotulados como ilustrativos (sem claim "clientes reais"); stats fabricados da home (+500 / 5★) trocados por claims verdadeiros.

### Fase S — Segurança do banco — ✅ **CONCLUÍDA (2026-12-08)**
> Vem antes da 3B e da 4 porque hoje um cliente comum consegue alterar o catálogo e ler os dados de todos os pedidos. Exige alinhamento prévio (mexe em RLS de produção). Detalhes em §9.
> Dividida em três PRs pequenos. Cada migration é testada contra o banco com rollback (`pnpm test:rls <migration>`) e só é aplicada com autorização.

**S1 — Só admin age como admin** (PR #7, migration `20261207000001`) — ✅ **aplicado em produção em 2026-12-07**:
- [x] **30. Admin no banco + policies por `is_admin()`** — `SEC-1`, `SEC-7`, `HIG-7` — `is_admin()` lê `app_metadata.role` em `auth.users`; policies de admin das 10 tabelas trocadas; cancelamento exige admin; cliente edita só nome/telefone do próprio cadastro (o e-mail ficou de fora: ver SEC-8); as 12 server actions do painel chamam `requireAdmin()`; `ADMIN_EMAILS` substituída pela mesma regra do banco. **Confirmação de e-mail (SEC-5) saiu deste item:** adiada (ver §9). De quebra: leitura pública do estoque, que a vitrine já tentava fazer para marcar extras esgotados e não conseguia (só passou a ter efeito com a correção do COE-8).
- [x] **33. Testes de RLS** — `HIG-6` — `supabase/tests/rls.sql` + `pnpm test:rls`: 43 verificações para visitante, cliente e admin. Sem o S1, 20 falham; com ele, 43/43.

**S2 — Pedidos privados** (PR #9, migration `20261208000000`) — ✅ **aplicado em produção em 2026-12-08**:
- [x] **31. Fechar leitura pública de pedidos; acompanhamento pelo banco** — `SEC-2`, `SEC-8` — sem SELECT público em `orders`; cliente logado vê só os próprios pedidos, itens e extras; acompanhamento pela função `track_order(código)` (só código, status, data e produto; igualdade exata). Checkout: pedido ligado à conta só quando o comprador está logado; **acabou a conta criada em silêncio** para quem compra sem login (ela não era usável, com senha aleatória e sem "esqueci a senha", e impedia o comprador de se cadastrar depois com o mesmo e-mail). Efeito no painel: "Clientes" passa a listar só quem tem conta; quem compra sem login aparece só em "Pedidos". De quebra: o acompanhamento volta a mostrar o produto (o visitante não lia `order_items`).
- [x] **32. Códigos de pedido mais longos** — `SEC-3` — `PED-` + 8 caracteres sem 0/O/1/I, de bytes aleatórios fortes; os antigos continuam válidos. Exigir telefone no acompanhamento ficou desnecessário com o código longo. **Achado:** o cliente nunca recebia o código (o checkout devolvia só o id interno), então o acompanhamento dependia de a loja enviar o código à mão. Agora o código aparece na tela de pagamento e vai na mensagem de WhatsApp.

**S3 — Pedido só nasce pelo servidor** (PR #10, migration `20261208000001`) — ✅ **aplicado em produção em 2026-12-08** (app antes do banco):
- [x] **34. RPC de pedido só pela service role; sem INSERT público direto nas tabelas de pedido** — `SEC-4`, `SEC-9` — o checkout chama o RPC com a service role; antes, `validateOrderState` confere produto, cores, glitter, extras e entrega contra o catálogo (e a regra de "produto permitido" do wizard), e o frete dos Correios é recalculado pela tabela a partir do CEP/UF (`src/lib/pricing/freight.ts`, usada também pelo wizard). Nome e telefone validados no servidor. Sem recálculo em SQL.

### Fase 3 — PR B — Admin (pendente)
- [ ] **18. Dashboard real + Relatórios/Financeiro rotulados como "exemplo"** — `UI-3`.
- [ ] **19. Ligar busca e filtro de pedidos no admin** (form + `searchParams`) — `UI-4`.
- [ ] **24. Botões mortos: `disabled` + "Em breve"** (Configurações/Relatórios/Integrações) — `LAY-3`.

### Fase 4 — Performance & polimento
- [ ] **25. Remover `force-dynamic` e usar ISR** (`revalidate`) em home/produto — `EF-1` — catálogo é quase estático e hoje renderiza a cada request.
- [ ] **26. `priority` só nas imagens above-the-fold** — `NAV-1` — hoje toda 1ª imagem de produto pré-carrega, atrapalhando o LCP.
- [ ] **27. Seletores no Zustand + `useMemo` no wizard** — `EF-3` — evita re-render total e recálculo de preço a cada tecla.
- [ ] **28. Adicionar `loading.tsx`/`error.tsx`** — `NAV-2` — navegação trava no banco sem skeleton e sem recuperação de erro.
- [ ] **29. Polimentos de UI** — `LAY-1`/`LAY-2`/`LAY-4`/`UI-7`/`UI-9`/`LAY-5`/`LAY-6`/`NAV-3`/`EF-6` — pill truncada, tokens de cor, `text-xs`, tooltips, labels, shells, select de UF, logo, paginação.

---

## 12. Log de progresso

| Data | Mudança |
|---|---|
| 2026-06-24 | Documento criado. Diagnóstico inicial + decisão de descartar Asaas e seguir só com PIX estático. |
| 2026-06-24 | **Fase 0 concluída** no branch `fase-0-limpeza`: limpeza de 34 arquivos mortos + `.DS_Store` + webhook Asaas; `.gitignore`; enum de status unificado (`pending_payment`); `domain.ts` enxugado. Typecheck sem novos erros. |
| 2026-06-24 | **Fase 1 (PIX) concluída** + **Asaas removido por completo**: deletados `asaas.ts`, `OrderConfirmation`/preview; checkout único só-PIX no `CartDrawer` com QR (`react-qr-code`) + copia-e-cola gerados via `createPixPayload`/`generatePixPayload`; recebedor configurável por `.env`; `scratch/` excluído do tsconfig. `tsc` + `eslint` limpos. Tabela `payments`/colunas `asaas_*` dormentes no banco. |
| 2026-06-24 | **Fix de build (Vercel)**: o 1º commit incluiu por engano `src/middleware.ts` (convenção antiga), conflitando com `src/proxy.ts` — Next 16 exige só `proxy.ts`. Removido `middleware.ts`; a auth de admin permanece no `proxy.ts`. `next build` local concluído com sucesso (18 rotas). |
| 2026-06-24 | **Fase 2 (5/6)** no branch `fase-2-coerencia`: embalagem removida do fluxo (COE-3); `PERSONALIZATION_FEE` centralizada (COE-5); cliente buscado por email sem `listUsers` (EF-2); cancelamento devolve estoque via RPC (EF-5); migration que dropa a M2M (COE-6). EF-4 adiado. **2 migrations novas a aplicar no Supabase.** `next build` + eslint OK. |
| 2026-06-24 | **Fase 3 — PR A (vitrine)** no branch `fase-3-vitrine`: busca real do header (`/busca` + `searchProducts`); acompanhamento de pedido real por código (`trackOrder`) com timeline canônica; footer/nav corrigidos ("Coleções", Outlet removido, links reais); prova social suavizada. `next build` (19 rotas) + eslint OK. PR B (admin) a seguir. |
| 2026-12-07 | **Retomada após ~5 meses.** Acompanhamento: `ilike` → `eq` (curingas `%`/`_` permitiam varrer pedidos). **PR #3 mergeado** (Fase 3A na `main`). Protocolo de colaboração e avaliação crítica adicionado ao `AGENTS.md`. Limpeza: 14 módulos sem uso removidos (HIG-4), README real e `.env.example` alinhado ao código (HIG-5). Auditoria de RLS revelou **SEC-1/SEC-2** (críticos, anteriores às fases) → nova **Fase S**, recomendada como próxima frente. Pendências operacionais consolidadas em §10. `PIX_KEY` corrigida no `.env.local`. |
| 2026-12-07 | PRs #3 e #4 na `main`; deploy de produção OK. (Os dois primeiros deploys da Vercel falharam por instabilidade: a mesma árvore passou ao reexecutar.) `sitemap.xml` ainda listava `/produtos` e `/contato`, que não existem (escapou da correção UI-5): agora lista só rotas reais. Removidos 5 SVGs de exemplo do create-next-app sem uso em `public/`. |
| 2026-12-07 | **Supabase reativado** (pausado por inatividade; loja com HTTP 500 desde ~julho). Auditoria do banco de produção: RLS idêntica às migrations (SEC-1/SEC-2 confirmados), cadastro aberto com autoconfirmação (SEC-5), RPC de pedido aceita preço do chamador (SEC-4). Migrations pendentes aplicadas e ajustes manuais registrados (OPS-2); função de cancelamento corrigida antes de aplicar (SEC-6). **Erro e reversão:** a `20260624000000` dropou `product_category_links` com base na premissa "M2M morta" (COE-6), mas o admin de produtos usa essa tabela; ela foi recriada com estrutura, policies e os 6 vínculos (salvos antes do drop) em ~15 min, e a migration foi removida. Lição: verificar o uso no código (grep), não só o comentário do plano, antes de qualquer DROP. Tipos regenerados revelaram CPF/CNPJ descartado em silêncio no checkout (COE-7). |
| 2026-12-07 | **Fase S — S1** no branch `fase-s1-acesso-admin`: `public.is_admin()` (lê `app_metadata.role`) e policies de admin das 10 tabelas trocadas; cancelamento só por admin; cliente edita só nome/telefone do próprio cadastro (antes dependia da policy de admin aberta); leitura pública do estoque; `search_path` fixo em `handle_new_user`. No app: regra única de admin (`src/lib/auth/admin.ts`, fim do `ADMIN_EMAILS`) e `requireAdmin()` nas 12 server actions do painel (SEC-7: nenhuma conferia o papel, e o upload de imagem usava a service role antes de qualquer checagem). Testes de RLS (`pnpm test:rls`): 20 de 43 falham no banco atual, 43/43 com a migration, rodando contra produção com rollback (sem alterar nada; conferido depois). Novo achado SEC-8 (pedido ligado à conta pelo e-mail digitado) para o S2. `tsc` e `next build` OK; lint com os mesmos 7 erros pré-existentes (HIG-8). |
| 2026-12-07 | **S1 aplicado em produção**, numa única transação: migration `20261207000001`, as 2 contas de `ADMIN_EMAILS` marcadas com `app_metadata.role = 'admin'` e registro no histórico (13 migrations). `pnpm test:rls` no banco real: 43/43. Conferido pela API pública: visitante lê o estoque, não altera categorias (0 linhas) e não chama o cancelamento (`permission denied`). Loja respondendo 200. Tipos regenerados (só entrou `is_admin`). `ADMIN_EMAILS` pode sair da Vercel. |
| 2026-12-08 | Teste do S1 no painel (pela usuária): salvar estoque funciona como admin. O teste revelou o **COE-8**: o estoque era lido no formato errado desde o commit inicial (painel mostrava 0 em tudo; vitrine nunca marcava extra esgotado; item sem linha de estoque "salvava" sem gravar). Corrigido: leitura como objeto e salvar com upsert. `pnpm test:rls` ganhou 2 verificações de upsert (45/45). |
| 2026-12-08 | **Fase S — S2** no branch `fase-s2-pedidos-privados`: fim da leitura pública de pedidos; cliente vê só os próprios; acompanhamento por `track_order()`; códigos novos com 8 caracteres de gerador forte; pedido ligado à conta só com login (SEC-8) e fim da conta criada em silêncio; o código do pedido passa a aparecer na tela de pagamento e na mensagem de WhatsApp (antes o cliente nunca o recebia). Função de criação de pedido regravada a partir da definição de produção (só mudam o código e o `search_path`). `pnpm test:rls`: 9 de 58 falham no banco atual, 58/58 com a migration. `tsc`, `next build` e eslint dos arquivos alterados OK. |
| 2026-12-08 | **S2 aplicado em produção** (migration + registro no histórico, numa transação; 14 migrations). `pnpm test:rls` no banco real: 58/58. Conferido pela API pública: visitante não lista pedidos (`[]`) e acompanha um pedido antigo pelo código, em minúsculas, com o nome do produto. Tipos regenerados iguais aos escritos à mão. |
| 2026-12-08 | **Fase S — S3** no branch `fase-s3-pedido-pelo-servidor`: RPC de pedido só pela service role e sem INSERT público nas tabelas de pedido (SEC-4); o servidor passa a validar cada opção contra o catálogo e a recalcular o frete dos Correios em vez de aceitar o do navegador (SEC-9, achado aqui). `pnpm test:rls`: 7 de 66 falham no banco atual (visitante cria pedido de R$ 0,01 pelo RPC), 66/66 com a migration. Ordem de implantação invertida: app antes do banco. Achado: o endereço de entrega não chega à loja (COE-9). `tsc` e `next build` OK. |
| 2026-12-08 | **S3 aplicado em produção** depois do deploy do app (PR #10): RPC de pedido só pela service role, sem INSERT público (15 migrations no histórico). `pnpm test:rls` no banco real: 66/66. Conferido pela API pública: visitante recebe `permission denied` na função de criar pedido e violação de RLS ao inserir pedido direto (nada gravado). Loja respondendo 200. **Fase S concluída.** |
| 2026-12-08 | **Teste de compra em produção** (pela usuária, guiado). Bloqueios achados, todos antigos e corrigidos no mesmo dia, cada um verificado com Playwright no site no ar (só cliques; nada gravado): **COE-10** (#12) o wizard desfazia as escolhas: entrada pelo link aplicada a cada mudança de estado; **COE-11** (#13) a chave "Adicionais" nunca abria a lista; **COE-12** (#14) o painel não abria pedidos: `params` síncrono, removido no Next 16. A Vercel falhou num deploy e não iniciou outro: os dois foram reexecutados com commit vazio. PIX configurado na Vercel pela usuária; o copia-e-cola revelou a chave de celular sem `+55`, já corrigida. Pedido de teste conferido no banco (R$ 26,90; entrada R$ 13,45; Pompom e PAC gravados). |
| 2026-12-08 | **Teste de compra concluído:** QR lido no app do banco; os 3 pedidos de teste cancelados pelo painel; conferido no banco: status `cancelled` nos três e estoque igual ao de antes do teste (Pompom 29, Folha de ouro 50, Pingente 39, Tassel 30). OPS-1 e OPS-5 ✅. Próxima frente: COE-9. |
| 2026-12-08 | **COE-9** no branch `coe9-endereco-entrega`: o wizard não pedia o número (premissa corrigida). Campos de endereço no passo de Entrega (Correios), servidor valida, 7 colunas `shipping_*` em `orders` (CEP e UF com CHECK de formato) e parâmetro opcional `p_shipping_address` no RPC, recriado a partir da definição de produção (conferida idêntica à do S2). Por ser opcional, o app atual segue criando pedidos depois da migration: **banco primeiro, app depois**. `pnpm test:rls`: 67/71 no banco atual (só as 4 novas falham), 71/71 com a migration. Sonda pela API (produto inexistente, nada gravado): a chamada atual acha a função. Achado: frete cobrado por item (COE-13). |
| 2026-12-09 | **COE-9 — banco aplicado** (com OK da usuária): migration `20261208000002` aplicada e registrada no histórico numa única transação. Conferido no banco real: 7 colunas `shipping_*` e os 2 CHECKs em `orders`; uma só versão da função (21 parâmetros), EXECUTE só para `service_role`; `pnpm test:rls` 71/71; sonda pela API: chamada atual e chamada com endereço acham a função, nada gravado; tipos gerados idênticos aos de `src/types/database.ts`. Falta: merge do PR #15 (app). |
| 2026-12-09 | **COE-9 no ar** (merge do #15 com OK da usuária; deploy de produção OK). Playwright em produção, sem criar pedido: campos, trava do Continuar, resumo e Retirada sem endereço. **Pedido de teste da usuária** (PED-3L2CWMY4, PAC, Paulínia/SP): resumo com "Entregar em", cartão Entrega no painel e endereço gravado nas 7 colunas; cancelado pelo painel (sem extras, estoque não envolvido). Achados no teste: emojis das mensagens de WhatsApp viram "�" (COE-14) e o número da loja não está na Vercel (OPS-4, agora 🔴). |
| 2026-12-09 | **COE-14** no branch `whatsapp-links`: helper único em `src/lib/whatsapp.ts` (`api.whatsapp.com/send`) para loja, rodapé, cabeçalho, botão flutuante, Minha conta, sacola e painel; sai o número fictício de reserva. Conferido: o link gerado com o resumo do pedido chega ao WhatsApp Web com emojis e quebras de linha intactos. `tsc` e `next build` OK; lint sem nada novo. |
