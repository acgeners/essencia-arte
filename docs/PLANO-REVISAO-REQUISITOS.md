# Revisão sistemática dos requisitos (preparação)

> **Situação:** **executada em 2026-12-15**; o resultado está em [`REVISAO-REQUISITOS.md`](REVISAO-REQUISITOS.md), com um ajuste do método (dois eixos, §1 de lá). Texto original da preparação abaixo.
>
> Preparação: proposta (2026-12-15). Este documento prepara a etapa seguinte às correções pós-validação. Ele define as fontes, o método, o formato da matriz de rastreabilidade e o inventário inicial dos requisitos originais. A classificação de cada requisito é o trabalho da própria revisão.
>
> Marcação: **[F]** fato verificado · **[I]** inferência · **[R]** recomendação.

## 1. Objetivo

Confrontar os requisitos **originais** (abril de 2026) e os **vigentes** (decisões registradas até hoje) com o que está **implementado**, para:

1. saber, com evidência, o que o sistema faz de fato;
2. apontar lacunas (requisito sem implementação) e divergências (implementação diferente do requisito, com ou sem decisão registrada);
3. dar base verificada ao README de portfólio (`PLANO-PORTFOLIO.md` §8): nenhuma funcionalidade anunciada sem evidência.

## 2. Fontes

| Tipo | Fonte | Observação |
|---|---|---|
| **Originais** | `Essencia_Arte_Especificacao.txt`, `Essencia_Arte_Checklist.txt` e `Essencia_Arte_BancoDados.txt`, na pasta acima do repositório (`../`) | Três textos curtos: a especificação (10 grupos), o checklist (9 fases, 20 itens) e um modelo de banco (5 tabelas, 3 regras). Sem dados pessoais [F]. Ficam fora do repositório; o inventário da §4 os reproduz por extenso, como requisitos de produto |
| **Vigentes** | `DIAGNOSTICO-E-PLANO.md` (§0, achados das §3 a §10, plano por fases e itens da §11, log da §12) | A fonte principal das decisões e do estado |
| | `docs/PROPOSTA-ITEM-38.md`, `-39.md`, `-39B.md`, `-39C.md` e `-39C2.md` | Regras de pedido, vencimento, limites contra abuso, cancelamento, devolução de materiais e livro financeiro |
| | `docs/PLANO-PORTFOLIO.md` (§1, §3, §10 e §12) e `docs/PROCEDIMENTO-MODO-DEMONSTRACAO.md` | Objetivo de portfólio, modo demonstração e decisões da Ana |
| | `docs/PLANO-VALIDACAO-FUNCIONAL.md` (§4 e §11) | Critérios de aceite dos cenários VF e resultados |
| | `README.md` | O que hoje se afirma publicamente sobre o sistema |
| **Implementado** | `src/`, `supabase/migrations/`, `supabase/tests/`, `tests/` (unidade, concorrência, compatibilidade, navegador) | Evidência preferida: um teste que já cobre o comportamento |
| | Produção, **só leitura** | Só quando o requisito depender da configuração (ex.: trava do modo demonstração) |

## 3. Método

1. **Extrair** requisitos atômicos: um comportamento verificável por linha, com identificador. **RO-nn** para os originais (§4) e **RV-nn** para os vigentes (§5).
2. **Reconciliar:** para cada RO, apontar o RV que o mantém, o refina ou o substitui, com a decisão que justifica. Exemplo [I]: "Pix / Transferência" (RO-22) foi refinado em "PIX estático com confirmação manual; transferência só como meio de recebimento registrado".
3. **Classificar** cada requisito vigente numa das situações abaixo. Os originais herdam a situação do RV correspondente ou ficam "obsoleto" ou "suspenso", com a decisão citada.

   | Situação | Quando usar |
   |---|---|
   | Implementado e verificado | Há código **e** um teste ou cenário VF que o confere |
   | Implementado sem verificação | Há código, mas nenhum teste o confere (vira achado de teste) |
   | Parcial | Parte do comportamento falta |
   | Divergente, com decisão | Implementado de outro jeito, com a decisão registrada |
   | Divergente, sem decisão | Implementado de outro jeito, sem registro (vira achado) |
   | Não implementado | Nenhum código (vira achado, com prioridade) |
   | Suspenso | Fora do objetivo de portfólio, por decisão (ex.: VF-04) |
   | Obsoleto | Substituído por outro requisito |

