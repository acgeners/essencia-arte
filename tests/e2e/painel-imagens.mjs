#!/usr/bin/env node
// Envio confiável das imagens e descrição do produto (2026-12-22), no ambiente
// LOCAL (pnpm dev:local e o Supabase local), só com imagens fictícias geradas no
// navegador (nenhuma foto real):
//   1. três "fotos de câmera" de 4000×1848 (o tamanho das fotos atuais do
//      catálogo), com metadados de câmera fictícios: juntas passam de 4,5 MB
//      (a Vercel recusaria o envio antigo); cada uma é reduzida a 2.000 px no
//      lado maior, gravada sem os metadados, e o produto é salvo com as três;
//   2. arquivo que não é imagem: recusado na tela, com a mensagem, sem enviar nada;
//   3. imagens novas acima do limite por gravação: recusadas na tela, nada enviado;
//   4. recusa do Storage (bucket local restrito durante o teste): a mensagem
//      aparece e o produto NÃO é gravado (antes, a imagem sumia sem aviso); com
//      a primeira imagem aceita e a segunda recusada (envio parcial), as duas
//      viram órfãs certas e a limpeza da onda 3 não deixa arquivo no Storage;
//   5. descrição: normalizada, gravada, mostrada na loja e na meta descrição;
//      acima de 1.000 caracteres, a mensagem no campo e nada gravado;
//   6. bucket: tipo fora de JPEG/PNG/WebP e arquivo acima de 5 MiB recusados
//      pelo Storage, também com a service role.
// Uso: pnpm db:local; pnpm dev:local; pnpm test:imagens
import { APP, admin, confere, resumo, sql, status, um, browser } from "../helpers/painel-local.mjs"
import { IMAGEM_DE_EXEMPLO } from "../../scripts/banco-local.mjs"

// Um produto só do teste (publicado, com a imagem de exemplo), excluído no fim: as
// gravações sobem a versão da configuração, e o catálogo fictício fica como estava.
const NOME = "TESTE IMAGENS"
if (um(`SELECT count(*) FROM products WHERE name = '${NOME}'`) !== "0") { console.error(`Sobrou o produto ${NOME} de uma rodada anterior.`); process.exit(2) }
const P = um(`INSERT INTO products (category_id, name, base_price, personalizacao, situacao, images)
  SELECT id, '${NOME}', 20, public.personalizacao_padrao(), 'publicado', ARRAY['${IMAGEM_DE_EXEMPLO}'] FROM categories WHERE slug = 'canetas' RETURNING id`)
const antes = JSON.parse(um(`SELECT json_build_object('images', images, 'descricao', descricao) FROM products WHERE id = '${P}'`))
const estado = () => JSON.parse(um(`SELECT json_build_object('images', images, 'descricao', descricao) FROM products WHERE id = '${P}'`))
const servico = { apikey: status.SERVICE_ROLE_KEY, Authorization: `Bearer ${status.SERVICE_ROLE_KEY}` }
const caminhoDe = (url) => url.match(/\/storage\/v1\/object\/public\/essencia_arte\/(products\/[^?#]+)$/)?.[1] ?? null
const enviadosNoTeste = new Set()

/** Metadados de câmera fictícios (APP1/Exif com o fabricante "TesteCam"), logo depois do início do JPEG. */
function comExif(jpeg) {
  const fabricante = Buffer.from("TesteCam\0", "latin1")
  const tiff = Buffer.concat([
    Buffer.from("MM\0*", "latin1"), Buffer.from([0, 0, 0, 8]), // cabeçalho, IFD0 no byte 8
    Buffer.from([0, 1]), // 1 entrada
    Buffer.from([0x01, 0x0f, 0, 2, 0, 0, 0, fabricante.length, 0, 0, 0, 26]), // Make, ASCII, no byte 26
    Buffer.from([0, 0, 0, 0]), // sem próxima IFD
    fabricante,
  ])
  const corpo = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff])
  const tamanho = Buffer.alloc(2)
  tamanho.writeUInt16BE(corpo.length + 2)
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), tamanho, corpo, jpeg.subarray(2)])
}

