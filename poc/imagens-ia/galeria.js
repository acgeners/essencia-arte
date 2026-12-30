// Galeria da prova de conceito da edição generativa (2026-12-28). Mostra, nesta ordem:
// - como avaliar (três critérios separados: a qualidade visual, a fidelidade e o layout);
// - o mapa das gerações (produto × modo e paleta);
// - por produto, a enviada e uma versão lado a lado, grandes, com zoom sincronizado, ou
//   todas as versões juntas;
// - a vitrine simulada, com duas linhas e o estilo de cada uma escolhido na hora;
// - as chamadas, com os custos, os tempos, os tokens, o tamanho e o manifesto C2PA.
// Uma foto ainda sem chamada aparece para conferência antes do envio. Os dados vêm do
// próprio index.html (montado por scripts/poc-imagens-ia.mjs). Todo texto entra por
// textContent: as mensagens de erro vêm do provedor e nunca viram HTML.
;(function () {
  const dados = JSON.parse(document.getElementById("dados").textContent)
  const el = (tag, cls, texto) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (texto != null) e.textContent = texto
    return e
  }
  const botao = (texto, cls, acao) => {
    const b = el("button", cls, texto)
    b.type = "button"
    b.addEventListener("click", acao)
    return b
  }
  const num = (v, casas) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })
  const usd = (v) => `US$ ${num(v, 4)}`
  const kb = (b) => `${Math.round(b / 1024).toLocaleString("pt-BR")} KB`
  const seg = (ms) => `${num(ms / 1000, 1)} s`
  const MODOS = dados.presets?.modos ?? {}
  const PALETAS = dados.presets?.paletas ?? {}
  const ORDEM = ["aprimorar", "estudio", "decorativo"].flatMap((m) => (MODOS[m]?.paleta ? Object.keys(PALETAS).map((p) => `${m}:${p}`) : [`${m}:`]))
  const chave = (c) => `${c.modo}:${c.paleta ?? ""}`
  const nomeDoEstilo = (c) => `${MODOS[c.modo]?.nome ?? c.modo}${c.paleta ? ` · ${PALETAS[c.paleta]?.nome ?? c.paleta}` : ""}`
  const ESTADOS = {
    concluida: "concluída",
    concluida_sem_uso: "concluída, sem o uso",
    recusada: "recusada pelo provedor",
    incerta: "incerta (sem resposta)",
    reservada: "interrompida",
    sem_cobranca: "credencial recusada",
    nao_enviada: "não enviada",
  }
  const estado = (c) => ESTADOS[c.estado] || c.estado
  const METADADOS = {
    exif: "EXIF (data, aparelho e, às vezes, localização)",
    xmp: "XMP",
    iptc: "IPTC",
    comentario: "comentário",
    texto: "textos do PNG",
    data: "data do PNG",
  }
  const lista = (itens, cls) => {
    const ul = el("ul", cls)
    for (const i of itens) ul.append(el("li", null, i))
    return ul
  }
  const juntar = (itens) => (itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}` : itens[0] || "")
  const produtoDe = (f) => f.rotulo.replace(/,\s*foto\s*\d+$/i, "")
  const bolinha = (paleta) => {
    const b = el("span", "bolinha")
    b.style.background = PALETAS[paleta]?.cor ?? "transparent"
    b.setAttribute("aria-hidden", "true")
    return b
  }
  const aConferir = dados.fotos.filter((f) => f.chamadas.length === 0)
  const comResultado = dados.fotos.filter((f) => f.chamadas.some((c) => c.resultado))
  const todas = dados.fotos.flatMap((f) => f.chamadas.map((c) => ({ f, c })))

  // ---------------------------------------------------------------- topo

  const topo = document.getElementById("topo")
  topo.append(el("h1", null, aConferir.length === dados.fotos.length ? "Edição generativa: conferência das fotos antes do envio" : "Edição generativa: galeria da prova de conceito"))
  const s = dados.situacao
  if (dados.provedor === "simulado") {
    topo.append(el("p", "aviso", "Provedor SIMULADO: nenhuma chamada real. Cada \"resultado\" é a própria foto enviada, só para conferir a galeria."))
  }
  topo.append(el("p", "resumo",
    `${dados.modelo} · ${s.chamadas} de ${dados.limites.chamadas} chamadas · custo real ${usd(s.custoReal)}` +
    `${s.piorCasoPendente > 0 ? ` · pior caso pendente ${usd(s.piorCasoPendente)}` : ""} · teto de US$ ${dados.limites.dolares}`))
  if (dados.encerradas) {
    topo.append(el("p", "encerradas",
      `Gerações encerradas em ${dados.encerradas.em.split("-").reverse().join("/")}: nenhuma chamada nova nesta etapa. ` +
      "A avaliação, as melhorias da interface e os testes usam só as imagens abaixo ou imagens fictícias."))
  }

  if (comResultado.length) {
    const nav = el("nav", "atalhos")
    const link = (href, texto) => {
      const a = el("a", null, texto)
      a.href = href
      return a
    }
    nav.append(link("#mapa", "Mapa das gerações"), link("#vitrine", "Vitrine simulada"), link("#chamadas", "Custos e tempos"), link("prototipo.html", "Protótipo da edição no painel"))
    topo.append(nav)
    // Três critérios separados: a qualidade visual e a fidelidade se julgam aqui; o layout,
    // no protótipo. A fidelidade é eliminatória.
    const leitura = el("section", "leitura")
    leitura.append(el("h2", null, "Como avaliar: três critérios separados"))
    const grade = el("div", "criterios")
    const criterio = (titulo, texto, itens) => {
      const d = el("div", "criterio")
      d.append(el("h3", null, titulo), el("p", null, texto))
      if (itens) d.append(lista(itens))
      return d
    }
    grade.append(
      criterio("Estética (preliminar)", "Qualidade fotográfica, aparência profissional e consistência entre os produtos, no tamanho da loja (a vitrine)."),
      criterio("Fidelidade (definitiva, eliminatória)", "Item a item, a 100%, comparando com a enviada. Uma imagem só serve se passar em todos:", [
        "formato e proporções", "cores e materiais", "textos, nomes e desenhos", "glitter, transparências e reflexos", "correntes, pompons e acessórios", "nada inventado, nada removido",
        "Aprimorar: o cenário pode ser estendido de leve nas bordas, sem mudar o ambiente e sem reconstruir a peça",
        "resina transparente: pode deixar ver a cor do novo fundo, mas a pigmentação e o material da peça não mudam",
      ]),
      criterio("Layout da ferramenta", "A experiência de configurar, gerar, comparar e aprovar, no protótipo (sem IA)."),
    )
    leitura.append(grade)
    topo.append(leitura)
  }

  if (aConferir.length) {
    const caixa = el("section", "conferencia")
    caixa.append(el("h2", null, "Conferência antes do envio"))
    caixa.append(el("p", null,
      "Nada foi enviado. As imagens abaixo são exatamente as que iriam à OpenAI: já giradas, reduzidas a até 2.000 px e sem metadados, como o painel prepara as fotos."))
    caixa.append(el("p", null, "Em cada uma, use o zoom (a roda do mouse e o botão 100%) e procure:"))
    caixa.append(lista([
      "nome ou dado de cliente: na peça, numa etiqueta, num papel ou numa tela;",
      "rosto, tatuagem ou outra parte do corpo que identifique alguém;",
      "endereço, telefone, documento, cartão ou objeto pessoal ao fundo;",
      "reflexos nas partes brilhantes ou transparentes.",
    ]))
    const pendentes = aConferir.filter((f) => !f.envioAutorizado)
    if (pendentes.length) {
      const juntos = juntar(pendentes.map((f) => `${f.n} (${f.rotulo})`))
      caixa.append(el("p", null,
        "Para autorizar, responda com a frase abaixo. Para deixar uma foto de fora, tire-a da frase; para trocá-la, diga qual foto do produto usar."))
      caixa.append(el("p", "frase",
        `Autorizo o envio à OpenAI ${pendentes.length > 1 ? "das fotos" : "da foto"} ${juntos}, com os textos indicados, ` +
        `para uma geração padrão de cada, dentro do teto de US$ ${dados.limites.dolares} para a prova inteira.`))
    } else {
      caixa.append(el("p", null, "Todas as fotos abaixo já têm o envio autorizado."))
    }
    topo.append(caixa)
  }
  topo.append(el("p", "dica", "A roda do mouse aproxima e afasta; arrastar move. Os quadros de cada comparação andam juntos."))

  const main = document.getElementById("galeria")

  // ---------------------------------------------------------------- peças comuns

  /** Um quadro de imagem com zoom. Superfície neutra; o quadriculado só se houver transparência real. */
  function quadro(src, alt, transparencia) {
    const visor = el("div", transparencia ? "visor xadrez" : "visor")
    const img = el("img")
    img.src = src
    img.alt = alt
    img.draggable = false
    visor.append(img)
    return { visor, img }
  }
  function botoesDeZoom(vista) {
    const botoes = el("div", "botoes")
    for (const [rotulo, acao] of [["Ajustar", vista.ajustar], ["100%", vista.pixelReal], ["200%", vista.dobro]]) botoes.append(botao(rotulo, null, acao))
    return botoes
  }
  function ficha(c) {
    if (!c.resultado) return `${estado(c)}${c.erro ? `: ${c.erro.mensagem || c.erro.codigo || ""}` : ""}`
    const partes = [c.custoReal != null ? usd(c.custoReal) : `${usd(c.custo)} (pior caso)`]
    if (c.ms != null) partes.push(seg(c.ms))
    if (c.arquivo) partes.push(`${c.arquivo.tipo === "image/webp" ? "WebP" : "PNG"} ${kb(c.arquivo.bytes)}`)
    if (c.arquivo) partes.push(c.arquivo.c2pa ? "C2PA ✓" : "sem C2PA")
    return partes.join(" · ")
  }

  // ---------------------------------------------------------------- mapa das gerações

  // Todas as combinações de modo e paleta, as testadas e as não testadas: a avaliação do MVP é
  // representativa (decisão da Ana, 2026-12-28), e o mapa não deixa presumir o que não foi gerado.
  const testada = (k) => todas.some(({ c }) => c.resultado && chave(c) === k)
  const colunas = ORDEM.some(testada) ? ORDEM : []
  const irPara = []
  if (colunas.length) {
    const secao = el("section", "mapa")
    secao.id = "mapa"
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, "Mapa das gerações"), el("span", "sub", "produto × modo e paleta; clique para abrir a comparação"))
    secao.append(cab)
    const naoTestadas = ORDEM.filter((k) => !testada(k))
    const nome = (k) => nomeDoEstilo({ modo: k.split(":")[0], paleta: k.split(":")[1] || null })
    secao.append(el("p", "cobertura",
      `${ORDEM.length - naoTestadas.length} de ${ORDEM.length} combinações de modo e paleta foram geradas, cada uma em uma ou mais peças.` +
      (naoTestadas.length ? ` Sem geração: ${juntar(naoTestadas.map(nome))}. A avaliação é representativa: uma combinação sem geração não está validada individualmente.` : "") +
      " As da rodada inicial usaram o texto anterior aos presets, com a mesma cena do estúdio com off-white."))
    const rolagem = el("div", "rolagem")
    const tabela = el("div", "tabela-mapa")
    tabela.style.setProperty("--colunas", String(colunas.length))
    tabela.append(el("div", "canto"))
    for (const k of colunas) {
      const [modo, paleta] = k.split(":")
      const t = el("div", testada(k) ? "titulo-coluna" : "titulo-coluna nao-testada")
      if (paleta) t.append(bolinha(paleta))
      t.append(el("span", null, nomeDoEstilo({ modo, paleta: paleta || null })))
      if (!testada(k)) t.append(el("small", null, "não testada"))
      tabela.append(t)
    }
    for (const f of comResultado) {
      tabela.append(el("div", "titulo-linha", produtoDe(f)))
      for (const k of colunas) {
        const c = f.chamadas.find((x) => x.resultado && chave(x) === k)
        const celula = el("div", c ? "celula" : "celula vazia")
        if (c) {
          const b = el("button", "miniatura-mapa")
          b.type = "button"
          b.setAttribute("aria-label", `${produtoDe(f)}: ${nomeDoEstilo(c)}`)
          const img = el("img")
          img.src = c.resultado
          img.alt = ""
          b.append(img)
          b.addEventListener("click", () => irPara.find((x) => x.f === f)?.abrir(c.id))
          celula.append(b, el("span", "rodada", c.rodada === "inicial" ? "rodada inicial" : "complementar"))
        } else {
          const traco = el("span", null, "—")
          traco.title = "sem geração"
          celula.append(traco)
        }
        tabela.append(celula)
      }
    }
    rolagem.append(tabela)
    secao.append(rolagem)
    main.append(secao)
  }

  // ---------------------------------------------------------------- comparação por produto

  function comparacao(f) {
    const secao = el("section", "foto comparacao")
    secao.id = `produto-${f.n}`
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, produtoDe(f)), el("span", "sub", `foto ${f.n} · enviada ${f.enviada.largura}×${f.enviada.altura}, ${kb(f.enviada.bytes)}, sem metadados`))
    const versoes = f.chamadas.map((c) => ({ id: c.id, titulo: c.resultado ? nomeDoEstilo(c) : `${nomeDoEstilo(c)} (falhou)`, c }))
    if (f.referencia) versoes.push({ id: "referencia", titulo: "Referência (ChatGPT)", c: null })
    const comImagem = versoes.filter((v) => !v.c || v.c.resultado)
    const modos = el("div", "modo-de-ver")
    modos.setAttribute("role", "group")
    modos.setAttribute("aria-label", "Como ver")
    const bPar = botao("Enviada × versão", "ativo", () => ver("par"))
    const bTodas = botao(`Todas (${comImagem.length + 1})`, null, () => ver("todas"))
    modos.append(bPar, bTodas)
    cab.append(modos)
    secao.append(cab)

    // As abas das versões: modo, paleta e rodada.
    const abas = el("div", "abas")
    abas.setAttribute("role", "tablist")
    abas.setAttribute("aria-label", `Versões de ${produtoDe(f)}`)
    const corpo = el("div", "corpo-comparacao")
    secao.append(abas, corpo)

    // O par: a enviada fixa à esquerda; a versão escolhida à direita.
    const par = el("div", "lado-a-lado colunas-2")
    const esq = el("figure", "cartao")
    esq.append(el("figcaption", "titulo", "Enviada (a original preparada)"))
    const o = quadro(f.enviada.arquivo, `Enviada: ${produtoDe(f)}`, f.enviada.transparencia)
    esq.append(o.visor, el("p", "legenda", `${f.enviada.largura}×${f.enviada.altura} · ${kb(f.enviada.bytes)} · a fonte de todas as gerações`))
    const dir = el("figure", "cartao")
    const tituloDir = el("figcaption", "titulo")
    const visorDir = el("div", "visor")
    const imgDir = el("img")
    imgDir.alt = ""
    imgDir.draggable = false
    visorDir.append(imgDir)
    const vazioDir = el("p", "erro")
    const legendaDir = el("p", "legenda")
    const instrucao = el("details", "instrucao")
    const textoInstrucao = el("p")
    instrucao.append(el("summary", null, "Instrução enviada"), textoInstrucao)
    dir.append(tituloDir, visorDir, legendaDir, instrucao)
    par.append(esq, dir)
    const vistaPar = window.criarVista([o.img, imgDir])
    const zoomPar = botoesDeZoom(vistaPar)

    function escolher(id) {
      const v = versoes.find((x) => String(x.id) === String(id)) ?? versoes[0]
      for (const a of abas.children) {
        const sel = a.dataset.id === String(v.id)
        a.setAttribute("aria-selected", String(sel))
        a.tabIndex = sel ? 0 : -1
      }
      tituloDir.textContent = v.titulo
      const src = v.c ? v.c.resultado : f.referencia
      visorDir.className = src ? (v.c?.arquivo?.transparencia ? "visor xadrez" : "visor") : "visor vazio"
      if (src) {
        imgDir.hidden = false
        imgDir.src = src
        imgDir.alt = `${produtoDe(f)}: ${v.titulo}`
        vazioDir.remove()
      } else {
        imgDir.hidden = true
        vazioDir.textContent = ficha(v.c)
        visorDir.append(vazioDir)
      }
      legendaDir.textContent = v.c ? `${v.c.rodada === "inicial" ? "Rodada inicial" : "Avaliação complementar"} · ${ficha(v.c)}` : "o teste feito pela Ana no ChatGPT"
      instrucao.hidden = !v.c?.instrucao
      textoInstrucao.textContent = v.c?.instrucao ?? ""
    }
    versoes.forEach((v, i) => {
      const a = el("button", v.c && !v.c.resultado ? "aba falhou" : "aba")
      a.type = "button"
      a.setAttribute("role", "tab")
      a.dataset.id = String(v.id)
      if (v.c?.paleta) a.append(bolinha(v.c.paleta))
      a.append(el("span", null, v.titulo))
      if (v.c) a.append(el("span", "rodada", v.c.rodada === "inicial" ? "inicial" : "nova"))
      a.addEventListener("click", () => { ver("par"); escolher(v.id) })
      a.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
        const alvo = abas.children[(i + (e.key === "ArrowRight" ? 1 : versoes.length - 1)) % versoes.length]
        alvo.focus()
        alvo.click()
      })
      abas.append(a)
    })

    // Todas: a enviada e cada versão com imagem, em grade, com zoom sincronizado.
    const grade = el("div", "lado-a-lado todas")
    const imagensTodas = []
    const cartaoTodas = (titulo, src, transparencia, legenda) => {
      const fig = el("figure", "cartao")
      fig.append(el("figcaption", "titulo", titulo))
      const q = quadro(src, titulo, transparencia)
      fig.append(q.visor)
      if (legenda) fig.append(el("p", "legenda", legenda))
      imagensTodas.push(q.img)
      grade.append(fig)
    }
    cartaoTodas("Enviada", f.enviada.arquivo, f.enviada.transparencia, "a fonte de todas as gerações")
    for (const v of comImagem) cartaoTodas(v.titulo, v.c ? v.c.resultado : f.referencia, v.c?.arquivo?.transparencia, v.c ? ficha(v.c) : "ChatGPT")
    const n = imagensTodas.length
    grade.classList.add(`colunas-${n <= 2 || n === 4 ? 2 : 3}`)
    let vistaTodas = null
    let zoomTodas = null

    function ver(modo) {
      bPar.classList.toggle("ativo", modo === "par")
      bTodas.classList.toggle("ativo", modo === "todas")
      bPar.setAttribute("aria-pressed", String(modo === "par"))
      bTodas.setAttribute("aria-pressed", String(modo === "todas"))
      corpo.replaceChildren()
      if (modo === "par") {
        abas.hidden = false
        corpo.append(zoomPar, par)
        vistaPar.aplicar()
      } else {
        abas.hidden = true
        if (!vistaTodas) {
          vistaTodas = window.criarVista(imagensTodas)
          zoomTodas = botoesDeZoom(vistaTodas)
        }
        corpo.append(zoomTodas, grade)
        vistaTodas.aplicar()
      }
    }
    ver("par")
    // Abre na versão mais recente com imagem (a da avaliação complementar, se houver).
    const inicial = [...versoes].reverse().find((v) => v.c?.resultado) ?? versoes[0]
    escolher(inicial.id)
    irPara.push({ f, abrir: (id) => { ver("par"); escolher(id); secao.scrollIntoView({ behavior: "smooth", block: "start" }) } })
    main.append(secao)
  }

  // ---------------------------------------------------------------- conferência antes do envio

  function conferir(f) {
    const secao = el("section", "foto conferir")
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, `Foto ${f.n}: ${f.rotulo}`))
    cab.append(el("span", f.envioAutorizado ? "selo ok" : "selo", f.envioAutorizado ? "envio autorizado" : "aguardando a sua autorização"))
    const par = el("div", "par")
    const fig = el("figure", "cartao")
    fig.append(el("figcaption", "titulo", "A imagem que iria, exatamente esta"))
    const q = quadro(f.enviada.arquivo, `Foto ${f.n}: ${f.rotulo}`, f.enviada.transparencia)
    fig.append(q.visor)
    const caixa = el("aside", "ficha")
    const v = dados.variantes.padrao
    caixa.append(el("h3", null, "Vai para a OpenAI"))
    caixa.append(lista([
      `esta imagem: ${f.enviada.largura}×${f.enviada.altura}, ${kb(f.enviada.bytes)}, WebP`,
      f.texto === "original" ? "o texto original (o do teste no ChatGPT)" : "o texto genérico (sem citar acessórios)",
      `o pedido de uma geração ${v.size.replace("x", "×")}, qualidade alta, sem guardar a edição (store: false)`,
    ]))
    const det = el("details")
    det.append(el("summary", null, "Ler o texto"), el("p", null, dados.textos[f.texto] || ""))
    caixa.append(det)
    caixa.append(el("h3", null, "Não vai"))
    const meta = (f.enviada.metadadosNoOriginal || []).map((m) => METADADOS[m] || m)
    caixa.append(lista([
      "o nome do arquivo, o rótulo e o nome do produto;",
      meta.length ? `os metadados: o original tinha ${juntar(meta)}; esta versão não tem nenhum` : "metadados: o original não tinha, e esta versão também não",
    ]))
    par.append(fig, caixa)
    cab.append(botoesDeZoom(window.criarVista([q.img])))
    secao.append(cab, par)
    main.append(secao)
  }

  for (const f of dados.fotos) {
    if (f.chamadas.length === 0) conferir(f)
    else comparacao(f)
  }

  // ---------------------------------------------------------------- vitrine simulada

  // O cartão da busca e das coleções da loja (quadrado, recortado ao centro, cantos de
  // 14 px, nome e os dois botões). Duas linhas, cada uma com o seu estilo, para comparar
  // a vitrine de hoje com a de um estilo, ou dois estilos entre si.
  if (comResultado.length) {
    const secao = el("section", "vitrine")
    secao.id = "vitrine"
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, "Vitrine simulada"), el("span", "sub", "o cartão da loja: quadrado e recortado ao centro, como na busca e nas coleções"))
    secao.append(cab)
    const opcoes = [["hoje", "Fotos atuais"], ...ORDEM.filter(testada).map((k) => {
      const [modo, paleta] = k.split(":")
      return [k, nomeDoEstilo({ modo, paleta: paleta || null })]
    })]
    const imagemDe = (f, k) => (k === "hoje" ? f.enviada.arquivo : f.chamadas.find((c) => c.resultado && chave(c) === k)?.resultado ?? null)
    const linha = (padrao, n) => {
      const caixa = el("div", "linha")
      const rotulo = el("label", "escolha-linha")
      const sel = el("select")
      sel.name = `vitrine-${n}`
      for (const [v, t] of opcoes) {
        const o = el("option", null, t)
        o.value = v
        sel.append(o)
      }
      sel.value = opcoes.some(([v]) => v === padrao) ? padrao : "hoje"
      rotulo.append(el("span", null, `Linha ${n}:`), sel)
      const grade = el("div", "grade-loja")
      const desenhar = () => {
        grade.replaceChildren()
        for (const f of dados.fotos) {
          const cartao = el("div", "produto")
          const q = el("div", "quadro")
          const src = imagemDe(f, sel.value)
          if (src) {
            const img = el("img")
            img.src = src
            img.alt = produtoDe(f)
            q.append(img)
          } else {
            q.classList.add("vazio")
            q.append(el("span", null, "sem geração neste estilo"))
          }
          const botoes = el("div", "botoes-loja")
          botoes.append(el("span", "ver", "Ver produto"), el("span", "personalizar", "Personalizar"))
          cartao.append(q, el("p", "nome", produtoDe(f)), botoes)
          grade.append(cartao)
        }
      }
      sel.addEventListener("change", desenhar)
      desenhar()
      caixa.append(rotulo, grade)
      return caixa
    }
    secao.append(linha("hoje", 1), linha("estudio:offwhite", 2))
    main.append(secao)
  }

  // ---------------------------------------------------------------- chamadas, custos e tempos

  if (todas.length) {
    const secao = el("section", "chamadas")
    secao.id = "chamadas"
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, "Custos e tempos"), el("span", "sub", "o custo é calculado pelo uso que a OpenAI devolve; a cobrança oficial é a do painel dela"))
    secao.append(cab)
    const rolagem = el("div", "rolagem")
    const t = el("table")
    const cabeca = el("tr")
    for (const h of ["#", "Rodada", "Produto", "Modo e paleta", "Estado", "Tempo", "Tokens (imagem · texto · saída)", "Custo", "Arquivo", "C2PA", "No preparo do formulário"]) cabeca.append(el("th", null, h))
    const thead = el("thead")
    thead.append(cabeca)
    const tbody = el("tbody")
    const somas = {}
    for (const { f, c } of todas) {
      const tr = el("tr")
      const tk = c.tokens ? `${c.tokens.imagem ?? "?"} · ${c.tokens.texto ?? "?"} · ${c.tokens.saida ?? "?"}` : "—"
      const custo = c.custoReal != null ? usd(c.custoReal) : `${usd(c.custo)} (pior caso)`
      const arq = c.arquivo ? `${c.arquivo.tipo === "image/webp" ? "WebP" : "PNG"}, ${kb(c.arquivo.bytes)}` : "—"
      const c2pa = c.arquivo ? (c.arquivo.c2pa ? `sim (${kb(c.arquivo.c2paBytes)}${c.arquivo.c2paOpenAI ? ", OpenAI" : ""})` : "não") : "—"
      const depois = !c.arquivo?.c2pa ? "—" : c.arquivo.depoisDoPreparo ? (c.arquivo.depoisDoPreparo.c2pa ? "C2PA mantido" : "C2PA perdido") : "não conferido"
      for (const v of [`#${c.id}`, c.rodada === "inicial" ? "inicial" : `complementar (item ${c.item})`, produtoDe(f), nomeDoEstilo(c), estado(c), c.ms != null ? seg(c.ms) : "—", tk, custo, arq, c2pa, depois]) tr.append(el("td", null, v))
      tbody.append(tr)
      const r = (somas[c.rodada] ??= { n: 0, custo: 0, ms: 0, comTempo: 0 })
      r.n += 1
      r.custo += c.custo
      if (c.ms != null) { r.ms += c.ms; r.comTempo += 1 }
    }
    const tfoot = el("tfoot")
    const total = { n: 0, custo: 0, ms: 0, comTempo: 0 }
    const linhaDeSoma = (cls, rotulo, quantos, r, custo) => {
      const tr = el("tr", cls)
      tr.append(el("td"), el("td", null, rotulo), el("td", null, quantos), el("td"), el("td"),
        el("td", null, r.comTempo ? `média ${seg(r.ms / r.comTempo)}` : "—"), el("td"), el("td", null, custo), el("td"), el("td"), el("td"))
      tfoot.append(tr)
    }
    for (const [rodada, r] of Object.entries(somas)) {
      linhaDeSoma(null, rodada === "inicial" ? "rodada inicial" : "complementar", `${r.n} chamada${r.n > 1 ? "s" : ""}`, r, usd(r.custo))
      total.n += r.n
      total.custo += r.custo
      total.ms += r.ms
      total.comTempo += r.comTempo
    }
    linhaDeSoma("total", "total", `${total.n} de ${dados.limites.chamadas}`, total, `${usd(total.custo)} de US$ ${dados.limites.dolares}`)
    t.append(thead, tbody, tfoot)
    rolagem.append(t)
    secao.append(rolagem)
    if (dados.presets) {
      const det = el("details")
      det.append(el("summary", null, `Os presets (versão ${dados.presets.versao}) e a decoração do modo decorativo`))
      det.append(el("p", null, `Saída: ${dados.presets.saida.formato.toUpperCase()}, compressão ${dados.presets.saida.compressao}; 1024×1024, qualidade alta, uma imagem, store: false. Referências opcionais da decoração: ${dados.presets.decoracao}.`))
      det.append(el("p", null, "O texto de cada geração está na comparação do produto, em \"Instrução enviada\"."))
      secao.append(det)
    }
    main.append(secao)
  }
})()