4. **Evidência por linha:** arquivo e função, migration, teste que cobre, cenário VF. Afirmação sem teste fica marcada **[I]**.
5. **Achados:** lacuna ou divergência sem decisão vira linha nova no `DIAGNOSTICO-E-PLANO.md`, com ID e prioridade. **Nada é corrigido nesta etapa.**
6. **Critério de conclusão:** todo RO e todo RV classificados, cada um com evidência ou com o motivo de não haver; achados registrados; lista do que depende da Ana.

## 4. Inventário inicial dos requisitos originais

Extraído por extenso dos três textos [F]. A coluna "onde procurar" é só ponto de partida [I]: a revisão confirma ou corrige.

| ID | Origem | Requisito | Onde procurar |
|---|---|---|---|
| RO-01 | Esp. visão | Montagem passo a passo | `components/public/wizard/`, `stores/wizard-store.ts` |
| RO-02 | Esp. visão | Preço em tempo real durante a montagem | `lib/pricing/calculate.ts`, `order-summary-panel.tsx` |
| RO-03 | Esp. diferencial | Experiência guiada; automação de pedidos; redução de erros | Objetivos, não requisitos testáveis: avaliar pelos RV que os realizam |
| RO-04 | Esp. 1 | Fluxo: escolha de produto | `step-product.tsx` |
| RO-05 | Esp. 1 | Fluxo: escolha de modelo | `step-model.tsx` |
| RO-06 | Esp. 1 | Fluxo: personalização | `step-customization.tsx` |
| RO-07 | Esp. 1 | Fluxo: adicionais | `step-customization.tsx` [I] |
| RO-08 | Esp. 1 e 6 | Embalagem: "para mim" ou "presente", com opção de embalagem especial | Opções de embalagem em `opcoes/`, `wizard-store.ts` |
| RO-09 | Esp. 1 e 7 | Entrega: retirada ou envio com frete e prazo | `checkout/delivery-form.tsx`, `lib/pricing/freight.ts`, `lib/pricing/deadlines.ts` |
| RO-10 | Esp. 1 | Resumo antes de pagar | `step-review.tsx`, sacola |
| RO-11 | Esp. 1 | Pagamento | Checkout, PIX (`lib/pix.ts`) |
| RO-12 | Esp. 1 | Acompanhamento do pedido pelo cliente | `pedido/acompanhar`, `order-tracking.tsx` |
| RO-13 | Esp. 2 | Nome personalizado, com limite de caracteres | Personalização, validação no servidor |
| RO-14 | Esp. 2 | Escolha de cores | Opções do tipo cor |
| RO-15 | Esp. 2 e 4 | Glitter e efeitos: itens intangíveis, ativados à mão no painel | Opções sem estoque (`is_tangible = false`) |
| RO-16 | Esp. 2 | Adicionais condicionais | Regras de exibição por produto [I] |
| RO-17 | Esp. 3 | Itens tangíveis com estoque (tassel, pompom, metal, pingente) | `inventory`, `is_tangible` |
| RO-18 | Esp. 3; Checklist F4 | Estoque zerado desativa o item automaticamente (bloqueio automático) | Funções de estoque no banco, catálogo público |
| RO-19 | Esp. 5 | Cada produto define quais opções aparecem e quais adicionais são permitidos | `product_options`, `produtos/product-form.tsx` |
| RO-20 | Esp. 8; Checklist F5 | Preço = base + adicionais + embalagem + frete, recalculado em tempo real | `lib/pricing/calculate.ts`, preço do servidor no checkout |
| RO-21 | Esp. 9; Checklist F7 | Entrada parcial | `lib/checkout/valores.ts`, livro financeiro |
| RO-22 | Esp. 9 | Pagamento por PIX ou transferência | PIX estático (`DIAGNOSTICO` §2) |
| RO-23 | Checklist F7 | Confirmação do pagamento | `confirmar_pagamento`, painel do pedido |
| RO-24 | Esp. 10; Checklist F8 | Painel: gerenciar e listar pedidos, alterar status | `admin/pedidos/`, matriz de status |
| RO-25 | Esp. 10; Checklist F2 | Painel: cadastrar produtos com preço base | `admin/produtos/` |
| RO-26 | Esp. 10 | Painel: ativar e desativar opções | `admin/opcoes/` |
| RO-27 | Esp. 10; Checklist F4 e F8 | Painel: controlar o estoque | `admin/estoque/` |
| RO-28 | Checklist F3 | Campos dinâmicos de personalização | Montagem por produto [I] |
| RO-29 | Checklist F6 | Prazo de entrega | `lib/pricing/deadlines.ts`, `lib/pedidos/prazo.ts` |
| RO-30 | Checklist F9 | Integração com o WhatsApp | `lib/whatsapp.ts` (mensagens prontas, sem envio automático) |
| RO-31 | Checklist F9 | Testes gerais | `tests/`, `supabase/tests/` |
| RO-32 | Banco | Modelo: produtos, opções (tangível ou intangível, ativo), estoque, pedidos, itens do pedido | Esquema atual (`supabase/migrations/`). Comparar como **decisão de modelagem**, não como requisito de comportamento |
| RO-33 | Banco, regras | Tangíveis usam estoque; intangíveis, ativação manual; opções variam por produto | Coincide com RO-15, RO-17 e RO-19 |