/** Uma "foto" gerada no navegador (degradê, formas e um pouco de ruído), em JPEG. */
async function foto(pa, largura, altura, { ruido = 10, qualidade = 0.95 } = {}) {
  const b64 = await pa.evaluate(async ({ largura, altura, ruido, qualidade }) => {
    const c = document.createElement("canvas")
    c.width = largura
    c.height = altura
    const ctx = c.getContext("2d")
    const g = ctx.createLinearGradient(0, 0, largura, altura)
    g.addColorStop(0, "#f4d9cf")
    g.addColorStop(1, "#7a5a8c")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, largura, altura)
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `hsl(${(i * 37) % 360} 60% 60% / 0.6)`
      ctx.beginPath()
      ctx.arc((i * 997) % largura, (i * 613) % altura, 40 + ((i * 53) % 300), 0, Math.PI * 2)
      ctx.fill()
    }
    const d = ctx.getImageData(0, 0, largura, altura)
    for (let i = 0; i < d.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 2 * ruido
      d.data[i] += n
      d.data[i + 1] += n
      d.data[i + 2] += n
    }
    ctx.putImageData(d, 0, 0)
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", qualidade))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let s = ""
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }, { largura, altura, ruido, qualidade })
  return Buffer.from(b64, "base64")
}

const { pa, sair } = await admin()
pa.on("dialog", (d) => d.accept())
const linha = () => pa.getByTestId("linha-produto").filter({ hasText: NOME }).first()
async function abrirEdicao() {
  await pa.goto(`${APP}/admin/produtos`)
  await linha().getByRole("button", { name: `Editar ${NOME}` }).click()
  await pa.locator("#descricao").waitFor()
}
const salvar = () => pa.getByRole("button", { name: "Salvar", exact: true })
async function esperarPreparo() {
  await pa.waitForFunction(() => {
    const b = [...document.querySelectorAll("button[type=submit]")].find((x) => /Salvar|Preparando/.test(x.textContent ?? ""))
    return b && !b.disabled && /Salvar/.test(b.textContent ?? "")
  }, null, { timeout: 120000 })
}
const avisos = async () => (await pa.locator("[data-sonner-toast]").allInnerTexts()).join(" | ")
async function esperarAviso(re, timeout = 30000) {
  await pa.waitForFunction((fonte) => [...document.querySelectorAll("[data-sonner-toast]")].some((t) => new RegExp(fonte).test(t.textContent ?? "")), re.source, { timeout })
}
const miniaturas = () => pa.locator('img[alt^="Imagem "]').count()

