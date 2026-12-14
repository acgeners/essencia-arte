# Proposta definitiva: etapa 39b (proteção contra criação abusiva de pedidos, SEC-11)

**Status:** proposta, 2026-12-13. **Nada implementado.** A implementação, a migration e a implantação exigem aprovação própria.
**Base:** `main` em `3e36ed7` (39a em produção). Incorpora as ressalvas da revisão (`docs/PROPOSTA-ITEM-39.md`, §10.2) e a orientação de não depender só da Vercel (OPS-11).
**Substitui** a §3.3 da proposta do item 39.

Convenção: **[F]** fato verificado, **[I]** inferência, **[R]** recomendação.

---

## Resumo

- **O núcleo fica no banco**, atômico, dentro da função de criar pedido. São dois limites:
  - **por telefone:** até 3 pedidos aguardando pagamento;
  - **por origem da conexão:** até 5 pedidos não pagos em 72 h e até 10 pedidos por hora.
  Tudo roda no Postgres do Supabase, sem depender da hospedagem.
- **Repetir ou consultar a mesma compra nunca consome limite.** A busca pela compra existente vem antes da conferência, e uma recusa não deixa rastro.
- **A origem é o IP pseudonimizado** (HMAC, com IPv6 reduzido ao prefixo /64). O cabeçalho de onde ele vem é configurável por hospedagem. Ele vai numa tabela separada, apagada em 72 h por uma tarefa agendada **no próprio banco** (pg_cron), e não por pedidos novos.
- **Sem a origem, a loja continua vendendo:** vale o limite por telefone, e o painel avisa que a proteção por origem está inativa.
- **O desafio contra robôs** fica preparado, mas **não entra agora**: ALTCHA, de código aberto e rodando no próprio servidor, em vez do BotID (só Vercel) ou do Turnstile (terceiro). Há gatilhos objetivos para ativá-lo.

---

## 1. Fatos verificados para esta proposta

- [F] Uma função do banco lê os cabeçalhos da chamada à API (`current_setting('request.headers')`). O cliente do Supabase manda um cabeçalho por chamada (`setHeader`). Sem o cabeçalho, o valor vem nulo. Experimento no banco local em 2026-12-13; a função de teste foi apagada.
- [F] O **pg_cron 1.6.4 está disponível no banco de produção**, mas não instalado (leitura em 2026-12-13). O `supabase_vault` já está instalado. Instalar o pg_cron é uma migration sem custo [I]: a documentação do Supabase lida não fala de restrição por plano.
- [F] **ALTCHA:** de código aberto (MIT), roda no próprio servidor, sem serviço externo nem cadastro. Funciona por prova de trabalho, com verificação criptográfica no servidor e biblioteca para Node.js (altcha.org).
- [F] **Cloudflare Turnstile:** gratuito, sem limite de desafios, e funciona fora da Cloudflare. Ainda assim, é um terceiro que processa dados do visitante.
- [F] **BotID:** gratuito no modo básico, mas exclusivo da Vercel. Com o OPS-11 em aberto, deixa de ser candidato principal.
- [F] **Hoje:** nenhum pedido em aberto, e 14 pedidos ao todo, todos de teste. O estoque controlado é pequeno (o Chaveiro tem 1 unidade).

---

## 2. Ameaças e o que é proporcional

| Ameaça | Exemplo | Resposta proposta |
|---|---|---|
| A1. Repetição acidental | Cliente que confirma de novo ou faz vários pedidos e não paga | Limite por telefone |
| A2. Script simples | Alguém chama a ação do servidor em série, de uma conexão, com telefones inventados | Limites por origem |
| A3. Ataque distribuído | Muitas conexões, telefones inventados, navegador automatizado | Não há defesa barata completa. Revisão manual (39a) + desafio ALTCHA ativado pelos gatilhos da §5 |

[R] Sem incidente e com volume baixo, A1 e A2 justificam implementação agora. A3 justifica preparação, não ativação.

---

## 3. Desenho

### 3.1 Ordem dentro da função de criar pedido

Fica na mesma transação. A assinatura não muda: `CREATE OR REPLACE`, como no fechamento do item 38.

1. Conferências de formato, como hoje.
2. **Travas por chave**, sempre na mesma ordem, primeiro o telefone e depois a origem (`pg_advisory_xact_lock`). Dois pedidos simultâneos da mesma pessoa se esperam e não passam juntos do limite. A ordem fixa evita ciclo entre as travas.
3. **Busca pela compra existente** (item 38), **depois** das travas. Uma repetição que esperou a trava encontra o pedido que acabou de ser gravado e o devolve. **Repetição nunca é recusada por limite nem consome limite.**
4. **Limites:**
   - **telefone:** pedidos aguardando pagamento com o mesmo telefone normalizado ≥ 3 → recusa `EA005`;
   - **origem:** pedidos ainda não pagos, criados na mesma origem nas últimas 72 h, ≥ 5, ou pedidos da mesma origem na última hora ≥ 10 → recusa `EA006`.
5. Gravação do pedido, como hoje, e **registro da origem** (pedido, origem, data) na mesma transação. **Recusa = transação desfeita = nada conta.**

