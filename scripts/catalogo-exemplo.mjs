#!/usr/bin/env node
// Catálogo de exemplo no Supabase LOCAL (decisão de 2026-12-22: reprodução do
// catálogo local por script versionado, sem dados pessoais nem fotografias reais).
//
// Troca o catálogo fictício das migrations pela estrutura do catálogo de
// demonstração da produção depois da etapa 3a: categorias, opções e estoque,
// os seis produtos com a personalização, os vínculos, o padrão da categoria
// Canetas e os produtos que o seguem (scripts/dados/catalogo-exemplo.json).
// As fotos dos produtos ficam de fora: cada produto recebe imagens substitutas
// geradas aqui (SVG embutido no endereço, data:, como a IMAGEM_DE_EXEMPLO), sem
// arquivo no Storage e sem nada na pasta public/.
//
// Travas:
//   - só no banco local de testes (confereBancoLocal: marcador e migrations);
//   - recusa se houver pedidos no banco local (eles apontam para as opções);
//   - tudo numa transação: uma recusa do banco (gatilhos e restrições valem
//     como numa gravação comum) desfaz tudo;
//   - catálogo novo: as configurações entram na versão 1 (as versões da
//     produção não importam aqui), e o histórico começa nelas;
//   - no fim, confere as contagens e a personalização de cada produto e do
//     padrão (md5 sem a versão).
//
// Uso:
//   pnpm db:reset && pnpm catalogo:exemplo
//   pnpm catalogo:exemplo --ensaio      importa e confere, e desfaz no fim
//
// Os testes automáticos usam o catálogo fictício das migrations; o pnpm db:reset
// o restaura.

import { readFileSync } from "node:fs"
import { confereBancoLocal, sql } from "./banco-local.mjs"

confereBancoLocal()
const ENSAIO = process.argv.includes("--ensaio")
const E = JSON.parse(readFileSync(new URL("./dados/catalogo-exemplo.json", import.meta.url), "utf8"))

const pedidos = Number(sql("SELECT count(*) FROM public.orders"))
if (pedidos > 0) {
  console.error(`Recusado: o banco local tem ${pedidos} pedido(s), que apontam para o catálogo atual. Rode \`pnpm db:reset\` antes.`)
  process.exit(2)
}

const q = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`)
const json = (v) => `${q(JSON.stringify(v))}::jsonb`
/** Catálogo novo: toda configuração começa na versão 1 (os gatilhos exigem). */
const versao1 = (p) => ({ ...p, versao: 1 })
const linhas = (arr, f) => arr.map(f).join(",\n")

/** Imagem substituta: o nome do produto e o número da imagem, sobre um fundo claro. */
const FUNDOS = ["#f3e8e2", "#e8eef3", "#eef3e8", "#f3eee8"]
const escapar = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
function imagemSubstituta(nome, i, total) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="${FUNDOS[i % FUNDOS.length]}"/>` +
    `<text x="300" y="290" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#8a6a5e">${escapar(nome)}</text>` +
    `<text x="300" y="336" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#8a6a5e">Imagem de exemplo ${i + 1} de ${total}</text></svg>`
  return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64")
}
const imagens = (p) => `ARRAY[${Array.from({ length: p.imagens }, (_, i) => q(imagemSubstituta(p.name, i, p.imagens))).join(", ")}]::text[]`

const conferencia = `SELECT json_build_object(
  'contagens', (SELECT count(*) FROM public.categories) || ' ' || (SELECT count(*) FROM public.options) || ' ' ||
               (SELECT count(*) FROM public.inventory) || ' ' || (SELECT count(*) FROM public.products) || ' ' ||
               (SELECT count(*) FROM public.product_options) || ' ' || (SELECT count(*) FROM public.padroes_personalizacao) || ' ' ||
               (SELECT count(*) FROM public.padrao_opcoes) || ' ' || (SELECT count(*) FROM public.padrao_seguidores),
  'produtos', (SELECT json_object_agg(name, md5((personalizacao - 'versao')::text)) FROM public.products),
  'padroes', (SELECT json_object_agg(categoria, md5((personalizacao - 'versao')::text)) FROM public.padroes_personalizacao))`