let saida = 1
try {
  // 1. Três fotos de câmera numa gravação ---------------------------------------------------
  const fotos = [await foto(pa, 4000, 1848), await foto(pa, 4000, 1848, { ruido: 12 }), await foto(pa, 1848, 4000, { ruido: 14 })].map(comExif)
  const total = fotos.reduce((a, b) => a + b.length, 0)
  confere("fotos", "as três originais somam mais de 4,5 MB (o envio antigo seria recusado pela Vercel)", total > 4.5e6, `${(total / 1e6).toFixed(1)} MB`)
  confere("fotos", "e têm os metadados de câmera fictícios", fotos.every((f) => f.includes(Buffer.from("TesteCam"))))
  await abrirEdicao()
  const antesNaTela = await miniaturas()
  await pa.setInputFiles("#imageFileInput", fotos.map((buffer, i) => ({ name: `IMG_000${i + 1}.JPG`, mimeType: "image/jpeg", buffer })))
  await esperarPreparo()
  confere("fotos", "as três entram na lista, preparadas", (await miniaturas()) === antesNaTela + 3, `${await miniaturas()} miniaturas`)
  await pa.fill("#descricao", "  Caneta de resina feita à mão.   \n\n\n\n  Você escolhe as cores e o glitter.  ")
  await salvar().click()
  await esperarAviso(/Produto atualizado/)
  const depois = estado()
  const novas = depois.images.slice(antes.images.length)
  novas.forEach((u) => enviadosNoTeste.add(caminhoDe(u)))
  confere("fotos", "salvo com as três imagens novas, no Storage local, em WebP", novas.length === 3 && novas.every((u) => /\/products\/[0-9a-f-]{36}\.webp$/.test(u)), novas.join(" "))
  const medidas = []
  for (const u of novas) {
    const r = await fetch(u)
    const bytes = Buffer.from(await r.arrayBuffer())
    const dim = await pa.evaluate(async (url) => { const b = await createImageBitmap(await (await fetch(url)).blob()); return [b.width, b.height] }, u)
    medidas.push({ tipo: r.headers.get("content-type"), tamanho: bytes.length, dim, exif: bytes.includes(Buffer.from("TesteCam")) || bytes.includes(Buffer.from("Exif")) })
  }
  confere("fotos", "cada uma: lado maior de 2.000 px, proporção mantida", JSON.stringify(medidas.map((m) => m.dim)) === JSON.stringify([[2000, 924], [2000, 924], [924, 2000]]), JSON.stringify(medidas.map((m) => m.dim)))
  confere("fotos", "cada uma: sem os metadados da câmera, image/webp, até 1,5 MB", medidas.every((m) => !m.exif && m.tipo === "image/webp" && m.tamanho <= 1_500_000),
    medidas.map((m) => `${m.tipo} ${(m.tamanho / 1e3).toFixed(0)} kB`).join(", "))

  // 5. Descrição na loja ----------------------------------------------------------------------
  confere("descrição", "gravada normalizada (pontas, espaços e linhas em branco)", depois.descricao === "Caneta de resina feita à mão.\n\nVocê escolhe as cores e o glitter.", JSON.stringify(depois.descricao))
  const loja = await (await browser.newContext()).newPage()
  await loja.goto(`${APP}/produto/${P}`)
  const naLoja = await loja.getByTestId("descricao-do-produto").innerText()
  const meta = await loja.locator('meta[name="description"]').getAttribute("content")
  confere("descrição", "na página do produto, com o parágrafo", naLoja.replace(/\s+/g, " ") === "Caneta de resina feita à mão. Você escolhe as cores e o glitter.", naLoja)
  confere("descrição", "e na meta descrição, numa linha", meta === "Caneta de resina feita à mão. Você escolhe as cores e o glitter.", meta)
  await loja.context().close()

  // 2. Arquivo que não é imagem -------------------------------------------------------------
  await abrirEdicao()
  const n2 = await miniaturas()
  await pa.setInputFiles("#imageFileInput", [{ name: "falsa.jpg", mimeType: "image/jpeg", buffer: Buffer.from("isto não é uma imagem") }])
  await esperarAviso(/Não deu para abrir a imagem "falsa\.jpg"/)
  confere("recusas", "arquivo que não é imagem: fora da lista, com a mensagem", (await miniaturas()) === n2)

  // 3. Limite por gravação -------------------------------------------------------------------
  const pesadas = []
  for (let i = 0; i < 4; i++) pesadas.push(await foto(pa, 2000, 2000, { ruido: 90, qualidade: 0.98 }))
  await pa.setInputFiles("#imageFileInput", pesadas.map((buffer, i) => ({ name: `ruido-${i}.jpg`, mimeType: "image/jpeg", buffer })))
  await esperarPreparo()
  const objetosAntes = um("SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte'")
  await salvar().click()
  await esperarAviso(/o limite é 3,5 MB por gravação/)
  confere("recusas", "imagens novas acima do limite por gravação: recusadas na tela; nada enviado nem gravado",
    um("SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte'") === objetosAntes && JSON.stringify(estado().images) === JSON.stringify(depois.images), await avisos())
  await pa.keyboard.press("Escape")

  // 4. Recusa do Storage --------------------------------------------------------------------------
  sql("UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/png'] WHERE id = 'essencia_arte'")
  try {
    await abrirEdicao()
    await pa.setInputFiles("#imageFileInput", [{ name: "recusada.jpg", mimeType: "image/jpeg", buffer: await foto(pa, 800, 600) }])
    await esperarPreparo()
    await pa.fill("#descricao", "Esta mudança não pode ser gravada sem a imagem.")
    await salvar().click()
    await esperarAviso(/A imagem "recusada\.webp" não foi enviada .* Nada foi gravado/)
    const agora = estado()
    confere("recusas", "Storage recusou: a mensagem aparece e o produto não é gravado (imagens e descrição como antes)",
      JSON.stringify(agora) === JSON.stringify(depois), await avisos())
  } finally {
    sql("UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'] WHERE id = 'essencia_arte'")
  }

  // 4b. Envio parcial: a pequena entra, a grande é recusada pelo tamanho.
  const objetosAntesParcial = um("SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte'")
  const inicioParcial = um("SELECT now()")
  sql("UPDATE storage.buckets SET file_size_limit = 60000 WHERE id = 'essencia_arte'")
  try {
    await abrirEdicao()
    await pa.setInputFiles("#imageFileInput", [
      { name: "pequena.jpg", mimeType: "image/jpeg", buffer: await foto(pa, 320, 240, { ruido: 2 }) },
      { name: "grande.jpg", mimeType: "image/jpeg", buffer: await foto(pa, 1800, 1800, { ruido: 40 }) },
    ])
    await esperarPreparo()
    await salvar().click()
    await esperarAviso(/A imagem "grande\.webp" não foi enviada .* Nada foi gravado/)
  } finally {
    sql("UPDATE storage.buckets SET file_size_limit = 5242880 WHERE id = 'essencia_arte'")
  }
  const registradas = () => JSON.parse(um(`SELECT json_build_object('total', count(*), 'removidas', count(removida_em)) FROM imagens_descartadas
    WHERE motivo = 'envio_sem_gravacao' AND registrada_em >= '${inicioParcial}'`))
  for (let i = 0; i < 40 && registradas().removidas < 2; i++) await pa.waitForTimeout(250)
  const parcial = registradas()
  confere("recusas", "envio parcial: produto não gravado; a enviada e a recusada registradas como órfãs certas; a limpeza não deixa arquivo (lápides)",
    JSON.stringify(estado()) === JSON.stringify(depois) && parcial.total === 2 && parcial.removidas === 2 &&
      um("SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte'") === objetosAntesParcial,
    `${JSON.stringify(parcial)} | objetos ${objetosAntesParcial} → ${um("SELECT count(*) FROM storage.objects WHERE bucket_id = 'essencia_arte'")}`)
  sql(`DELETE FROM imagens_descartadas WHERE motivo = 'envio_sem_gravacao' AND registrada_em >= '${inicioParcial}'`)

  // 5b. Descrição longa ----------------------------------------------------------------------------
  await abrirEdicao()
  await pa.fill("#descricao", "a".repeat(1001))
  confere("descrição", "contador acima do limite", (await pa.getByTestId("tamanho-descricao").innerText()).startsWith("1.001/"))
  await salvar().click()
  const erroCampo = await pa.locator("#erro-descricao").innerText()
  confere("descrição", "acima de 1.000 caracteres: a mensagem no campo e nada gravado",
    /até 1\.000 caracteres \(tem 1\.001\)/.test(erroCampo) && estado().descricao === depois.descricao, erroCampo)
  await pa.keyboard.press("Escape")

  // 6. Bucket ---------------------------------------------------------------------------------------
  const enviar = (nome, tipo, corpo) => fetch(`${status.API_URL}/storage/v1/object/essencia_arte/products/teste-${nome}`, {
    method: "POST", headers: { ...servico, "Content-Type": tipo, "x-upsert": "false" }, body: corpo,
  }).then(async (r) => `${r.status} ${(await r.text()).slice(0, 80)}`)
  const texto = await enviar("texto.txt", "text/plain", "não é imagem")
  const grande = await enviar("grande.png", "image/png", Buffer.alloc(5 * 1024 * 1024 + 1, 1))
  confere("bucket", "tipo fora de JPEG/PNG/WebP recusado pelo Storage, também com a service role", !texto.startsWith("2"), texto)
  confere("bucket", "arquivo acima de 5 MiB recusado pelo Storage", !grande.startsWith("2"), grande)
  saida = resumo()
} catch (e) {
  console.error("FALHOU:", e instanceof Error ? e.message : e)
  saida = 1
} finally {
  // O produto do teste sai; os arquivos enviados no teste saem do Storage local.
  sql(`DELETE FROM products WHERE id = '${P}'`)
  const caminhos = [...enviadosNoTeste].filter(Boolean)
  if (caminhos.length) {
    await fetch(`${status.API_URL}/storage/v1/object/essencia_arte`, { method: "DELETE", headers: { ...servico, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: caminhos }) })
    sql(`DELETE FROM imagens_descartadas WHERE caminho IN (${caminhos.map((c) => `'${c}'`).join(", ")})`)
  }
  await sair()
  await browser.close()
}
process.exit(saida)
