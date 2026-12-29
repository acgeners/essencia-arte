// Protótipo local da edição com IA no formulário do produto (2026-12-28, segunda versão):
// só a interface, sem IA, sem rede e sem gravar nada. A "geração" espera um pouco e mostra
// o resultado real da prova de conceito quando ele existe para o produto, o modo e a
// paleta escolhidos; nas outras combinações, um quadro "sem exemplo real". Na faixa do topo
// escolhem-se o produto e uma situação a simular (falhas, cota esgotada, limite de custo, ferramenta
// desligada). A cota é ilustrativa. Os dados vêm do próprio prototipo.html (montado por
// scripts/poc-imagens-ia.mjs, com a galeria). Todo texto entra por textContent.
//
// O desenho, proposto para o painel (docs/PROPOSTA-FERRAMENTAS-IA.md, seção 5.6):
// - cada foto real do formulário tem o botão "IA"; as imagens geradas não têm (a edição
//   parte sempre de uma foto real);
// - o editor: a foto e a versão escolhida lado a lado, com zoom sincronizado; à direita, o
//   estilo (três cartões com exemplos reais), o fundo (só no estúdio e no decorativo) e
//   "Gerar versão", que diz quanto usa da cota;
// - "Instruções adicionais", opcionais e recolhidas: completam o estilo, com avisos locais
//   quando conflitam com ele ou com a fidelidade; ficam junto de cada versão (seção 5.8);
// - as versões da sessão ficam numa tira, só na memória: escolher, comparar, descartar
//   (com "Desfazer") e adicionar ao produto, depois de marcar a conferência;
// - fechar com versões não adicionadas pede confirmação; elas não ficam em lugar nenhum.
;(function () {
  const dados = JSON.parse(document.getElementById("dados").textContent)
  const busca = new URLSearchParams(location.search)
  const ESPERA_MS = busca.has("rapido") ? 60 : 2600
  const MODOS = dados.presets?.modos ?? {}
  const PALETAS = dados.presets?.paletas ?? {}
  const DESCRICOES = {
    aprimorar: "Mantém o cenário da foto e melhora a luz, a nitidez e o enquadramento.",
    estudio: "Fundo de estúdio liso, luz difusa e sombra natural.",
    decorativo: "Superfície da paleta com um ou dois elementos discretos ao fundo.",
  }
  const CURTOS = { aprimorar: "Aprimorar original", estudio: "Fotografia de estúdio", decorativo: "Cenário decorativo" }
  const MAXIMO_DE_VERSOES = 8

  // ---------------------------------------------------------------- instruções adicionais
  // O desenho proposto (docs/PROPOSTA-FERRAMENTAS-IA.md, seção 5.8). O limite e a
  // normalização são os mesmos que o servidor aplicaria; os avisos são só orientação.
  const LIMITE_INSTRUCOES = 500
  const AJUDA_INSTRUCOES = {
    aprimorar: {
      ajuda: "Neste estilo, o cenário da foto fica. Use para a luz, a nitidez e o enquadramento.",
      exemplo: "Ex.: luz mais suave, sem reflexos fortes; enquadramento um pouco mais aberto.",
    },
    estudio: {
      ajuda: "Neste estilo, o fundo é liso, na cor escolhida. Use para a superfície, a luz, a sombra e o enquadramento.",
      exemplo: "Ex.: superfície levemente brilhante, com reflexo suave; sombra mais curta.",
    },
    decorativo: {
      ajuda: "Neste estilo, dá para ajustar o cenário, a superfície, os elementos decorativos, a luz, o enquadramento, a atmosfera e temas da estação.",
      exemplo: "Ex.: tema de Natal, com ramos de pinheiro desfocados ao fundo.",
    },
  }
  /** Sem caracteres de controle nem invisíveis, com espaços simples; vazio vira null. */
  function normalizarInstrucoes(texto) {
    const t = String(texto ?? "").normalize("NFC").replace(/[\r\n\t\u2028\u2029]+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim()
    return t || null
  }
  /** O tamanho em caracteres (pontos de código), como o servidor conta. */
  const tamanhoDe = (t) => (t ? [...t].length : 0)
  // Avisos locais, sem IA: nunca bloqueiam e erram para os dois lados. A garantia continua
  // sendo a conferência de cada versão.
  const TEMAS = "natal|pascoa|dia das maes|namorados|halloween|junin\\w*|outono|primavera|verao|inverno|tema\\w*|sazona\\w*"
  const ELEMENTOS = `flor\\w*|folha\\w*|ramo\\w*|vela\\w*|decora\\w*|enfeite\\w*|objeto\\w*|elemento\\w*|pinh\\w*|laco\\w*|fita\\w*|${TEMAS}`
  const AVISOS = [
    {
      id: "cenario", modos: ["aprimorar"], trocarPara: "decorativo",
      teste: (t) => new RegExp(`\\b(fundo|cenario|superficie|mesa|tecido\\w*|linho|madeira|marmore|${ELEMENTOS})\\b`).test(t),
      texto: () => "O Aprimorar mantém o cenário da foto: pedidos para trocá-lo ou incluir elementos não valem aqui. Para isso, use o Cenário decorativo.",
    },
    {
      id: "elementos", modos: ["estudio"], trocarPara: "decorativo",
      teste: (t) => new RegExp(`\\b(${ELEMENTOS}|tecido\\w*|linho)\\b`).test(t),
      texto: () => "A fotografia de estúdio tem fundo liso, sem objetos. Para elementos ou temas, use o Cenário decorativo.",
    },
    {
      id: "cor", modos: ["estudio", "decorativo"],
      teste: (t) => /\b(fundo|cenario|superficie|parede)\s+(\w+\s+){0,3}(azul|verde|amarel|vermelh|pret|cinza|roxo|laranja|marrom|dourad|prat|bege|rosa|lilas|lavanda|branc|colorid)\w*/.test(t),
      texto: (paleta) => `A cor do cenário vem do fundo escolhido (${PALETAS[paleta]?.nome ?? paleta}). Para outra cor, escolha outra amostra.`,
    },
    {
      id: "peca", modos: null,
      teste: (t) => /\b(mud|troc|alter|remov|apag|pint|redesenh|recolor|aument|diminu)\w*/.test(t) && /\b(peca|caneta|chaveiro|placa|letra|pingente|topo|glitter|resina|produto)\w*/.test(t),
      texto: () => "As instruções ajustam a foto, não a peça: formato, cores, textos e acessórios ficam como são. O que pedir para mudar a peça é ignorado.",
    },
    {
      id: "angulo", modos: null,
      teste: (t) => /\b(gire|girar|girad[ao]|rotacion\w*|inclin\w*|vire|virar|virad[ao]|de lado|de perfil|angulo|perspectiva|vista de cima|visto de cima)\b/.test(t),
      texto: () => "Mudar o ângulo ou a posição da peça obriga a IA a redesenhá-la. Prefira o enquadramento: mais perto, mais aberto ou com mais espaço em volta.",
    },
    {
      id: "texto", modos: null,
      teste: (t) => /\b(escrev\w*|frase\w*|letreiro\w*|palavra\w*|legenda\w*|lettering)\b/.test(t),
      texto: () => "Textos no cenário podem parecer parte da peça ou da personalização, e a IA costuma errar letras. Prefira um cenário sem textos.",
    },
    {
      id: "luz", modos: null,
      teste: (t) => /\b(luz (quente|dourada|colorida|azul|rosa|amarela|neon)|por do sol|fim de tarde|neon|filtro\w*|sepia|preto e branco|vintage)\b/.test(t),
      texto: () => "Luz colorida ou filtros podem mudar as cores aparentes da peça, que não podem mudar. Confira com atenção antes de adicionar.",
    },
  ]
  /** Os avisos de um texto (já normalizado) no estilo e no fundo escolhidos. */
  function avisosDasInstrucoes(texto, modo, paleta) {
    if (!texto) return []
    const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    return AVISOS.filter((a) => (!a.modos || a.modos.includes(modo)) && a.teste(t)).map((a) => ({ id: a.id, texto: a.texto(paleta), trocarPara: a.trocarPara ?? null }))
  }

  const el = (tag, cls, texto) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (texto != null) e.textContent = texto
    return e
  }
  // Os ícones do painel (lucide-react), desenhados aqui: a página não carrega nada de fora.
  const ICONES = {
    sparkles: [["path", "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"], ["path", "M20 2v4"], ["path", "M22 4h-4"], ["circle", "4 20 2"]],
    x: [["path", "M18 6 6 18"], ["path", "m6 6 12 12"]],
    star: [["path", "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"]],
    trash: [["path", "M10 11v6"], ["path", "M14 11v6"], ["path", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"], ["path", "M3 6h18"], ["path", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"]],
    check: [["path", "M20 6 9 17l-5-5"]],
    alerta: [["path", "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"], ["path", "M12 9v4"], ["path", "M12 17h.01"]],
    mais: [["path", "M5 12h14"], ["path", "M12 5v14"]],
    feito: [["circle", "12 12 10"], ["path", "m9 12 2 2 4-4"]],
    girando: [["path", "M21 12a9 9 0 1 1-6.219-8.56"]],
    chevron: [["path", "m6 9 6 6 6-6"]],
  }
  function icone(nome, cls) {
    const ns = "http://www.w3.org/2000/svg"
    const svg = document.createElementNS(ns, "svg")
    svg.setAttribute("viewBox", "0 0 24 24")
    svg.setAttribute("fill", "none")
    svg.setAttribute("stroke", "currentColor")
    svg.setAttribute("stroke-width", "2")
    svg.setAttribute("stroke-linecap", "round")
    svg.setAttribute("stroke-linejoin", "round")
    svg.setAttribute("aria-hidden", "true")
    svg.setAttribute("class", `icone ${cls ?? ""}`.trim())
    for (const [tag, v] of ICONES[nome]) {
      const e = document.createElementNS(ns, tag)
      if (tag === "path") e.setAttribute("d", v)
      else {
        const [cx, cy, r] = v.split(" ")
        e.setAttribute("cx", cx)
        e.setAttribute("cy", cy)
        e.setAttribute("r", r)
      }
      svg.append(e)
    }
    return svg
  }
  const botao = (conteudo, cls, acao, rotulo) => {
    const b = el("button", cls)
    b.type = "button"
    for (const c of [].concat(conteudo)) b.append(typeof c === "string" ? document.createTextNode(c) : c)
    if (rotulo) b.setAttribute("aria-label", rotulo)
    if (acao) b.addEventListener("click", acao)
    return b
  }
  const nomeDoEstilo = (modo, paleta) => `${CURTOS[modo] ?? modo}${paleta ? ` · ${PALETAS[paleta]?.nome ?? paleta}` : ""}`
  const produtoDe = (f) => f.rotulo.replace(/,\s*foto\s*\d+$/i, "")

  // Os produtos com foto, e os resultados reais de cada um (modo:paleta -> arquivo).
  const produtos = dados.fotos.filter((f) => f.enviada).map((f) => ({
    f,
    reais: Object.fromEntries(f.chamadas.filter((c) => c.resultado).map((c) => [`${c.modo}:${c.paleta ?? ""}`, c.resultado])),
  }))
  // Os exemplos dos cartões: fixos, de um produto só (o que tiver mais modos), como seriam
  // as imagens de exemplo no painel; não mudam com o produto editado.
  const exemplos = (() => {
    const modosDe = (p) => new Set(Object.keys(p.reais).map((k) => k.split(":")[0])).size
    const ordem = [...produtos].sort((a, b) => modosDe(b) - modosDe(a))
    // Para cada modo, o off-white (o padrão) se houver; senão, qualquer paleta.
    const de = (modo) => {
      for (const p of ordem) {
        const chaves = Object.keys(p.reais).filter((k) => k.startsWith(`${modo}:`))
        const k = chaves.find((x) => x.endsWith(":offwhite")) ?? chaves[0]
        if (k) return p.reais[k]
      }
      return null
    }
    return Object.fromEntries(Object.keys(MODOS).map((m) => [m, de(m)]))
  })()

  // A cota acaba pelo número de gerações ou, antes dele, pelo limite de custo do mês
  // (por exemplo, com chamadas incertas contadas pela reserva): a tela mostra o mesmo número.
  const cota = { usadas: 4, limite: 40, semCusto: false }
  const estado = { produto: produtos[0] ?? null, imagens: [], editor: null }
  let proximoId = 1
  const imagensDoProduto = (p) => (p ? [{ id: proximoId++, src: p.f.enviada.arquivo, ia: false }] : [])
  estado.imagens = imagensDoProduto(estado.produto)

  // ---------------------------------------------------------------- faixa do topo

  const faixa = document.getElementById("faixa")
  const textoFaixa = el("p", "texto-faixa")
  textoFaixa.append(el("strong", null, "Protótipo local, sem IA."), " Nada é enviado nem gravado; os resultados são os reais da prova de conceito.")
  const controles = el("div", "controles-faixa")
  const campo = (rotulo, opcoes, aoMudar) => {
    const l = el("label", "campo-faixa")
    const s = el("select")
    for (const [v, t] of opcoes) {
      const o = el("option", null, t)
      o.value = v
      s.append(o)
    }
    s.addEventListener("change", aoMudar)
    l.append(el("span", null, rotulo), s)
    controles.append(l)
    return s
  }
  const selProduto = campo("Produto", produtos.map((p) => [String(p.f.n), produtoDe(p.f)]), () => {
    estado.produto = produtos.find((p) => String(p.f.n) === selProduto.value) ?? null
    estado.imagens = imagensDoProduto(estado.produto)
    desenharFormulario()
  })
  selProduto.id = "produto"
  const simular = campo("Simular", [["sucesso", "geração concluída"], ["recusa", "recusa do provedor"], ["incerta", "sem resposta"], ["cota", "cota esgotada"], ["custo", "limite de custo atingido"], ["desligada", "ferramenta desligada"]], () => {
    const vinhaDoCusto = cota.semCusto
    cota.semCusto = simular.value === "custo"
    if (simular.value === "cota") cota.usadas = cota.limite
    else if (cota.semCusto) cota.usadas = 31
    else if (cota.usadas >= cota.limite || vinhaDoCusto) cota.usadas = 4
    desenharFormulario()
  })
  simular.id = "simular"
  faixa.append(textoFaixa, controles)

  // ---------------------------------------------------------------- o formulário

  const painel = document.getElementById("painel")
  function desenharFormulario() {
    painel.replaceChildren()
    const janela = el("section", "janela-form")
    janela.setAttribute("aria-labelledby", "titulo-form")
    const cab = el("header", "cab-form")
    const h = el("h1", null, "Editar Produto")
    h.id = "titulo-form"
    cab.append(h, botao(icone("x"), "icone-botao", null, "Fechar"))
    const situacao = el("p", "situacao-form")
    situacao.append(el("strong", null, "Publicado:"), " aparece na loja.")
    const grade = el("div", "grade-form")
    const esq = el("div", "coluna-form")
    const dir = el("div", "coluna-form")
    const campoForm = (rotulo, valor, tipo = "input") => {
      const d = el("div", "campo")
      d.append(el("label", null, rotulo))
      const e = el(tipo === "textarea" ? "textarea" : tipo === "select" ? "select" : "input")
      if (tipo === "select") e.append(el("option", null, valor))
      else e.value = valor
      e.disabled = true
      d.append(e)
      return d
    }
    esq.append(campoForm("Nome do produto *", estado.produto ? produtoDe(estado.produto.f) : "Produto"), campoForm("Preço base *", "R$ 25,00"))

    // As imagens: miniaturas quadradas (o recorte que a loja mostra), a capa marcada e o
    // botão da IA nas fotos reais.
    const imagens = el("div", "campo")
    const rot = el("p", "rotulo-imagens")
    rot.append("Imagens do Produto ", el("span", "fraco", "— primeira imagem é a capa"))
    imagens.append(rot)
    const desligada = simular.value === "desligada"
    const miniaturas = el("div", "miniaturas")
    estado.imagens.forEach((img, i) => {
      const m = el("div", img.ia ? "miniatura gerada" : "miniatura")
      const im = el("img")
      im.src = img.src
      im.alt = `Imagem ${i + 1}${img.ia ? " (gerada com IA, ainda não salva)" : ""}`
      m.append(im)
      if (i === 0) {
        const capa = el("span", "capa")
        capa.append(icone("star"), "Capa")
        m.append(capa)
      }
      if (img.ia) {
        const selo = el("span", "selo-ia")
        selo.append(icone("sparkles"), "IA · nova")
        m.append(selo, botao(icone("x"), "remover", () => { estado.imagens.splice(estado.imagens.indexOf(img), 1); desenharFormulario() }, `Remover a imagem ${i + 1}`))
      } else if (!desligada) {
        const b = botao([icone("sparkles"), "IA"], "editar-ia", () => abrirEditor(img, b), `Editar a imagem ${i + 1} com IA`)
        b.title = "Editar com IA"
        m.append(b)
      }
      miniaturas.append(m)
    })
    const adicionar = el("div", "adicionar")
    adicionar.append(icone("mais"), el("span", null, "Adicionar mais imagens"), el("span", "fraco", "JPG, PNG, WEBP (reduzidas a até 2.000 px, sem os dados da câmera)"))
    imagens.append(miniaturas, adicionar)
    const novas = estado.imagens.filter((x) => x.ia).length
    if (novas) imagens.append(el("p", "nota-form", `${novas} imagem${novas > 1 ? "ns" : ""} gerada${novas > 1 ? "s" : ""} com IA, ainda não salva${novas > 1 ? "s" : ""}: vai${novas > 1 ? "o" : ""} para a loja quando você salvar o produto.`))
    else if (!desligada) imagens.append(el("p", "nota-form", "Use IA numa foto para criar uma versão profissional. A original continua no produto."))
    esq.append(imagens)
    dir.append(campoForm("Categoria *", "Canetas", "select"), campoForm("Descrição", "Peça artesanal personalizada.", "textarea"))
    grade.append(esq, dir)
    const rodape = el("footer", "rodape-form")
    rodape.append(botao("Cancelar", "fantasma"), botao("Salvar", "primario", () => avisar("Protótipo: nada é salvo. No painel, a imagem aprovada iria ao Storage só agora, pelo salvamento normal do produto.")))
    janela.append(cab, situacao, grade, rodape)
    painel.append(janela)
  }

  // ---------------------------------------------------------------- o editor

  const fundo = document.getElementById("dialogo")
  let ui = null

  function abrirEditor(img, gatilho) {
    estado.editor = {
      origem: img, gatilho, modo: "estudio", paleta: "offwhite", instrucoes: "", instrucoesAbertas: false, versoes: [], selecionada: null,
      gerando: null, falha: null, visao: matchMedia("(max-width: 760px)").matches ? "alternar" : "lado", mostra: "versao", n: 0,
    }
    montarEditor()
    fundo.hidden = false
    document.body.classList.add("sem-rolagem")
    // O foco vai ao estilo escolhido sem rolar a tela (no celular, a lateral fica embaixo).
    ui.dialogo.querySelector('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true })
  }

  function fecharEditor(forcar = false) {
    const ed = estado.editor
    if (!ed) return
    if (!forcar) {
      if (ed.gerando) return confirmar({
        titulo: "Fechar durante a geração?",
        texto: "A geração continua e conta na cota, mas o resultado se perde.",
        sim: "Fechar mesmo assim", nao: "Continuar esperando", destrutiva: true,
      }, () => fecharEditor(true))
      const soltas = ed.versoes.filter((v) => !v.adicionada && v.src).length
      if (soltas) return confirmar({
        titulo: `Descartar ${soltas === 1 ? "a versão não adicionada" : `as ${soltas} versões não adicionadas`}?`,
        texto: `${soltas === 1 ? "Ela não fica guardada" : "Elas não ficam guardadas"} em lugar nenhum. A cota já usada não volta.`,
        sim: "Descartar e fechar", nao: "Continuar editando", destrutiva: true,
      }, () => fecharEditor(true))
    }
    clearTimeout(ed.gerando?.tempo)
    // No painel, aqui as URLs blob: das versões não adicionadas são liberadas (revokeObjectURL).
    estado.editor = null
    ui = null
    fundo.hidden = true
    fundo.replaceChildren()
    document.body.classList.remove("sem-rolagem")
    desenharFormulario()
    painel.querySelector(".editar-ia")?.focus()
  }

  fundo.addEventListener("mousedown", (e) => { if (e.target === fundo) fecharEditor() })
  document.addEventListener("keydown", (e) => {
    if (!estado.editor || !ui) return
    if (e.key === "Escape") {
      e.preventDefault()
      if (ui.confirmacao) return fecharConfirmacao()
      fecharEditor()
    } else if (e.key === "Tab") {
      // O foco fica dentro do editor (ou da confirmação aberta).
      const raiz = ui.confirmacao ?? ui.dialogo
      const focaveis = [...raiz.querySelectorAll("button, select, input")].filter((x) => !x.disabled && x.tabIndex >= 0 && x.offsetParent !== null)
      if (!focaveis.length) return
      const i = focaveis.indexOf(document.activeElement)
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); focaveis.at(-1).focus() }
      else if (!e.shiftKey && i === focaveis.length - 1) { e.preventDefault(); focaveis[0].focus() }
    }
  })

  function montarEditor() {
    const ed = estado.editor
    fundo.replaceChildren()
    const d = el("div", "editor")
    d.setAttribute("role", "dialog")
    d.setAttribute("aria-modal", "true")
    d.setAttribute("aria-labelledby", "titulo-editor")

    // Cabeçalho: título, a peça e a cota.
    const cab = el("header", "cab-editor")
    const marca = el("span", "marca-ia")
    marca.append(icone("sparkles"))
    const titulos = el("div", "titulos")
    const h = el("h2", null, "Editar foto com IA")
    h.id = "titulo-editor"
    titulos.append(h, el("p", null, estado.produto ? produtoDe(estado.produto.f) : ""))
    const chipCota = el("div", "cota")
    chipCota.setAttribute("aria-live", "polite")
    cab.append(marca, titulos, chipCota, botao(icone("x"), "icone-botao fechar", () => fecharEditor(), "Fechar"))

    // O palco: a original e a versão escolhida.
    const palco = el("section", "palco")
    palco.setAttribute("aria-label", "Comparação")
    const barra = el("div", "barra-palco")
    const visao = el("div", "segmentado")
    visao.setAttribute("role", "group")
    visao.setAttribute("aria-label", "Como comparar")
    const bLado = botao("Lado a lado", null, () => { ed.visao = "lado"; atualizarPalco() })
    const bAlternar = botao("Alternar", null, () => { ed.visao = "alternar"; atualizarPalco() })
    visao.append(bLado, bAlternar)
    const alternar = el("div", "segmentado alternar")
    alternar.setAttribute("role", "group")
    alternar.setAttribute("aria-label", "Mostrar")
    const bMostraOriginal = botao("Original", null, () => { ed.mostra = "original"; atualizarPalco() })
    const bMostraVersao = botao("Versão", null, () => { ed.mostra = "versao"; atualizarPalco() })
    alternar.append(bMostraOriginal, bMostraVersao)
    const zoom = el("div", "zoom")
    barra.append(visao, alternar, zoom)

    const quadros = el("div", "quadros")
    const painelOriginal = el("figure", "quadro-ed")
    const legOriginal = el("figcaption")
    legOriginal.append(el("span", "etiqueta", "Original"), el("span", "fraco", "a fonte de todas as versões"))
    const visorOriginal = el("div", "visor")
    const imgOriginal = el("img")
    imgOriginal.src = ed.origem.src
    imgOriginal.alt = "A foto original"
    imgOriginal.draggable = false
    visorOriginal.append(imgOriginal)
    painelOriginal.append(legOriginal, visorOriginal)
    const painelVersao = el("figure", "quadro-ed")
    const legVersao = el("figcaption")
    const visorVersao = el("div", "visor")
    const imgVersao = el("img")
    imgVersao.alt = ""
    imgVersao.draggable = false
    const sobreVersao = el("div", "sobre")
    const cartaoInstrucoes = el("div", "cartao-instrucoes")
    cartaoInstrucoes.id = "cartao-instrucoes"
    cartaoInstrucoes.hidden = true
    visorVersao.append(imgVersao, sobreVersao)
    painelVersao.append(legVersao, visorVersao)
    quadros.append(painelOriginal, painelVersao)
    visorVersao.append(cartaoInstrucoes)
    for (const tipo of ["pointerdown", "wheel"]) cartaoInstrucoes.addEventListener(tipo, (e) => e.stopPropagation())
    const vista = window.criarVista([imgOriginal, imgVersao])
    for (const [t, f, r] of [["Ajustar", vista.ajustar, "Ajustar à tela"], ["100%", vista.pixelReal, "Ver a 100%"], ["200%", vista.dobro, "Ver a 200%"]]) zoom.append(botao(t, null, f, r))

    // A tira das versões e as ações da escolhida.
    const rodapePalco = el("div", "rodape-palco")
    const tira = el("div", "tira")
    tira.setAttribute("role", "listbox")
    tira.setAttribute("aria-label", "Versões desta sessão")
    tira.setAttribute("aria-orientation", "horizontal")
    const acoes = el("div", "acoes-versao")
    rodapePalco.append(tira, acoes)
    palco.append(barra, quadros, rodapePalco)

    // A lateral: estilo, fundo e gerar.
    const lateral = el("aside", "lateral")
    lateral.setAttribute("aria-label", "Configuração")
    const blocoModo = el("div", "bloco")
    const tituloModo = el("h3", null, "Estilo")
    tituloModo.id = "rotulo-estilo"
    const modos = el("div", "modos")
    modos.setAttribute("role", "radiogroup")
    modos.setAttribute("aria-labelledby", "rotulo-estilo")
    const descricao = el("p", "descricao-modo")
    blocoModo.append(tituloModo, modos, descricao)
    const blocoPaleta = el("div", "bloco paletas")
    const tituloPaleta = el("h3", null, "Fundo")
    tituloPaleta.id = "rotulo-fundo"
    const amostras = el("div", "amostras")
    amostras.setAttribute("role", "radiogroup")
    amostras.setAttribute("aria-labelledby", "rotulo-fundo")
    blocoPaleta.append(tituloPaleta, amostras)
    // Instruções adicionais: recolhidas por padrão; o selo diz quando há texto em uso.
    const blocoInstrucoes = el("div", "bloco instrucoes")
    const bInstrucoes = botao([], "abrir-instrucoes", () => {
      ed.instrucoesAbertas = !ed.instrucoesAbertas
      atualizarInstrucoes()
      if (ed.instrucoesAbertas) ui.campoInstrucoes.focus()
    })
    bInstrucoes.setAttribute("aria-controls", "corpo-instrucoes")
    const corpoInstrucoes = el("div", "corpo-instrucoes")
    corpoInstrucoes.id = "corpo-instrucoes"
    const campoInstrucoes = el("textarea", "campo-instrucoes")
    campoInstrucoes.rows = 3
    campoInstrucoes.setAttribute("aria-label", "Instruções adicionais")
    campoInstrucoes.setAttribute("aria-describedby", "ajuda-instrucoes contador-instrucoes")
    campoInstrucoes.addEventListener("input", () => { ed.instrucoes = campoInstrucoes.value; atualizarConfig() })
    const linhaInstrucoes = el("div", "linha-instrucoes")
    const contador = el("span", "contador-instrucoes")
    contador.id = "contador-instrucoes"
    const bLimpar = botao("Limpar", "fantasma limpar-instrucoes", () => { ed.instrucoes = ""; atualizarConfig(); ui.campoInstrucoes.focus() })
    linhaInstrucoes.append(contador, bLimpar)
    const ajudaInstrucoes = el("p", "ajuda-instrucoes")
    ajudaInstrucoes.id = "ajuda-instrucoes"
    const avisosInstrucoes = el("div", "avisos-instrucoes")
    avisosInstrucoes.setAttribute("aria-live", "polite")
    const notaInstrucoes = el("p", "nota-instrucoes", "Valem para esta sessão e ficam junto de cada versão gerada. Vão à OpenAI com a foto e não são guardadas.")
    corpoInstrucoes.append(campoInstrucoes, linhaInstrucoes, ajudaInstrucoes, avisosInstrucoes, notaInstrucoes)
    blocoInstrucoes.append(bInstrucoes, corpoInstrucoes)
    const blocoGerar = el("div", "bloco gerar-bloco")
    const falha = el("div", "falha")
    falha.setAttribute("role", "alert")
    const bGerar = botao([], "primario gerar", gerar)
    const notaGerar = el("p", "nota-gerar")
    blocoGerar.append(falha, bGerar, notaGerar)
    // A configuração rola; o Gerar fica num rodapé próprio, sempre à vista.
    const config = el("div", "config")
    config.append(blocoModo, blocoPaleta, blocoInstrucoes)
    lateral.append(config, blocoGerar)

    const corpo = el("div", "corpo-editor")
    corpo.append(palco, lateral)
    d.append(cab, corpo)
    fundo.append(d)

    ui = {
      dialogo: d, chipCota, bLado, bAlternar, alternar, bMostraOriginal, bMostraVersao, quadros, painelOriginal, painelVersao,
      legVersao, visorVersao, imgVersao, sobreVersao, vista, tira, acoes, modos, descricao, blocoPaleta, amostras, falha, bGerar, notaGerar,
      bInstrucoes, corpoInstrucoes, campoInstrucoes, contador, bLimpar, ajudaInstrucoes, avisosInstrucoes, cartaoInstrucoes, chaveDosAvisos: null,
      confirmacao: null,
    }
    montarRadios(modos, Object.keys(MODOS), () => ed.modo, (v) => { ed.modo = v; atualizarConfig() }, (m) => {
      const conteudo = el("span", "conteudo-modo")
      const ex = el("span", "exemplo-modo")
      if (exemplos[m]) {
        const im = el("img")
        im.src = exemplos[m]
        im.alt = ""
        ex.append(im)
      } else {
        ex.classList.add("sem")
        ex.append(el("span", null, "sem exemplo"))
      }
      const marca = el("span", "marca-escolha")
      marca.append(icone("check"))
      conteudo.append(ex, el("span", "nome-modo", CURTOS[m] ?? m), marca)
      return conteudo
    }, "cartao-modo", "modo")
    montarRadios(amostras, Object.keys(PALETAS), () => ed.paleta, (v) => { ed.paleta = v; atualizarConfig() }, (p) => {
      const conteudo = el("span", "conteudo-amostra")
      const bola = el("span", "bola")
      bola.style.background = PALETAS[p].cor
      bola.append(icone("check"))
      conteudo.append(bola, el("span", "nome-amostra", PALETAS[p].nome))
      return conteudo
    }, "amostra", "paleta")
    atualizarTudo()
  }

  /** Um grupo de opções no padrão de rádio (cartões inteiros clicáveis, setas para navegar). */
  function montarRadios(grupo, valores, atual, escolher, conteudo, cls, dado) {
    const itens = valores.map((v) => {
      const b = el("button", cls)
      b.type = "button"
      b.setAttribute("role", "radio")
      b.dataset[dado] = v
      b.append(conteudo(v))
      b.addEventListener("click", () => { escolher(v); b.focus() })
      return b
    })
    grupo.addEventListener("keydown", (e) => {
      const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (!passo) return
      e.preventDefault()
      const i = valores.indexOf(atual())
      const v = valores[(i + passo + valores.length) % valores.length]
      escolher(v)
      itens[valores.indexOf(v)].focus()
    })
    grupo.append(...itens)
  }

  function atualizarTudo() {
    atualizarCota()
    atualizarConfig()
    atualizarPalco()
    atualizarVersoes()
  }

  function restantes() { return cota.semCusto ? 0 : Math.max(0, cota.limite - cota.usadas) }
  function atualizarCota() {
    if (!ui) return
    ui.chipCota.replaceChildren()
    const r = restantes()
    ui.chipCota.classList.toggle("baixa", r <= 3)
    const medidor = el("span", "medidor")
    const cheio = el("span")
    cheio.style.width = `${Math.round((r / cota.limite) * 100)}%`
    medidor.append(cheio)
    ui.chipCota.append(medidor, el("span", "longo", r ? `${r} de ${cota.limite} gerações neste mês` : "Cota do mês esgotada"), el("span", "curto", `${r}/${cota.limite}`))
    ui.chipCota.title = cota.semCusto
      ? `Limite de custo do mês atingido, com ${cota.usadas} de ${cota.limite} gerações usadas`
      : `Cota do mês: ${r} de ${cota.limite} gerações restantes`
  }

  function atualizarConfig() {
    const ed = estado.editor
    if (!ui || !ed) return
    for (const b of ui.modos.children) {
      const sel = b.dataset.modo === ed.modo
      b.setAttribute("aria-checked", String(sel))
      b.tabIndex = sel ? 0 : -1
      b.disabled = !!ed.gerando
    }
    ui.descricao.textContent = DESCRICOES[ed.modo] ?? ""
    const comPaleta = !!MODOS[ed.modo]?.paleta
    ui.blocoPaleta.hidden = !comPaleta
    for (const b of ui.amostras.children) {
      const sel = b.dataset.paleta === ed.paleta
      b.setAttribute("aria-checked", String(sel))
      b.tabIndex = sel ? 0 : -1
      b.disabled = !!ed.gerando
    }
    const instrucoes = atualizarInstrucoes()
    // Gerar: o que custa, de onde parte e quanto demora.
    ui.bGerar.replaceChildren()
    const semCota = restantes() === 0
    const cheia = ed.versoes.length >= MAXIMO_DE_VERSOES
    const longas = tamanhoDe(instrucoes) > LIMITE_INSTRUCOES
    if (ed.gerando) ui.bGerar.append(icone("girando", "gira"), "Gerando…")
    else ui.bGerar.append(icone("sparkles"), ed.falha ? "Tentar de novo" : ed.versoes.length ? "Gerar outra versão" : "Gerar versão")
    ui.bGerar.disabled = !!ed.gerando || semCota || cheia || longas
    ui.notaGerar.replaceChildren()
    if (semCota && cota.semCusto) ui.notaGerar.append(el("strong", null, "A cota do mês acabou."), ` O limite de custo foi atingido antes das ${cota.limite} gerações. Renova no dia 1º. As versões já geradas continuam aqui.`)
    else if (semCota) ui.notaGerar.append(el("strong", null, "A cota do mês acabou."), " Renova no dia 1º. As versões já geradas continuam aqui.")
    else if (cheia) ui.notaGerar.append(`Limite de ${MAXIMO_DE_VERSOES} versões por sessão: descarte uma para gerar outra.`)
    else if (longas) ui.notaGerar.append(el("strong", null, `As instruções passam de ${LIMITE_INSTRUCOES} caracteres.`), " Encurte o texto para gerar.")
    else ui.notaGerar.append(el("strong", null, "Usa 1 da cota."), instrucoes ? " Com as instruções adicionais. Sempre a partir da original · cerca de 30 s." : " Sempre a partir da original · cerca de 30 s.")
    ui.falha.replaceChildren()
    ui.falha.hidden = !ed.falha
    if (ed.falha) {
      ui.falha.append(icone("alerta"))
      const t = el("div")
      t.append(el("strong", null, ed.falha.titulo), el("p", null, ed.falha.texto))
      ui.falha.append(t)
    }
    if (ui.rolarAteOAviso) {
      ui.rolarAteOAviso = false
      ui.avisosInstrucoes.lastElementChild?.scrollIntoView({ block: "nearest" })
    }
  }

  /** O bloco das instruções; devolve o texto normalizado (o que iria ao servidor). */
  function atualizarInstrucoes() {
    const ed = estado.editor
    const texto = normalizarInstrucoes(ed.instrucoes)
    const n = tamanhoDe(texto)
    const avisos = avisosDasInstrucoes(texto, ed.modo, MODOS[ed.modo]?.paleta ? ed.paleta : null)
    const aberto = ed.instrucoesAbertas
    ui.bInstrucoes.setAttribute("aria-expanded", String(aberto))
    ui.bInstrucoes.replaceChildren(
      icone("chevron", "seta"), el("span", "titulo-instrucoes", "Instruções adicionais"),
      el("span", `selo-instrucoes${texto ? (avisos.length ? " revisar" : " em-uso") : ""}`, texto ? (avisos.length ? "revisar" : "em uso") : "opcional"),
    )
    ui.corpoInstrucoes.hidden = !aberto
    if (ui.campoInstrucoes.value !== ed.instrucoes) ui.campoInstrucoes.value = ed.instrucoes
    ui.campoInstrucoes.placeholder = AJUDA_INSTRUCOES[ed.modo]?.exemplo ?? ""
    ui.campoInstrucoes.disabled = !!ed.gerando
    ui.campoInstrucoes.setAttribute("aria-invalid", String(n > LIMITE_INSTRUCOES))
    ui.contador.textContent = `${n}/${LIMITE_INSTRUCOES}`
    ui.contador.classList.toggle("passou", n > LIMITE_INSTRUCOES)
    ui.bLimpar.disabled = !!ed.gerando || !ed.instrucoes
    ui.ajudaInstrucoes.textContent = AJUDA_INSTRUCOES[ed.modo]?.ajuda ?? ""
    // Os avisos só são redesenhados quando mudam, para o leitor de tela não repetir a cada tecla.
    const chave = `${ed.modo}:${avisos.map((a) => a.id).join(",")}:${!!ed.gerando}`
    if (ui.chaveDosAvisos !== chave) {
      const antes = ui.avisosInstrucoes.children.length
      ui.chaveDosAvisos = chave
      ui.avisosInstrucoes.replaceChildren()
      for (const a of avisos) {
        const item = el("div", "aviso-instrucoes")
        item.dataset.aviso = a.id
        const t = el("div")
        t.append(el("p", null, a.texto))
        if (a.trocarPara) {
          const b = botao(`Usar ${CURTOS[a.trocarPara]}`, "trocar-estilo", () => { ed.modo = a.trocarPara; atualizarConfig(); ui.campoInstrucoes.focus() })
          b.disabled = !!ed.gerando
          t.append(b)
        }
        item.append(icone("alerta"), t)
        ui.avisosInstrucoes.append(item)
      }
      // A rolagem fica para o fim de atualizarConfig: a nota do Gerar ainda pode mudar de altura.
      ui.rolarAteOAviso = aberto && avisos.length > antes
    }
    return texto
  }

  const versaoSelecionada = () => estado.editor?.versoes.find((v) => v.id === estado.editor.selecionada) ?? null

  function atualizarPalco() {
    const ed = estado.editor
    if (!ui || !ed) return
    const v = versaoSelecionada()
    const lado = ed.visao === "lado"
    ui.bLado.setAttribute("aria-pressed", String(lado))
    ui.bAlternar.setAttribute("aria-pressed", String(!lado))
    ui.alternar.hidden = lado
    // Alternando sem nenhuma versão (nem uma em geração), a original aparece.
    const mostraOriginal = ed.mostra === "original" || (!v && !ed.gerando)
    ui.bMostraOriginal.setAttribute("aria-pressed", String(mostraOriginal))
    ui.bMostraVersao.setAttribute("aria-pressed", String(!mostraOriginal))
    ui.bMostraVersao.disabled = !v && !ed.gerando
    ui.quadros.classList.toggle("so-um", !lado)
    ui.painelOriginal.hidden = !lado && !mostraOriginal
    ui.painelVersao.hidden = !lado && mostraOriginal
    // A legenda e o conteúdo da versão.
    ui.legVersao.replaceChildren()
    ui.sobreVersao.replaceChildren()
    ui.sobreVersao.hidden = true
    ui.imgVersao.hidden = true
    ui.visorVersao.style.background = ""
    ui.cartaoInstrucoes.hidden = true
    if (ed.gerando && (!v || ed.selecionada === "gerando")) {
      ui.legVersao.append(el("span", "etiqueta", `Versão ${ed.n + 1}`), el("span", "fraco", nomeDoEstilo(ed.gerando.modo, ed.gerando.paleta)))
      if (ed.gerando.instrucoes) ui.legVersao.append(el("span", "fraco", "· com instruções"))
      const g = el("div", "estado-gerando")
      g.setAttribute("role", "status")
      g.append(icone("girando", "gira grande"), el("p", "forte", "Gerando a versão…"), el("p", "fraco", "Cerca de 30 segundos; pode chegar a 2 minutos."))
      ui.sobreVersao.append(g)
      ui.sobreVersao.hidden = false
    } else if (v) {
      ui.legVersao.append(el("span", "etiqueta", `Versão ${v.n}`), el("span", "fraco", nomeDoEstilo(v.modo, v.paleta)))
      if (v.instrucoes) {
        const aberto = ed.instrucoesDaVersao === v.id
        const chip = botao([icone("chevron", "seta"), "com instruções"], "chip-instrucoes", () => {
          ed.instrucoesDaVersao = aberto ? null : v.id
          atualizarPalco()
          if (!aberto) ui.cartaoInstrucoes.querySelector("button")?.focus()
        })
        chip.setAttribute("aria-expanded", String(aberto))
        chip.setAttribute("aria-controls", "cartao-instrucoes")
        ui.legVersao.append(chip)
        if (aberto) {
          const fechar = botao(icone("x"), "icone-botao fechar-cartao", () => { ed.instrucoesDaVersao = null; atualizarPalco() }, "Fechar as instruções")
          const usar = botao("Usar no campo", "fantasma usar-instrucoes", () => {
            ed.instrucoes = v.instrucoes
            ed.instrucoesAbertas = true
            atualizarConfig()
            ui.campoInstrucoes.focus()
          })
          usar.disabled = !!ed.gerando
          const topo = el("div", "topo-cartao")
          topo.append(el("strong", null, "Instruções desta versão"), fechar)
          ui.cartaoInstrucoes.replaceChildren(topo, el("p", "texto-instrucoes", `“${v.instrucoes}”`),
            el("p", "fraco", "No protótipo, a imagem não reflete as instruções: os exemplos são da prova, gerados sem elas."), usar)
          ui.cartaoInstrucoes.hidden = false
        }
      }
      if (v.adicionada) {
        const ok = el("span", "selo-ok")
        ok.append(icone("feito"), "No produto")
        ui.legVersao.append(ok)
      }
      if (v.src) {
        ui.imgVersao.hidden = false
        if (ui.imgVersao.getAttribute("src") !== v.src) ui.imgVersao.src = v.src
        ui.imgVersao.alt = `Versão ${v.n}: ${nomeDoEstilo(v.modo, v.paleta)}`
      } else {
        if (v.paleta) ui.visorVersao.style.background = PALETAS[v.paleta]?.cor ?? ""
        const s = el("div", "estado-vazio")
        s.append(el("p", "forte", "Sem exemplo real desta combinação"), el("p", "fraco", "No protótipo, só as combinações geradas na prova de conceito têm imagem."))
        ui.sobreVersao.append(s)
        ui.sobreVersao.hidden = false
      }
    } else {
      ui.legVersao.append(el("span", "etiqueta", "Versão"), el("span", "fraco", "ainda nenhuma"))
      const s = el("div", "estado-vazio")
      const m = el("span", "marca-ia grande")
      m.append(icone("sparkles"))
      s.append(m, el("p", "forte", "Escolha o estilo e gere a primeira versão"), el("p", "fraco", "Ela aparece aqui, ao lado da original, para comparar."))
      ui.sobreVersao.append(s)
      ui.sobreVersao.hidden = false
    }
    requestAnimationFrame(() => ui?.vista.aplicar())
  }

  function atualizarVersoes() {
    const ed = estado.editor
    if (!ui || !ed) return
    ui.tira.replaceChildren()
    for (const v of ed.versoes) {
      const b = el("button", "versao")
      b.type = "button"
      b.setAttribute("role", "option")
      b.dataset.versao = String(v.id)
      b.setAttribute("aria-selected", String(v.id === ed.selecionada))
      b.setAttribute("aria-label", `Versão ${v.n}: ${nomeDoEstilo(v.modo, v.paleta)}${v.instrucoes ? ", com instruções" : ""}${v.adicionada ? ", no produto" : ""}`)
      const q = el("span", "mini")
      if (v.src) {
        const im = el("img")
        im.src = v.src
        im.alt = ""
        q.append(im)
      } else {
        q.classList.add("sem")
        if (v.paleta) q.style.background = PALETAS[v.paleta]?.cor ?? ""
      }
      if (v.adicionada) {
        const ok = el("span", "mini-ok")
        ok.append(icone("check"))
        q.append(ok)
      }
      b.append(q, el("span", "n", `V${v.n}`))
      b.addEventListener("click", () => { ed.selecionada = v.id; ed.mostra = "versao"; atualizarPalco(); atualizarVersoes(); ui.tira.querySelector(`[data-versao="${v.id}"]`)?.focus() })
      ui.tira.append(b)
    }
    if (ed.gerando) {
      const g = el("div", "versao gerando-mini")
      g.setAttribute("aria-hidden", "true")
      const q = el("span", "mini")
      q.append(icone("girando", "gira"))
      g.append(q, el("span", "n", `V${ed.n + 1}`))
      ui.tira.append(g)
    }
    if (!ed.versoes.length && !ed.gerando) ui.tira.append(el("p", "tira-vazia", "As versões desta sessão aparecem aqui."))

    // As ações da versão escolhida: conferir, descartar e adicionar ao produto.
    ui.acoes.replaceChildren()
    const v = versaoSelecionada()
    if (!v) return
    if (v.adicionada) {
      const ok = el("p", "ja-adicionada")
      ok.append(icone("feito"), "Adicionada ao formulário. Vai para a loja quando você salvar o produto.")
      ui.acoes.append(ok)
      return
    }
    const marca = el("label", "conferi")
    const cb = el("input")
    cb.type = "checkbox"
    cb.className = "conferi"
    cb.checked = v.conferida
    cb.disabled = !v.src
    marca.append(cb, el("span", null, "Conferi a 100%: formato, cores, textos, transparências e acessórios estão fiéis à peça."))
    const bDescartar = botao([icone("trash"), "Descartar"], "fantasma descartar", () => descartar(v))
    const bAdicionar = botao([icone("check"), "Adicionar ao produto"], "primario adicionar-versao", () => adicionar(v))
    bAdicionar.disabled = !v.conferida || !v.src
    if (!v.src) bAdicionar.title = "No protótipo, só as combinações com exemplo real podem ser adicionadas."
    cb.addEventListener("change", () => { v.conferida = cb.checked; bAdicionar.disabled = !cb.checked })
    const botoes = el("div", "botoes-versao")
    botoes.append(bDescartar, bAdicionar)
    ui.acoes.append(marca, botoes)
  }

  function gerar() {
    const ed = estado.editor
    if (!ed || ed.gerando || restantes() === 0) return
    const instrucoes = normalizarInstrucoes(ed.instrucoes)
    if (tamanhoDe(instrucoes) > LIMITE_INSTRUCOES) return
    const s = simular.value
    ed.falha = null
    ed.gerando = { modo: ed.modo, paleta: MODOS[ed.modo]?.paleta ? ed.paleta : null, instrucoes }
    ed.selecionada = "gerando"
    ed.mostra = "versao"
    atualizarTudo()
    // No celular, "Gerar" fica embaixo: a tela sobe até a comparação, onde a versão aparece.
    if (matchMedia("(max-width: 760px)").matches) ui.quadros.scrollIntoView({ block: "start", behavior: "smooth" })
    ed.gerando.tempo = setTimeout(() => {
      const g = ed.gerando
      ed.gerando = null
      cota.usadas += 1
      if (s === "recusa") {
        ed.falha = g.instrucoes
          ? { titulo: "A OpenAI recusou o pedido", texto: "Nenhuma imagem foi gerada. A tentativa conta na cota, porque pode ter sido cobrada. Se a recusa veio das instruções adicionais, reformule ou apague o texto antes de tentar de novo." }
          : { titulo: "A OpenAI recusou esta foto", texto: "Nenhuma imagem foi gerada. A tentativa conta na cota, porque pode ter sido cobrada." }
      } else if (s === "incerta") {
        ed.falha = { titulo: "Sem resposta da OpenAI", texto: "A geração pode ter sido feita e cobrada, mas o resultado não chegou. Conta na cota; tente de novo em instantes." }
      } else {
        ed.n += 1
        const src = estado.produto?.reais[`${g.modo}:${g.paleta ?? ""}`] ?? null
        const v = { id: `v${ed.n}`, n: ed.n, modo: g.modo, paleta: g.paleta, instrucoes: g.instrucoes, src, conferida: false, adicionada: false }
        ed.versoes.push(v)
        ed.selecionada = v.id
      }
      if (ed.selecionada === "gerando") ed.selecionada = ed.versoes.at(-1)?.id ?? null
      if (estado.editor === ed) atualizarTudo()
    }, ESPERA_MS)
  }

  function descartar(v) {
    const ed = estado.editor
    const i = ed.versoes.indexOf(v)
    ed.versoes.splice(i, 1)
    ed.selecionada = (ed.versoes[i] ?? ed.versoes[i - 1])?.id ?? null
    atualizarTudo()
    avisar(`Versão ${v.n} descartada.`, "Desfazer", () => {
      if (estado.editor !== ed) return
      ed.versoes.splice(Math.min(i, ed.versoes.length), 0, v)
      ed.selecionada = v.id
      atualizarTudo()
    })
  }

  function adicionar(v) {
    const ed = estado.editor
    v.adicionada = true
    // Entra logo depois da original (e das versões dela já adicionadas); a capa não muda.
    const ultima = estado.imagens.findLastIndex((x) => x === ed.origem || x.origem === ed.origem.id)
    estado.imagens.splice(ultima + 1, 0, { id: proximoId++, src: v.src, ia: true, origem: ed.origem.id })
    desenharFormulario()
    atualizarTudo()
    avisar("Versão adicionada ao formulário, ao lado da original. Ela só vai para a loja quando você salvar o produto.")
  }

  // ---------------------------------------------------------------- confirmação

  function confirmar({ titulo, texto, sim, nao, destrutiva }, aoConfirmar) {
    fecharConfirmacao()
    const camada = el("div", "camada-confirmacao")
    const c = el("div", "confirmacao")
    c.setAttribute("role", "alertdialog")
    c.setAttribute("aria-modal", "true")
    c.setAttribute("aria-labelledby", "titulo-confirmacao")
    const h = el("h3", null, titulo)
    h.id = "titulo-confirmacao"
    const botoes = el("div", "botoes-confirmacao")
    const bNao = botao(nao, "fantasma confirmar-nao", fecharConfirmacao)
    const bSim = botao(sim, `${destrutiva ? "perigo" : "primario"} confirmar-sim`, () => { fecharConfirmacao(); aoConfirmar() })
    botoes.append(bNao, bSim)
    c.append(h, el("p", null, texto), botoes)
    camada.append(c)
    ui.dialogo.append(camada)
    ui.confirmacao = c
    bNao.focus()
  }
  function fecharConfirmacao() {
    if (!ui?.confirmacao) return
    ui.confirmacao.parentElement.remove()
    ui.confirmacao = null
    ui.bGerar?.focus()
  }

  // ---------------------------------------------------------------- aviso rápido

  const aviso = document.getElementById("aviso-rapido")
  let tempoDoAviso = null
  function avisar(texto, acao, aoAgir) {
    aviso.replaceChildren(el("span", null, texto))
    if (acao) {
      aviso.append(botao(acao, "desfazer", () => { aviso.hidden = true; clearTimeout(tempoDoAviso); aoAgir() }))
    }
    aviso.hidden = false
    clearTimeout(tempoDoAviso)
    tempoDoAviso = setTimeout(() => { aviso.hidden = true }, acao ? 7000 : 5000)
  }

  desenharFormulario()
})()