const comandos = `
BEGIN;
DELETE FROM public.padrao_referencias;
DELETE FROM public.products;
DELETE FROM public.padroes_personalizacao;
DELETE FROM public.inventory;
DELETE FROM public.options;
DELETE FROM public.categories;
INSERT INTO public.categories (id, slug, name) VALUES
${linhas(E.categorias, (c) => `(${q(c.id)}, ${q(c.slug)}, ${q(c.name)})`)};
INSERT INTO public.options (id, type, name, price, is_tangible, is_active, cor_hex) VALUES
${linhas(E.opcoes, (o) => `(${q(o.id)}, ${q(o.type)}, ${q(o.name)}, ${o.price}, ${o.is_tangible}, ${o.is_active}, ${q(o.cor_hex)})`)};
INSERT INTO public.inventory (option_id, quantity) VALUES
${linhas(E.estoque, (i) => `(${q(i.option_id)}, ${i.quantity})`)};
INSERT INTO public.products (id, category_id, name, base_price, production_days_min, production_days_max, personalizacao, situacao, images) VALUES
${linhas(E.produtos, (p) => `(${q(p.id)}, ${q(p.category_id)}, ${q(p.name)}, ${p.base_price}, ${p.production_days_min}, ${p.production_days_max}, ${json(versao1(p.personalizacao))}, ${q(p.situacao)}, ${imagens(p)})`)};
INSERT INTO public.product_options (product_id, option_id) VALUES
${linhas(E.vinculos, (v) => `(${q(v.product_id)}, ${q(v.option_id)})`)};
INSERT INTO public.padroes_personalizacao (categoria, personalizacao) VALUES
${linhas(E.padroes, (p) => `(${q(p.categoria)}, ${json(versao1(p.personalizacao))})`)};
INSERT INTO public.padrao_opcoes (categoria, opcao) VALUES
${linhas(E.padrao_opcoes, (p) => `(${q(p.categoria)}, ${q(p.opcao)})`)};
INSERT INTO public.padrao_seguidores (produto, categoria, mapa) VALUES
${linhas(E.padrao_seguidores, (s) => `(${q(s.produto)}, ${q(s.categoria)}, ${json(s.mapa)})`)};
SELECT '@@conferencia@@' || (${conferencia})::text;
${ENSAIO ? "ROLLBACK" : "COMMIT"};`

let saida
try {
  saida = sql("", { entrada: comandos })
} catch (err) {
  console.error("O banco recusou a importação; nada foi alterado.\n" + String(err.stderr || err.message).slice(0, 2000))
  process.exit(1)
}
const linha = saida.split("\n").find((l) => l.startsWith("@@conferencia@@"))
const C = JSON.parse(linha.slice("@@conferencia@@".length))
const esperado = [E.categorias, E.opcoes, E.estoque, E.produtos, E.vinculos, E.padroes, E.padrao_opcoes, E.padrao_seguidores]
  .map((x) => x.length).join(" ")
const produtosIguais = E.produtos.every((p) => C.produtos[p.name] === p.md5)
const padroesIguais = E.padroes.every((p) => C.padroes[p.categoria] === p.md5)
const ok = C.contagens === esperado && produtosIguais && padroesIguais
console.log(
  `${ENSAIO ? "Ensaio (desfeito no fim)" : "Catálogo de exemplo importado"}: categorias, opções, estoque, produtos, vínculos, ` +
    `padrões, opções do padrão e seguidores = ${C.contagens} (esperado ${esperado}); ` +
    `personalização igual à do arquivo: produtos ${produtosIguais}, padrões ${padroesIguais}.`
)
if (!ok && !ENSAIO) console.error("A conferência não bateu: confira o arquivo e rode `pnpm db:reset` antes de tentar de novo.")
process.exit(ok ? 0 : 1)
