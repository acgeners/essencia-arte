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

Outros comandos: `pnpm build` (build de produção), `pnpm lint` e `pnpm test:rls` (ver abaixo).

As variáveis de ambiente estão documentadas em [`.env.example`](.env.example). Sem `PIX_KEY`, o checkout não gera QR e orienta o cliente a combinar o pagamento pelo WhatsApp.

## Administradores

Admin é quem tem `app_metadata.role = "admin"` no Supabase Auth. A mesma regra vale no app ([`src/lib/auth/admin.ts`](src/lib/auth/admin.ts)) e no banco (função `public.is_admin()`, usada pelas policies de RLS). Só a service role grava `app_metadata`, então ninguém se promove sozinho.

Para tornar alguém admin, a pessoa precisa ter conta (cadastro no site). Depois, no SQL Editor do Supabase:

```sql
UPDATE auth.users
SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'
WHERE email = 'pessoa@exemplo.com';
```

Para remover, use `raw_app_meta_data - 'role'`. Vale na hora para o banco; o painel pode pedir novo login.

## Testes

Nenhum teste grava em produção. O desenvolvimento local, as prévias e a produção usam hoje o **mesmo banco**, por isso os testes de banco rodam num Supabase local (Docker), montado só com as migrations do repositório.

| Comando | O que testa | Onde |
|---|---|---|
| `pnpm test` | Preço, entrada, frete, endereço, PIX e as validações do checkout no servidor (banco simulado) | Sem banco ([`tests/unit`](tests/unit)) |
| `pnpm db:local` | Sobe o Supabase local (Docker Desktop aberto) | Local |
| `pnpm test:rls` | O que visitante, cliente e admin podem ler e alterar; criação de pedido e estoque ([`supabase/tests/rls.sql`](supabase/tests/rls.sql)), numa transação desfeita | Banco local |
| `pnpm test:concorrencia` | Corridas entre duas sessões (ex.: dois cancelamentos ao mesmo tempo) | Banco local |

Os testes marcados `it.fails` ("BUG conhecido"/"LACUNA conhecida") documentam problemas ainda não corrigidos: passam enquanto o problema existir e avisam quando ele for resolvido. O teste de concorrência falha hoje de propósito (ver `DIAGNOSTICO-E-PLANO.md`).

`pnpm test:rls` e `pnpm test:concorrencia` recusam qualquer banco que não seja o local. Para testar uma migration contra **produção** antes de aplicá-la (com rollback, só com autorização): `pnpm test:rls --remote supabase/migrations/<arquivo>.sql`, com `SUPABASE_ACCESS_TOKEN` no `.env.local`. Para testar uma migration nova no banco local: `pnpm test:rls supabase/migrations/<arquivo>.sql`, ou `supabase db reset` (refaz o banco **local** com todas as migrations; nunca use `--linked`).

## Plano gratuito da Supabase: ping e cópias

No plano gratuito, a Supabase pausa o projeto depois de 7 dias com pouca atividade no banco (a loja sai do ar até reativar em *Restore*, no painel da Supabase) e não garante restauração de backup pelo painel. Enquanto a loja estiver nesse plano:

- **Ping diário:** a Vercel chama [`/api/keep-alive`](src/app/api/keep-alive/route.ts) uma vez por dia (agendado em [`vercel.json`](vercel.json)), que faz uma consulta mínima ao banco. Os disparos aparecem na Vercel, em *Settings → Cron Jobs*. Opcional: definir `CRON_SECRET` na Vercel para que só a chamada agendada seja aceita.
- **Cópia dos dados:** `pnpm backup:dados` exporta todas as tabelas do schema `public` para um JSON em `../backups` (fora do repositório; o script se recusa a salvar dentro dele). Só leitura; precisa de `SUPABASE_ACCESS_TOKEN` no `.env.local`. O arquivo tem dados pessoais de clientes: não compartilhar nem versionar. Rodar antes de mudanças grandes e periodicamente.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `src/app/(public)/` | Loja: home, produto, wizard (`/pedido/novo`), busca, acompanhar pedido, minha conta, favoritos |
| `src/app/(admin)/admin/` | Painel: pedidos, produtos, categorias, opções, estoque, clientes (+ telas ainda não funcionais: relatórios, financeiro, configurações, integrações) |
| `src/app/(auth)/login/` | Login |
| `src/proxy.ts` | Proteção das rotas `/admin` (equivalente ao antigo `middleware.ts` no Next 16) |
| `src/lib/auth/`, `src/server/auth.ts` | Quem é admin e a checagem `requireAdmin()` usada pelas server actions do painel |
| `src/lib/pricing/` | Cálculo de preço (`calculatePrice`), fonte única de verdade |
| `src/lib/pix.ts` | Gerador do payload PIX (padrão EMV-BR do BACEN) |
| `src/server/queries/` | Consultas ao banco usadas pelas páginas |
| `src/stores/` | Estado do cliente (sacola, wizard) |
| `src/types/database.ts` | Tipos gerados do schema do Supabase |

## Planejamento

O diagnóstico do sistema, as decisões tomadas e o plano por fases (com o status de cada item) ficam em [DIAGNOSTICO-E-PLANO.md](DIAGNOSTICO-E-PLANO.md). Consulte-o antes de começar uma nova frente.
