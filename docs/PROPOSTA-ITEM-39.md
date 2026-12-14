# Proposta técnica e operacional: item 39 (pedidos aguardando pagamento, abuso e cancelamentos)

**Status:** aprovada com ajustes na revisão de 2026-12-13 (§10). **A 39a está em produção desde 2026-12-13** (PR #43, `3e36ed7`; §11). A proposta definitiva da 39b está em [`PROPOSTA-ITEM-39B.md`](PROPOSTA-ITEM-39B.md); ela substitui a §3.3 e deixou o BotID de fora (por depender da Vercel), com o ALTCHA preparado no lugar. A 39c depende das regras comerciais (§10.3).
**Base:** `main` em `2330037`, com o item 38 encerrado em produção.
**Cobre:** EF-5 (pedido não pago segura estoque), SEC-11 (criação de pedidos sem limite), OPS-10 (cancelamento, materiais e reembolso) e o pagamento feito depois do cancelamento.

Convenção: **[F]** fato verificado (código, banco, documentação oficial), **[I]** inferência, **[R]** recomendação.

---

## Resumo

1. **Sinalizar sem criar status nem rotina agendada.** "A revisar" é uma consulta: o pedido aguarda pagamento há mais de 48 h, prazo a aprovar. O painel mostra os pedidos nessa situação e um roteiro de revisão: conferir o extrato pelo txid, confirmar, lembrar o cliente ou cancelar. Nada é cancelado sozinho.
2. **Pagamento dentro do prazo é sempre honrado.** Como nada cancela sozinho, um pagamento conferido depois do prazo não causa dano: a Ana confirma normalmente.
3. **O PIX estático não expira** [F]. Pagamento depois do cancelamento só se resolve com procedimento e registro: novo pedido, se houver estoque, ou reembolso integral. Reabrir o pedido cancelado não é recomendado.
4. **Contra abuso, três camadas gratuitas e proporcionais:** limites atômicos no banco, por telefone e por origem; o BotID Basic da Vercel na confirmação da compra; e a revisão manual com a reserva de estoque visível. Nenhuma basta sozinha.
5. **Cancelamento e reembolso (OPS-10):** um registro de reembolso separado do status. A devolução de estoque continua como é, com um aviso para ajustar quando o material já foi usado.
6. **Três etapas independentes:** 39a (painel, sem mudança no banco) primeiro; 39b (limites na criação do pedido) com migration e implantação própria; 39c (reembolso) depois das decisões da Ana.

---

## 1. Fatos que orientam o desenho

- **[F] Status e estoque (item 37):**
  - a matriz permite aguardando → pago → em produção → pronto → enviado → entregue;
  - é possível cancelar até "pronto";
  - todo cancelamento devolve exatamente o que foi baixado na criação (`orders.estoque_reservado`);
  - um pedido cancelado não muda mais de status.
- **[F] O que o pedido registra:** `created_at` e `updated_at`. Não há data da confirmação do pagamento, motivo de cancelamento nem registro de reembolso.
- **[F] O PIX é estático:** chave, valor da entrada e txid = código do pedido. Não tem vencimento, que só existe na cobrança dinâmica, feita por um PSP; o Asaas foi descartado. O campo 01 = 12 só pede ao app do banco que não reutilize o código; não impede pagar um pedido já cancelado com o copia-e-cola guardado.
- **[F] A confirmação é manual, pelo extrato.** O site deixa de mostrar o QR assim que o status sai de "aguardando pagamento" (verificado em produção em 2026-12-13, PED-ZLQBKMT7). Ainda não se sabe se o extrato do banco da loja mostra o txid (OPS-5).
- **[F] Painel:** lista com filtro por status e grupos; o início do painel tem atalho para "aguardando pagamento". Não há idade do pedido nem alerta de pedido parado.
- **[F] Criação de pedidos:** pública, sem login e sem limite. A ação do servidor pode ser chamada por um script.
  - O estoque controlado é pequeno: Chaveiro 1, Tassel 30, Pompom 30, Pingente 40, Folha de ouro 50.
  - Um único pedido não pago segura o Chaveiro.
  - O registro no aparelho (item 38) evita duplicidade, não abuso.
- **[F] Volume:** 14 pedidos no total, todos de teste e cancelados. [I] O volume esperado é baixo: loja artesanal, confirmação manual.
- **[F] Plataforma** (documentação da Vercel):
  - o `X-Forwarded-For` que chega à função é sobrescrito pela Vercel, "para evitar falsificação de IP";
  - o **BotID Basic é gratuito em todos os planos** e funciona com Server Actions;
  - o limite de requisições do firewall (WAF) existe no plano gratuito, com **uma** regra.
- **[F] Técnica disponível:** o cliente do Supabase permite enviar um cabeçalho por chamada (`setHeader`), e o PostgREST expõe os cabeçalhos à função (`request.headers`). Dá para passar a origem da compra sem mudar a assinatura da função outra vez.

---

## 2. Avaliação crítica das premissas

| Premissa ou ideia | Avaliação | Recomendação |
|---|---|---|
| "Pedido vencido" como status novo | Mexeria na matriz do item 37, no acompanhamento público, nas regras de estoque e nos testes, para algo que é só uma consulta | **Não criar status.** "A revisar" = aguardando pagamento + idade |
| Uma rotina agendada para marcar vencidos | Desnecessária: a idade se calcula na hora da leitura, e o volume dispensa até índice | Sem rotina e sem custo |
| O prazo de 48 h como expiração | Sem cancelamento automático, o prazo é **gatilho de revisão**. Dizer ao cliente que o pedido "expira" seria uma regra comercial | Tratar como "a revisar"; a comunicação ao cliente fica para a Ana (§6) |
| Resolver o pagamento depois do cancelamento no sistema | Impossível com PIX estático. O vencimento exige cobrança dinâmica por PSP (custo e integração) | Procedimento + registro (§3.2 e §3.4) |
| Limite por telefone como proteção | Concordo: não basta, porque o telefone é inventado à vontade. Serve contra duplicidade acidental | Uma camada entre três (§3.3) |
| Limite por IP | Também contornável (troca de IP), mas encarece o abuso. A Vercel informa o IP sem deixar o cliente falsificá-lo [F, conferir na prática] | Uma camada, com IP pseudonimizado e retenção curta |
| Reservar estoque só ao confirmar o pagamento | Eliminaria a retenção por abuso e por abandono. Em troca, abre venda acima do estoque (dois pagam pela última unidade, e um recebe reembolso) e reabre os itens 37 e 38 | **Não agora.** Reavaliar se a retenção virar problema real |
| Cancelamento em lote | Fora, como decidido em 2026-12-10 | Mantido fora |
| OPS-10 (2): a admin decide, por material, o que volta ao estoque | A proposta de 2026-12-10 previa função e tela com a decisão. No volume atual, o mesmo resultado sai mais simples | Manter a devolução integral e avisar, no cancelamento em produção ou pronto, para ajustar o estoque se o material foi usado |

---

## 3. Proposta

### 3.1 Etapa 39a: sinalização e revisão (primeira; só painel)

**Regra:** um pedido está "a revisar" quando está em `pending_payment` com `created_at` há mais de **P horas**. P = 48, a aprovar. Fica numa constante única do código.

**Painel:**
- **Lista de pedidos:** filtro "A revisar (aguardando há mais de 48 h)", a idade de cada pedido ("há 2 dias") e destaque visual para os que passaram do prazo.
- **Início do painel:** contagem "a revisar" ao lado do atalho de "aguardando pagamento".
- **Página do pedido a revisar:** um bloco "Revisão", com o roteiro:
  1. procurar no extrato o **txid** (já mostrado, com botão de copiar) e o valor da entrada;
  2. se o pagamento estiver lá: **Confirmar pagamento**, que funciona depois do prazo como antes;
  3. se não estiver: **lembrar o cliente** ou **cancelar**. O lembrete é um botão que abre o WhatsApp com uma mensagem pronta; a Ana revisa e envia, e nada é enviado sozinho.
- **Cancelamento de pedido não pago:** o diálogo lembra que "o PIX continua pagável; avise o cliente para não pagar", com o botão da mensagem de cancelamento.
- **Reserva visível:** quanto de cada opção física está reservado por pedidos aguardando pagamento, e quanto disso está "a revisar". Ajuda a ver retenção (abandono ou abuso).

**Banco:** nenhuma mudança. **Custo:** nenhum.
**Testes:** unitário da regra (o limite exato, fuso horário), e2e do painel (filtro, contagem, roteiro) e regressão do painel do item 37.

### 3.2 Pagamento conferido depois do prazo e pagamento depois do cancelamento

- **Pago dentro do prazo, conferido depois:** nada a fazer no sistema. O pedido continua aguardando e a Ana confirma. [R] Regra: **pagamento feito dentro do prazo é sempre honrado**, mesmo que a Ana só o veja depois.
- **Pago depois do cancelamento:** acontece quando o cliente guardou o copia-e-cola. O site já não mostra o QR de pedido cancelado.
  1. **Identificar:** o txid do extrato é o código do pedido.
  2. **Resolver, conforme a regra da Ana (§6):**
     - **(a) novo pedido**, se houver estoque: o cliente monta a sacola de novo, ou a loja ajuda; a Ana confirma o pagamento do pedido novo referindo o PIX já recebido, e o cliente não paga outra vez;
     - **(b) reembolso integral**, pela devolução do Pix no app do banco. [I] O prazo usual da devolução é de até 90 dias; conferir no banco da loja.
  3. **Registrar** (39c): "pagamento recebido depois do cancelamento", com o reembolso pendente ou feito.
- **Por que não reabrir o pedido cancelado:** a matriz do item 37 não permite, o estoque já foi devolvido e pode ter sido vendido. Um pedido novo reserva de novo, de forma atômica e com a recusa por falta de estoque que já existe.

### 3.3 Etapa 39b: proteção contra criação abusiva (SEC-11)

> **Substituída** pela proposta definitiva em [`PROPOSTA-ITEM-39B.md`](PROPOSTA-ITEM-39B.md): não depende da Vercel, tem retenção por tarefa no banco, conta pedidos não pagos por origem por causa do CGNAT e deixa o desafio contra robôs preparado, ativado por gatilho.

**Objetivo proporcional:** encarecer o abuso automatizado, impedir que uma pessoa retenha muito estoque sem pagar e tornar visível o que passar. Não é "impossibilitar".

**Camada 1: limites no banco, atômicos, dentro da função de criar pedido.**
- Limites (valores a aprovar, §6):
  - **por telefone** (dígitos): no máximo **3 pedidos aguardando pagamento**;
  - **por origem** (IP pseudonimizado): no máximo **5 pedidos por hora** e **10 por dia**.
- **Origem:** HMAC do IP informado pela Vercel, com um segredo que o servidor já tem. Vai à função por um cabeçalho da chamada, sem mudar a assinatura. Fica numa tabela própria de contagem, que a própria função limpa depois de 24 h; **nunca é gravada no pedido**. Sem origem (chamada fora do PostgREST), vale só o limite por telefone.
- **Atomicidade:** trava por chave (telefone, origem) dentro da transação. Dois pedidos simultâneos não passam do limite. É o mesmo padrão do item 38: `CREATE OR REPLACE` com a mesma assinatura, migration ensaiada e implantação com trava.
- **Mensagem ao cliente:** "Você já tem pedidos aguardando pagamento. Pague a entrada ou fale com a gente no WhatsApp." Nada é gravado.

**Camada 2: BotID Basic (Vercel), na confirmação da compra.**
- Gratuito, sem conta externa: é um pacote da própria plataforma que já hospeda o site.
- Barra scripts que chamam a ação do servidor sem navegador, o abuso mais barato.
- [I] Não para um navegador automatizado sofisticado; o modo avançado é pago e fica de fora.
- É uma dependência nova: testar no local e numa prévia antes.

**Camada 3: visibilidade e revisão (39a).**
- A reserva por pedidos aguardando pagamento fica visível no painel.
- Vários pedidos do mesmo telefone aparecem em destaque.
- A revisão manual resolve o restante no volume esperado.

**Não recomendado agora:**

| Opção | Motivo |
|---|---|
| CAPTCHA visível | Atrito na compra |
| Turnstile (Cloudflare) | Mesmo efeito do BotID, com mais um terceiro processando dados |
| Verificação do telefone por código | Custo (SMS/WhatsApp) |
| Exigir login para comprar | Atrito (SEC-5) |
| Regra de WAF | Uma só no plano gratuito. As ações do servidor usam o mesmo caminho da página, e o identificador muda a cada build: a regra seria grossa |

**Limitações conhecidas:**
- telefone inventado e IP trocado contornam a camada 1;
- um navegador automatizado contorna a camada 2;
- dentro dos limites, uma pessoa ainda retém até 3 pedidos de estoque por 48 h, o que a revisão trata.

[R] É o equilíbrio adequado ao volume e ao custo zero. Se houver abuso real, o próximo passo é reduzir a reserva de opções escassas (por exemplo, o Chaveiro) ou reavaliar a reserva só na confirmação.

**Privacidade:**
- o HMAC do IP é dado pessoal pseudonimizado;
- retenção de 24 h, sem ligação com o pedido e sem leitura pelo painel;
- [R] mencionar na política de privacidade, se o site tiver uma.

**Testes:**
- banco: limites exatos, telefone normalizado, limpeza, sem origem;
- corridas: dois pedidos simultâneos no limite, só um passa;
- compatibilidade pela API: a migration aplicada com o app chamando;
- navegador: a mensagem ao cliente.

### 3.4 Etapa 39c: cancelamento, materiais e reembolso (OPS-10)

- ~~**Estoque:** a regra fica como está. Todo cancelamento devolve exatamente o que foi reservado, e enviado ou entregue não cancela. **Novo:** ao cancelar um pedido "em produção" ou "pronto", o painel avisa que o estoque das opções X foi devolvido e que, se o material foi usado, é preciso ajustar em Estoque. Isso substitui, por ora, a decisão por material (OPS-10 (2)).~~ **Recusado na revisão (§10.3):** a devolução integral deixaria disponível, por algum tempo, material que não existe. Volta a valer a decisão administrativa por material, aplicada de forma coerente e atômica no cancelamento.
- **Reembolso: registro separado do status, sem mudar a matriz.**
  - Situação: "não se aplica", "pendente" ou "feito", com valor e data.
  - Aparece para o pedido cancelado que teve o pagamento confirmado e para o que recebeu pagamento depois de cancelado.
  - Migration pequena: colunas com `CHECK` e escrita só pelo admin.
- **Motivo do cancelamento:** opcional, um texto curto, para a Ana saber depois por que cancelou (não pagou, desistiu, abuso). Só se a Ana quiser (§6).
- **Depende das regras comerciais (§6).** Por isso fica depois da 39a.

### 3.5 Relação com status, transições e estoque

| Ponto | Matriz de status | Estoque | Banco |
|---|---|---|---|
| "A revisar" (39a) | inalterada | inalterado | nenhuma mudança |
| Limites (39b) | inalterada | recusa antes de reservar (nada gravado) | função de criar pedido (mesma assinatura) e tabela de contagem |
| Reembolso (39c) | inalterada | inalterado | colunas no pedido |
| Aviso de material (39c) | inalterada | devolução integral, como hoje | nenhuma |
| Pagamento após cancelamento | inalterada (sem reabrir) | um pedido novo reserva de novo | só o registro da 39c |

---

## 4. O que implementar junto e o que separar

1. **39a sozinha, primeiro.** É só painel e consulta: o menor risco, o maior efeito imediato (EF-5) e a base da revisão manual de que as outras dependem. Precisa só do prazo (§6, decisão 1).
2. **39b separada.** Mexe na criação de pedidos, o caminho mais sensível. Tem migration, ensaio, implantação com trava e, provavelmente, um pedido de teste controlado. Precisa dos valores dos limites.
3. **39c depois das regras comerciais.** Até lá, o procedimento da §3.2 vale com anotação fora do sistema.
4. **O procedimento de revisão e de pagamento depois do cancelamento** pode valer já, como roteiro para a Ana, antes de qualquer código.

---

## 5. Decisões técnicas (minhas; para os revisores confirmarem)

1. Sem status novo e sem rotina agendada: "a revisar" é consulta.
2. O prazo fica numa constante no código. Uma tela de configuração só se a Ana quiser mudar o prazo com frequência.
3. Os limites ficam na função de criar pedido (atômicos), e não no servidor: no servidor, requisições paralelas passariam do limite.
4. A origem vai por cabeçalho da chamada, para não mudar a assinatura da função; o IP é pseudonimizado com HMAC e guardado por 24 h numa tabela separada.
5. BotID Basic em vez de Turnstile: mesmo efeito, sem um terceiro novo.
6. Reembolso como atributo do pedido, e não como status.
7. Nada de cancelamento automático nem em lote, mantendo as decisões de 2026-12-10.

---

## 6. Decisões comerciais da Ana

| # | Decisão | Recomendação | Por quê |
|---|---|---|---|
| 1 | Prazo para "a revisar" | **48 h** desde o pedido | Dá um fim de semana ao cliente sem segurar o estoque por muito tempo |
| 2 | Informar um prazo ao cliente? | **Sim**, na tela de pagamento e na mensagem: "pague a entrada em até 48 h", sem prometer cancelamento automático | Clareza para o cliente; a Ana mantém a flexibilidade |
| 3 | Lembrete antes do prazo | **Opcional**, manual, por volta de 24 h, com mensagem pronta | Muitos abandonos são esquecimento |
| 4 | Pedido "a revisar" sem pagamento e sem resposta | **Cancelar depois de mais 24 h do lembrete** (cerca de 72 h no total) | Libera o estoque com prazo previsível |
| 5 | Pagamento feito dentro do prazo e conferido depois | **Sempre honrar** | O atraso é da conferência, não do cliente |
| 6 | Pagamento depois do cancelamento | **O cliente escolhe:** novo pedido (se houver estoque) ou reembolso integral | Justo e simples; não reabre pedido cancelado |
| 7 | Reembolso ao cancelar pedido pago | **Integral antes da produção.** Em produção ou pronto: integral, ou descontado o material, conforme a Ana | Regra que precisa ser dita ao cliente antes da compra |
| 8 | Material já usado num cancelamento em produção | **A Ana ajusta o estoque**, com o aviso do painel | Simples no volume atual |
| 9 | Limites contra abuso | **3** pedidos aguardando por telefone; **5 por hora e 10 por dia** por origem | Não atrapalha quem compra para várias pessoas, e barra a repetição |
| 10 | Motivo do cancelamento | Registrar, opcional | Ajuda a ver padrões (abandono, abuso) |
| 11 | Política de privacidade | Mencionar o uso de dados técnicos (IP pseudonimizado, 24 h) contra abuso | Transparência (LGPD) |

---

## 7. Riscos, dependências e testes

- **39a:**
  - risco baixo, só leitura e tela;
  - o cuidado é o fuso horário (o banco grava em UTC; o painel mostra no horário de Brasília) e o limite exato do prazo.
- **39b:**
  - mexe na criação de pedidos;
  - um erro no limite recusaria clientes legítimos, mitigado por mensagem clara, testes de banco e de corrida, ensaio e implantação como a do item 38;
  - o BotID precisa de teste numa prévia (a prévia usa o banco de produção, então o teste não pode criar pedido) e no local.
- **39c:**
  - colunas novas no pedido, com escrita só pelo admin;
  - precisa da revisão de permissões, como no item 38.
- **Dependências:** a 39a só precisa da decisão 1; a 39b das decisões 9 e 11; a 39c das decisões 6, 7, 8 e 10.

---

## 8. Autorizações necessárias

Nenhuma ainda: esta proposta é só documentação.

Para seguir:
1. aprovar a proposta e as decisões comerciais da §6;
2. autorizar a implementação local da 39a, com PR;
3. depois, a 39b e a 39c, cada uma com sua autorização de implementação e de produção.

Nenhuma etapa tem custo.

---

## 9. Outros achados (fora do item 39)

- **Termos da Vercel:** a documentação de limites lida não restringe uso comercial no plano gratuito, mas os Termos de Serviço não foram lidos. [R] A Ana deve conferir o plano do projeto e os termos antes de vender (OPS).
- **Riscos residuais do item 38:** registrados como COE-27, COE-28 e HIG-16, sem relação com este item.

---

## 10. Revisão de 2026-12-13: decisões e ressalvas

### 10.1 Regras aprovadas para a 39a

- **Prazo de pagamento:** 48 horas desde a criação do pedido. Depois disso, o pedido aguardando pagamento é sinalizado como **"A revisar"**.
- **Informar o prazo ao cliente**, sem dizer que o PIX expira nem que o pedido será cancelado automaticamente.
- **Lembrete:** manual, opcional, com mensagem pronta.
- **Com 72 horas**, o pedido fica **elegível para cancelamento**, mediante conferência do extrato e decisão administrativa. O lembrete não é condição para cancelar.
- **Pagamento feito dentro do prazo é honrado**, mesmo conferido depois.
- **Sem cancelamento automático e sem cancelamento em lote.** A administradora mantém flexibilidade para casos excepcionais: o painel orienta, mas não bloqueia.
- **Requisitos de implementação:**
  - regras de prazo centralizadas, sem constante nem cálculo duplicados;
  - horário do servidor, nunca o do navegador;
  - a lista, o painel inicial e o detalhe consistentes entre si;
  - conferência do extrato **sem presumir que ele mostra o txid**: também pelo valor exato da entrada, pelo período e pelo pagador;
  - a matriz de status e as regras de estoque não mudam.

### 10.2 Ressalvas para a 39b (para a próxima proposta)

- **As recuperações idempotentes não consomem limite.** Repetir a mesma compra, ou consultá-la, não conta. O limite é conferido depois da busca pela compra existente, e uma tentativa recusada não conta.
- **Telefone normalizado** da mesma forma no servidor e no banco (só dígitos, com e sem DDI).
- **Origem confiável e comportamento sem origem:** conferir na prática que a Vercel não aceita um `X-Forwarded-For` enviado pelo cliente. Definir o que acontece quando a origem não chega.
- **Retenção efetiva de 24 h.** A limpeza disparada só por pedidos novos não garante a exclusão: sem pedidos, os registros ficam. Opções: um agendamento no banco ou a tarefa diária que já existe na Vercel (com ela, a retenção máxima passa a até 48 h).
- **O BotID depende da hospedagem.** Com o OPS-11 em aberto (a Vercel Hobby não permite uso comercial), a escolha do BotID espera a decisão sobre a hospedagem.
- **Os limites (3 por telefone; 5 por hora e 10 por dia por origem)** são propostas iniciais, ainda a validar.

### 10.3 Ressalvas para a 39c

- **Recusada** a devolução integral seguida de ajuste manual (§3.4): ela deixa disponível, por algum tempo, material que não existe. Volta a valer a decisão administrativa por material reaproveitável, com restituição coerente e atômica no cancelamento.
- **[F] Risco atual, até a 39c:** cancelar um pedido "em produção" ou "pronto" já devolve hoje tudo o que foi reservado (item 37), inclusive material usado. [R] Até a 39c, evitar esse cancelamento ou, se ele for necessário, ajustar o estoque em seguida.
- **O registro de reembolso** separado do status continua aprovado conceitualmente.
- **Não descontar do reembolso o material usado** sem antes avaliar a legislação aplicável às vendas a distância de produtos personalizados (por exemplo, o direito de arrependimento do Código de Defesa do Consumidor).
- As regras definitivas serão aprovadas antes da implementação.

### 10.4 OPS-11: hospedagem comercial

- **Informado pelos revisores**, nos Termos da Vercel: o plano Hobby é restrito a uso pessoal e não comercial. Não reverifiquei.
- **É requisito para o lançamento comercial.** Não tenho acesso ao painel da Vercel para confirmar o plano atual: a Ana precisa confirmar.
- **Depois:** avaliar a Vercel Pro ou uma alternativa compatível com a arquitetura. Nada de migração nem de custo nesta etapa.

### 10.5 Situação das decisões da §6

| # | Situação |
|---|---|
| 1, 2, 3, 5 | aprovadas |
| 4 | aprovada com ajuste: elegível para cancelamento com 72 h, sem exigir lembrete |
| 6, 7, 8, 10 | pendentes (39c) |
| 9 | propostas iniciais, a validar (39b) |
| 11 | pendente (39b) |

---

## 11. Implementação da 39a (em produção desde 2026-12-13, PR #43)

**Regras numa fonte só:** `src/lib/pedidos/prazo.ts`.
- Constantes: `PRAZO_PAGAMENTO_HORAS = 48` e `CANCELAMENTO_ELEGIVEL_HORAS = 72`.
- Funções: `situacaoDoPrazo`, `prazoDePagamento`, `cancelavelDesde` e `corteARevisar`.
- O corte da consulta no banco decide exatamente como `situacaoDoPrazo`, inclusive com os microssegundos do banco (testado).
- O "agora" vem de `src/server/agora.ts`, o relógio do servidor. A tela do cliente mostra só a data-limite, calculada no servidor.

**Onde aparece:**

| Lugar | O que mostra |
|---|---|
| Lista de pedidos | Filtro "A revisar (aguardando pagamento há mais de 48 h)"; idade do pedido; marcação "A revisar" ou "A revisar · pode cancelar"; destaque da linha |
| Painel inicial | Aviso com o número de pedidos a revisar e dos que já podem ser cancelados, sempre visível, com link para a lista filtrada; o mesmo número no cartão "Aguardando pagamento" |
| Página do pedido | Cartão "Prazo de pagamento": pagar até, quanto falta ou quando o prazo passou, e a partir de quando pode cancelar. Roteiro de conferência que não depende do txid (também pelo valor exato da entrada, pelo período e pelo pagador; comprovante em caso de dúvida). Botão do lembrete (abre o WhatsApp com a mensagem pronta e o PIX; nada é enviado sozinho) |
| Cancelar um pedido não pago | O diálogo orienta sem bloquear: antes de 72 h, só por outro motivo; conferir o extrato; o PIX não expira. Depois de cancelar, a mensagem pronta pede ao cliente que não use mais o PIX |
| Estoque | "Reservado por pedidos aguardando pagamento": por material, o total e a parte em pedidos a revisar, com o número de pedidos |
| Cliente | Na tela de pagamento e no acompanhamento: "Pague a entrada até dd/mm/aaaa às hh:mm. Se precisar de mais tempo, fale com a gente." No checkout: "O prazo para pagar a entrada é de 48 horas." Nada diz que o PIX expira ou que o pedido será cancelado |

**Sem mudanças:** banco, migrations, matriz de status, regras de estoque e criação de pedidos.

**Testes:**
- `test` 157/157, com as regras, os limites exatos, a concordância com o banco, as mensagens e a contagem;
- `test:revisao` 11/11 (novo, no navegador);
- `test:checkout` 20/20, com o prazo na tela de pagamento;
- `test:painel` 7/7, `test:db` 165/165, corridas 6/6 e 6/6;
- `tsc` e `next build` OK; lint com os 9 apontamentos do HIG-8.

**Publicação (2026-12-13, autorizada):**
- PR #43 mesclado (`3e36ed7`), deploy OK.
- Verificação sem escrita no site publicado:
  - rotas 200, `/admin` leva ao login;
  - o acompanhamento do pedido de teste cancelado não mostra prazo;
  - o checkout, com uma sacola injetada e sem confirmar, mostra "O prazo para pagar a entrada é de 48 horas";
  - nenhum erro de JavaScript;
  - banco igual (14 pedidos cancelados, 22 migrations, a mesma função).
- O painel publicado não foi aberto por mim (sem login de administrador em produção). Com nenhum pedido em aberto, ele não mostra aviso de revisão, e o estoque mostra "Nenhum material reservado por pedido não pago".
