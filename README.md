# Essência & Arte

Loja online de produtos artesanais personalizados, com painel administrativo.

O cliente monta o pedido em um wizard de 5 passos (Produto → Modelo → Personalização → Entrega → Resumo), adiciona à sacola e paga o **sinal via PIX estático** (QR Code + copia-e-cola). A confirmação do pagamento é **manual no admin**.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript. Atenção: esta versão tem mudanças incompatíveis com versões anteriores; leia [AGENTS.md](AGENTS.md).
- **Supabase**: Postgres, Auth e Storage. Migrations em [`supabase/migrations/`](supabase/migrations/).
- Tailwind CSS 4, componentes base em [`src/components/ui/`](src/components/ui/), Zustand (sacola/wizard), react-hook-form + zod.
- Deploy na **Vercel**: cada push na `main` publica em produção, e cada PR gera uma prévia.

## Rodando localmente

```bash
pnpm install
cp .env.example .env.local   # preencha os valores
pnpm dev                     # http://localhost:3000
```

Outros comandos: `pnpm build` (build de produção) e `pnpm lint`.

As variáveis de ambiente estão documentadas em [`.env.example`](.env.example). Sem `PIX_KEY`, o checkout não gera QR e orienta o cliente a combinar o pagamento pelo WhatsApp.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `src/app/(public)/` | Loja: home, produto, wizard (`/pedido/novo`), busca, acompanhar pedido, minha conta, favoritos |
| `src/app/(admin)/admin/` | Painel: pedidos, produtos, categorias, opções, estoque, clientes (+ telas ainda não funcionais: relatórios, financeiro, configurações, integrações) |
| `src/app/(auth)/login/` | Login |
| `src/proxy.ts` | Proteção das rotas `/admin` (equivalente ao antigo `middleware.ts` no Next 16) |
| `src/lib/pricing/` | Cálculo de preço (`calculatePrice`), fonte única de verdade |
| `src/lib/pix.ts` | Gerador do payload PIX (padrão EMV-BR do BACEN) |
| `src/server/queries/` | Consultas ao banco usadas pelas páginas |
| `src/stores/` | Estado do cliente (sacola, wizard) |
| `src/types/database.ts` | Tipos gerados do schema do Supabase |

## Planejamento

O diagnóstico do sistema, as decisões tomadas e o plano por fases (com o status de cada item) ficam em [DIAGNOSTICO-E-PLANO.md](DIAGNOSTICO-E-PLANO.md). Consulte-o antes de começar uma nova frente.