### 3.2 Telefone normalizado

- **Regra:** só dígitos; tirar o 55 do começo quando sobram 10 ou 11 dígitos. Assim, `(11) 98765-4321`, `11987654321` e `+55 11 98765-4321` contam como o mesmo telefone.
- **Implementação:** uma função no banco (`telefone_normalizado`, IMMUTABLE) e a mesma regra no servidor, testadas com os **mesmos vetores** nos dois lados.
- **Não muda o que é gravado:** a contagem usa a função sobre `orders.customer_phone`.

### 3.3 Origem confiável, em qualquer hospedagem

- **De onde vem o IP**, conforme a hospedagem:

  | Situação | Cabeçalho usado |
  |---|---|
  | Na Vercel (variável `VERCEL` presente) | `x-forwarded-for`, que a Vercel sobrescreve para evitar falsificação [F, a conferir na prática numa prévia] |
  | Fora da Vercel | só o que estiver em `ORIGEM_CABECALHO` (por exemplo, `cf-connecting-ip` atrás da Cloudflare) |
  | Fora da Vercel, sem configuração | **nenhum**: nunca confiar no `x-forwarded-for` de uma hospedagem desconhecida, que o cliente pode falsificar |

- **Normalização:** IPv4 inteiro; IPv6 reduzido ao prefixo /64. Um aparelho com IPv6 troca de endereço dentro do prefixo à vontade; cada cliente tem o seu prefixo.
- **Pseudonimização:**
  - HMAC-SHA256 do IP normalizado, com um segredo do servidor;
  - [R] o segredo é derivado da chave de serviço do Supabase, que toda hospedagem já tem, para não criar configuração nova. Um segredo próprio também serve, mas exige mudar configuração;
  - o IP em claro nunca sai do servidor, e o HMAC vai ao banco por um cabeçalho da chamada.
- **Sem origem:**
  - os limites de origem não se aplicam, a loja continua vendendo e o limite por telefone continua valendo;
  - o pedido é registrado com origem vazia;
  - o painel avisa quando houve pedidos sem origem nas últimas 24 h ("proteção por origem inativa: confira a configuração"), como já faz com o PIX.

### 3.4 Retenção efetiva

- **Onde fica a origem:** numa tabela própria, `compras_por_origem` (pedido, origem, data), ligada ao pedido para contar os não pagos. Nunca é gravada em `orders` e fica sem acesso pela API. O painel só lê contagens, sem identificadores, por uma função restrita ao admin.
- **Por quanto tempo:** **72 h.** É o tempo necessário para o limite de não pagos, alinhado ao prazo de revisão da 39a. A janela de 24 h da proposta anterior não bastava para esse limite.
- **Como é apagada:** por uma **tarefa do pg_cron**, a cada hora, **no próprio banco**. A retenção máxima fica em 73 h. Não depende de pedidos novos nem da hospedagem.
- **Pausa do plano gratuito:** com o projeto pausado, nada roda, mas também nada entra; a limpeza volta na hora seguinte à reativação.
- **Dependência nova:** a tarefa agendada vive no banco (`cron.job`). O backup e a restauração precisam incluí-la, como o gatilho de `auth.users` e a publicação do realtime (SEC-14). Isso entra nos testes de recuperação.

### 3.5 O que o cliente vê

| Recusa | Mensagem | Gravação |
|---|---|---|
| `EA005` (telefone) | "Você já tem 3 pedidos aguardando pagamento. Pague a entrada de um deles ou fale com a gente no WhatsApp." | nada; a sacola fica |
| `EA006` (origem) | "Recebemos muitos pedidos desta conexão em pouco tempo. Tente de novo mais tarde ou fale com a gente no WhatsApp." | nada; a sacola fica |

- São recusas definitivas, com o tratamento que o item 38 já dá: o registro no aparelho não se perde se a compra estava incerta.
- Repetição e consulta nunca chegam a esses limites.

### 3.6 Compartilhamento de IP (CGNAT): risco considerado

[I] As operadoras móveis no Brasil costumam pôr muitos clientes atrás do mesmo IPv4. Um limite por número de pedidos criados por IP poderia barrar clientes legítimos numa promoção.

[R] Por isso, o limite principal por origem conta **pedidos não pagos**: quem paga não acumula. O limite por hora (10) só segura rajadas. O efeito sobre clientes legítimos fica mínimo, e o script que deixa pedidos sem pagar continua barrado.

---

## 4. Ressalvas da revisão e como foram tratadas

| Ressalva (§10.2) | Tratamento |
|---|---|
| Recuperações idempotentes não consomem limite | Travas → busca da compra existente → limites; recusa desfaz tudo; a consulta é só leitura (§3.1) |
| Normalização consistente de telefones | Mesma regra no banco e no servidor, com os mesmos vetores de teste (§3.2) |
| Origem confiável e comportamento sem ela | Cabeçalho por hospedagem, sem confiar em cabeçalho desconhecido; sem origem, a loja vende com aviso no painel (§3.3) |
| Retenção efetiva | pg_cron no banco, de hora em hora, independente de pedidos e da hospedagem (§3.4) |
| BotID depende da hospedagem | Fora do desenho principal; o desafio candidato é o ALTCHA, que roda em qualquer lugar (§5) |
| Valores iniciais a validar | Telefone 3; origem 5 não pagos em 72 h e 10 por hora, ajustados pelo CGNAT (§3.6). Decisão da Ana (§7) |