## 5. Requisitos vigentes: como extrair

Os vigentes são mais numerosos e estão espalhados em decisões. A extração segue estas áreas, cada uma com a fonte principal:

| Área | Fonte principal |
|---|---|
| Pedido, checkout idempotente e preço do servidor | `DIAGNOSTICO` §3 e Fase 5 da §11; `PROPOSTA-ITEM-38.md` |
| PIX estático e confirmação manual (sem gateway) | `DIAGNOSTICO` §2 |
| Pedido vencido, revisão e cancelamento | `PROPOSTA-ITEM-39.md` |
| Limites contra abuso e origem | `PROPOSTA-ITEM-39B.md` |
| Cancelamento, devolução de materiais e reembolso | `PROPOSTA-ITEM-39C.md` |
| Livro financeiro, confirmações, aplicação de valor, entrega com saldo | `PROPOSTA-ITEM-39C2.md` |
| Segurança (RLS, administradores, segredos) | `DIAGNOSTICO` §9; README, "Varredura de segredos" |
| Operação (backup, restauração, plano gratuito, ping) | README; `DIAGNOSTICO` §10 |
| Portfólio e modo demonstração | `PLANO-PORTFOLIO.md`; `PROCEDIMENTO-MODO-DEMONSTRACAO.md` |
| Interface e acessibilidade | `DIAGNOSTICO` §5 a §7 |

[R] Começar pelos RO (inventário pronto), porque eles mostram de imediato o que foi refinado ou abandonado. Depois extrair os RV por área, aproveitando os critérios de aceite dos VF, que já são verificáveis.

## 6. Matriz de rastreabilidade (formato)

Entregável: `docs/REVISAO-REQUISITOS.md`, com uma tabela única:

| ID | Requisito | Origem | Situação | Código | Teste | VF | Decisão ou divergência | Ação proposta |
|---|---|---|---|---|---|---|---|---|

- **Origem:** RO ou documento e seção do RV.
- **Teste:** nome da suíte e da verificação (ex.: `test:fluxos`, "aba desatualizada").
- **Ação proposta:** nenhuma, achado novo (com ID) ou decisão da Ana.

Um resumo no topo: quantos requisitos em cada situação, as lacunas por prioridade e o que pode ir para o README de portfólio.

## 7. Escopo

- **Dentro:** extrair, reconciliar, classificar, registrar achados; ler a produção só por leitura, se preciso.
- **Fora:** corrigir qualquer coisa, escrever em produção, mudar requisitos (isso é decisão da Ana), reescrever o README (vem depois, com a matriz pronta).

## 8. O que depende da Ana

1. **Confirmar as fontes originais.** Os três textos são as únicas especificações escritas? Na mesma pasta há uma imagem recebida pelo WhatsApp em abril de 2026, que **não foi aberta**, porque pode ter dados pessoais. Se ela trouxer requisitos, a Ana pode resumi-los.
2. **Decidir o destino dos originais não implementados** que a revisão encontrar: continuam vigentes no portfólio, ficam suspensos ou ficam obsoletos.
3. **Priorizar os achados** depois da revisão.

## 9. Sequência e esforço

| Bloco | Conteúdo | Esforço [I] |
|---|---|---|
| A | Classificar os 33 RO com evidência | Uma sessão |
| B | Extrair e classificar os RV por área (§5) | Uma a duas sessões |
| C | Consolidar a matriz, os achados e o resumo; PR só de documentação | Junto com o B |

**Riscos:**
- Atestar só pela leitura do código. Mitigação: preferir um teste existente e marcar [I] quando não houver.
- Requisitos originais vagos ("redução de erros"). Mitigação: tratá-los como objetivos e avaliá-los pelos RV que os realizam.
