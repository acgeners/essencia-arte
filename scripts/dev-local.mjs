#!/usr/bin/env node
// Roda o app (next dev, porta 3200) contra o Supabase LOCAL, nunca contra a
// produção. O endereço e as chaves vêm de `supabase status` (o banco do
// `pnpm db:local`) e têm precedência sobre o .env.local: o Next não sobrescreve
// variáveis que já estão no ambiente.
//
// Uso: pnpm db:local, depois pnpm dev:local. Para entrar no painel, crie um
// admin fictício no banco local (ver tests/e2e/painel-status.mjs).

import { execFileSync, spawn } from "node:child_process"
import { confereBancoLocal } from "./banco-local.mjs"

confereBancoLocal()

const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))
const host = new URL(status.API_URL).hostname
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error(`Recusado: ${host} não é o Supabase local.`)
  process.exit(2)
}

const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3200",
  // PIX fictício: o .env.local tem o de produção, que o app local não deve usar.
  // Para testar outra configuração: PIX_KEY=... pnpm dev:local
  PIX_KEY: process.env.PIX_KEY ?? "+5519900000000",
  PIX_KEY_TYPE: process.env.PIX_KEY_TYPE ?? "",
  PIX_MERCHANT_NAME: process.env.PIX_MERCHANT_NAME ?? "Essencia e Arte",
  PIX_MERCHANT_CITY: process.env.PIX_MERCHANT_CITY ?? "PAULINIA",
  // Origem da compra (item 39b): segredo fictício e um cabeçalho de teste, que os
  // testes no navegador definem para simular conexões diferentes. Para testar sem
  // configuração: ORIGEM_HMAC_SEGREDO= pnpm dev:local
  ORIGEM_HMAC_SEGREDO: process.env.ORIGEM_HMAC_SEGREDO ?? "segredo-de-teste-local-com-mais-de-32-caracteres",
  ORIGEM_CABECALHO: process.env.ORIGEM_CABECALHO ?? "x-origem-teste",
  // Edição de fotografias com IA: sempre o provedor simulado, sem rede, e a chave
  // vazia (o .env.local pode ter a chave da prova de conceito; uma variável vazia aqui
  // impede o Next de lê-la de lá). Para desligar a ferramenta: IA_FOTOS=0 pnpm dev:local.
  // Resultados já existentes para a avaliação visual: IA_FOTOS_EXEMPLOS=<pasta>.
  IA_FOTOS: process.env.IA_FOTOS === "0" ? "" : "simulado",
  OPENAI_API_KEY: "",
  // Sugestão de descrição por IA: também só o simulado, e a chave de texto vazia.
  // Para desligar: IA_DESCRICOES=0 pnpm dev:local.
  IA_DESCRICOES: process.env.IA_DESCRICOES === "0" ? "" : "simulado",
  OPENAI_API_KEY_TEXTO: "",
}
console.log(`App em http://localhost:3200, com o banco local (${status.API_URL}).`)
const next = spawn("npx", ["next", "dev", "-p", "3200"], { env, stdio: "inherit" })
next.on("exit", (code) => process.exit(code ?? 0))