---

## 5. Desafio contra robôs: preparado, ativado por gatilho

- **Candidato:** ALTCHA.
  - Código aberto, roda no próprio servidor, sem terceiro e sem custo.
  - O navegador resolve uma prova de trabalho, que leva menos de 1 s num celular, conforme a dificuldade; o servidor confere criptograficamente.
  - Não exige mudar a política de privacidade.
- **Por que não agora:**
  - os limites da §3 já barram A1 e A2;
  - contra A3, a prova de trabalho só encarece, não impede;
  - acrescentaria um componente e um atraso no checkout sem incidente que o justifique.
- **Gatilhos para ativar** (qualquer um):
  - recusas por origem em mais de um dia da mesma semana;
  - mais da metade do estoque de alguma opção reservada por pedidos não pagos a revisar;
  - pedidos não pagos de muitos telefones diferentes num mesmo dia, fora do padrão da loja.
  Os dois últimos já aparecem no painel da 39a. O primeiro pede o contador da §6.
- **Alternativas:** Turnstile, se a Ana preferir um serviço gerenciado (é um terceiro, com nota na política de privacidade); BotID, só se a loja ficar na Vercel.

---

## 6. Visibilidade para a administradora

- **No painel:**
  - aviso de "proteção por origem inativa" (§3.3);
  - **contador de recusas por limite** nas últimas 24 h, por tipo, sem dados pessoais.
- **Como o contador funciona:** a recusa desfaz a transação, então o servidor grava o contador por uma chamada separada, só com o tipo e a hora.
- **Retenção do contador:** 7 dias, pela mesma tarefa agendada.

---

## 7. Decisões

**Comerciais (da Ana):**

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Limite por telefone | 3 pedidos aguardando pagamento |
| 2 | Limites por origem | 5 não pagos em 72 h; 10 pedidos por hora |
| 3 | Mensagens ao cliente | As da §3.5 |
| 4 | Política de privacidade | Mencionar: "dados técnicos da conexão, pseudonimizados, guardados por até 3 dias para evitar abuso" |

**Técnicas (para os revisores confirmarem):**
- limites no banco, atômicos;
- origem por cabeçalho configurável, sem confiança implícita;
- segredo derivado da chave de serviço;
- tabela separada com retenção de 72 h por pg_cron;
- sem origem, a loja vende com aviso;
- ALTCHA preparado com gatilhos;
- BotID e Turnstile como alternativas.

---

## 8. Implementação, testes e implantação (quando autorizada)

- **Migration:**
  - função `telefone_normalizado`;
  - tabela `compras_por_origem`, sem acesso pela API;
  - extensão `pg_cron` e as tarefas de limpeza;
  - `create_order_from_cart` com `CREATE OR REPLACE`, com travas, limites e os códigos `EA005` e `EA006`;
  - contador de recusas;
  - reversão sem dependência de dados.
- **Servidor:** origem (cabeçalho por hospedagem, normalização e HMAC), cabeçalho na chamada, mensagens, contador e aviso no painel.
- **Testes:**
  - banco: limites exatos, normalização com os vetores compartilhados, sem origem, a retenção (a tarefa apaga o que passou de 72 h), permissões;
  - corridas: dois pedidos simultâneos no limite, só um passa; a repetição da mesma compra no limite devolve o pedido;
  - compatibilidade pela API: a migration aplicada com o app atual chamando sem o cabeçalho (ele continua vendendo, com o limite por telefone);
  - navegador: as mensagens ao cliente;
  - recuperação de backup: a tarefa agendada é restaurada.
- **Prévia na Vercel:** conferir que um `x-forwarded-for` enviado pelo cliente **não** é aceito. Só leitura: uma ação de diagnóstico temporária, que devolve de qual cabeçalho veio a origem, sem gravar e sem expor o IP.
- **Implantação:**
  - mesmo roteiro do item 38: leitura, backup, migration com trava, conferência;
  - o app da 39a funciona com a migration, porque, sem origem, só vale o limite por telefone;
  - em seguida, o deploy do app novo;
  - um pedido de teste controlado só se houver justificativa, apresentada antes.

---

## 9. Riscos residuais

- **A3 (ataque distribuído) não é impedido**, só encarecido e visível; a revisão manual da 39a segue como defesa final.
- **Um limite mal calibrado barra cliente legítimo.** Mitigado pela mensagem com o WhatsApp, pela contagem de não pagos (e não de pedidos criados) e pelos números ajustáveis numa migration pequena.
- **A conferência do cabeçalho de origem da Vercel na prática** fica para a prévia. Fora da Vercel, a configuração da nova hospedagem precisa definir o cabeçalho, senão a proteção por origem fica inativa, com aviso.
