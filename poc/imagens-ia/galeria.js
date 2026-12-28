// Galeria da prova de conceito da edição generativa. Para cada foto com chamadas, a
// enviada e os resultados lado a lado, grandes, com zoom sincronizado; depois, a vitrine
// simulada (o cartão da loja, com as fotos atuais e com as editadas) e o link para o
// protótipo da edição no painel (prototipo.html, sem IA). Uma foto ainda sem chamada
// aparece para conferência antes do envio: a imagem exata que iria, o que vai e o que não
// vai, e a frase de autorização das que faltam. Os dados vêm do próprio index.html
// (montado por scripts/poc-imagens-ia.mjs). Todo texto entra por textContent: mensagens
// de erro vêm do provedor e nunca viram HTML.
;(function () {
  const dados = JSON.parse(document.getElementById("dados").textContent)
  const el = (tag, cls, texto) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (texto != null) e.textContent = texto
    return e
  }
  const usd = (v) => "US$ " + Number(v).toFixed(3)
  const NOMES = { padrao: "Padrão (1024×1024, alta)", "complexidade-baixa": "Complexidade baixa", "1536x1536": "1536×1536, alta" }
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
  const lista = (itens) => {
    const ul = el("ul")
    for (const i of itens) ul.append(el("li", null, i))
    return ul
  }
  const juntar = (itens) => (itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}` : itens[0] || "")
  const aConferir = dados.fotos.filter((f) => f.chamadas.length === 0)

  const topo = document.getElementById("topo")
  topo.append(el("h1", null, aConferir.length === dados.fotos.length ? "Edição generativa: conferência das fotos antes do envio" : "Edição generativa: galeria da prova de conceito"))
  const s = dados.situacao
  if (dados.provedor === "simulado") {
    topo.append(el("p", "aviso", "Provedor SIMULADO: nenhuma chamada real. Cada \"resultado\" é a própria foto enviada, só para conferir a galeria."))
  }
  topo.append(el("p", "resumo",
    `Modelo ${dados.modelo}. ${s.chamadas} de ${dados.limites.chamadas} chamadas; custo real ${usd(s.custoReal)}; ` +
    `pior caso pendente ${usd(s.piorCasoPendente)}; teto de US$ ${dados.limites.dolares}.`))
  const textos = el("details")
  textos.append(el("summary", null, "Textos do pedido"))
  for (const [nome, texto] of Object.entries(dados.textos)) {
    const p = el("p")
    p.append(el("strong", null, nome === "original" ? "Original (o do teste no ChatGPT): " : "Genérico (sem citar acessórios): "), texto)
    textos.append(p)
  }
  topo.append(textos)

  const comResultado = dados.fotos.filter((f) => f.chamadas.some((c) => c.resultado))
  if (comResultado.length) {
    // As duas avaliações são diferentes: a estética se julga no tamanho da loja; a
    // fidelidade, item a item, a 100%, e é eliminatória.
    const leitura = el("section", "leitura")
    leitura.append(el("h2", null, "Como avaliar"))
    const estetica = el("p")
    estetica.append(el("strong", null, "Estética (preliminar): "),
      "qualidade fotográfica, aparência profissional e consistência entre os produtos, no tamanho em que a loja mostra (a vitrine, no fim da página).")
    const fidelidade = el("p")
    fidelidade.append(el("strong", null, "Fidelidade (definitiva, eliminatória): "),
      "item a item, com o botão 100%, comparando com a enviada. Uma imagem só serve à loja se passar em todos:")
    leitura.append(estetica, fidelidade, lista([
      "formato e proporções;",
      "cores e materiais;",
      "textos, nomes e desenhos personalizados;",
      "glitter, transparências e reflexos;",
      "correntes, pompons e demais acessórios;",
      "a quantidade de elementos: nada inventado, nada removido.",
    ]))
    topo.append(leitura)
    const nav = el("nav", "atalhos")
    const link = (href, texto) => {
      const a = el("a", null, texto)
      a.href = href
      return a
    }
    nav.append(link("#vitrine", "Vitrine simulada"), link("prototipo.html", "Protótipo da edição no painel (sem IA)"))
    topo.append(nav)
  }
  topo.append(el("p", "dica", "A roda do mouse aproxima e afasta; arrastar move. Os quadros de cada foto andam juntos."))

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

  const main = document.getElementById("galeria")
  // Comparação grande: dois quadros dividem a largura (a enviada e o resultado); com a
  // referência do ChatGPT, três; com mais resultados, os quadros seguem de dois em dois.
  function bloco(titulo, subtitulo, cartoes) {
    const secao = el("section", "foto comparacao")
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, titulo))
    if (subtitulo) cab.append(el("span", "sub", subtitulo))
    const grade = el("div", `lado-a-lado colunas-${cartoes.length === 3 ? 3 : 2}`)
    const imagens = []
    for (const c of cartoes) {
      const fig = el("figure", "cartao")
      fig.append(el("figcaption", "titulo", c.titulo))
      const visor = el("div", c.imagem ? "visor" : "visor vazio")
      if (c.imagem) {
        const img = el("img")
        img.src = c.imagem
        img.alt = c.titulo
        img.draggable = false
        visor.append(img)
        imagens.push(img)
      } else {
        visor.append(el("p", "erro", c.erro || "sem imagem"))
      }
      fig.append(visor)
      if (c.legenda) fig.append(el("p", "legenda", c.legenda))
      grade.append(fig)
    }
    const vista = window.criarVista(imagens)
    const botoes = el("div", "botoes")
    for (const [rotulo, acao] of [["Ajustar", vista.ajustar], ["100%", vista.pixelReal], ["200%", vista.dobro]]) {
      const b = el("button", null, rotulo)
      b.type = "button"
      b.addEventListener("click", acao)
      botoes.append(b)
    }
    cab.append(botoes)
    secao.append(cab, grade)
    main.append(secao)
  }

  function conferir(f) {
    const secao = el("section", "foto conferir")
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, `Foto ${f.n}: ${f.rotulo}`))
    cab.append(el("span", f.envioAutorizado ? "selo ok" : "selo", f.envioAutorizado ? "envio autorizado" : "aguardando a sua autorização"))
    const par = el("div", "par")
    const fig = el("figure", "cartao")
    fig.append(el("figcaption", "titulo", "A imagem que iria, exatamente esta"))
    const visor = el("div", "visor")
    const img = el("img")
    img.src = f.enviada.arquivo
    img.alt = `Foto ${f.n}: ${f.rotulo}`
    img.draggable = false
    visor.append(img)
    fig.append(visor)
    const ficha = el("aside", "ficha")
    const v = dados.variantes.padrao
    ficha.append(el("h3", null, "Vai para a OpenAI"))
    ficha.append(lista([
      `esta imagem: ${f.enviada.largura}×${f.enviada.altura}, ${Math.round(f.enviada.bytes / 1024)} KB, WebP`,
      f.texto === "original" ? "o texto original (o do teste no ChatGPT)" : "o texto genérico (sem citar acessórios)",
      `o pedido de uma geração ${v.size.replace("x", "×")}, qualidade alta, sem guardar a edição (store: false)`,
    ]))
    const det = el("details")
    det.append(el("summary", null, "Ler o texto"), el("p", null, dados.textos[f.texto] || ""))
    ficha.append(det)
    ficha.append(el("h3", null, "Não vai"))
    const meta = (f.enviada.metadadosNoOriginal || []).map((m) => METADADOS[m] || m)
    ficha.append(lista([
      "o nome do arquivo, o rótulo e o nome do produto;",
      meta.length ? `os metadados: o original tinha ${juntar(meta)}; esta versão não tem nenhum` : "metadados: o original não tinha, e esta versão também não",
    ]))
    par.append(fig, ficha)
    const vista = window.criarVista([img])
    const botoes = el("div", "botoes")
    for (const [rotulo, acao] of [["Ajustar", vista.ajustar], ["100%", vista.pixelReal], ["200%", vista.dobro]]) {
      const b = el("button", null, rotulo)
      b.type = "button"
      b.addEventListener("click", acao)
      botoes.append(b)
    }
    cab.append(botoes)
    secao.append(cab, par)
    main.append(secao)
  }

  for (const f of dados.fotos) {
    if (f.chamadas.length === 0) { conferir(f); continue }
    const cartoes = [{ titulo: "Enviada", imagem: f.enviada.arquivo, legenda: `${f.enviada.largura}×${f.enviada.altura}, ${Math.round(f.enviada.bytes / 1024)} KB, sem metadados` }]
    if (f.referencia) cartoes.push({ titulo: "Referência (ChatGPT)", imagem: f.referencia, legenda: "o teste feito pela Ana" })
    const geracoes = {}
    for (const c of f.chamadas) {
      const k = (geracoes[c.variante] = (geracoes[c.variante] || 0) + 1)
      const custo = c.custoReal != null ? usd(c.custoReal) : `${usd(c.custo)} (pior caso)`
      const tempo = c.ms != null ? `${(c.ms / 1000).toFixed(1)} s` : "sem tempo"
      cartoes.push({
        titulo: `${NOMES[c.variante] || c.variante} · ${k}ª geração (#${c.id})`,
        imagem: c.resultado,
        erro: c.erro ? `${estado(c)}: ${c.erro.mensagem || c.erro.codigo || ""}` : estado(c),
        legenda: `${estado(c)} · ${custo} · ${tempo}`,
      })
    }
    bloco(`Foto ${f.n}: ${f.rotulo}`, f.texto === "original" ? "texto original (o do teste no ChatGPT)" : "texto genérico", cartoes)
  }

  // A vitrine simulada: o cartão da busca e das coleções da loja (quadrado, recortado ao
  // centro, cantos de 14 px, nome e os dois botões), com as fotos atuais e, abaixo, com a
  // primeira geração padrão de cada foto. É também a linha de consistência entre produtos.
  if (comResultado.length) {
    const produto = (f) => f.rotulo.replace(/,\s*foto\s*\d+$/i, "")
    const secao = el("section", "vitrine")
    secao.id = "vitrine"
    const cab = el("div", "cabecalho")
    cab.append(el("h2", null, "Vitrine simulada"), el("span", "sub", "o cartão da loja: quadrado e recortado ao centro, como na busca e nas coleções"))
    secao.append(cab)
    const linha = (titulo, imagemDe) => {
      const caixa = el("div", "linha")
      caixa.append(el("h3", null, titulo))
      const grade = el("div", "grade-loja")
      for (const f of dados.fotos) {
        const cartao = el("div", "produto")
        const quadro = el("div", "quadro")
        const src = imagemDe(f)
        if (src) {
          const img = el("img")
          img.src = src
          img.alt = produto(f)
          quadro.append(img)
        } else {
          quadro.classList.add("vazio")
          quadro.append(el("span", null, "sem resultado"))
        }
        const botoes = el("div", "botoes-loja")
        botoes.append(el("span", "ver", "Ver produto"), el("span", "personalizar", "Personalizar"))
        cartao.append(quadro, el("p", "nome", produto(f)), botoes)
        grade.append(cartao)
      }
      caixa.append(grade)
      return caixa
    }
    secao.append(
      linha("Hoje: as fotos atuais", (f) => f.enviada.arquivo),
      linha("Com as fotos editadas (a 1ª geração padrão de cada uma)", (f) => f.chamadas.find((c) => c.variante === "padrao" && c.resultado)?.resultado ?? null),
    )
    main.append(secao)
  }
})()
