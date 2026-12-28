// Protótipo local da edição com IA no formulário do produto (2026-12-28), para alinhar a
// experiência antes da integração: só a interface, sem IA, sem rede e sem gravar nada.
// A "geração" espera um pouco e mostra o resultado real da prova de conceito quando ele
// existe (o modo Estúdio com o fundo off-white, que é o validado); nos outros modos e
// paletas, um quadro de "sem exemplo real". As falhas podem ser simuladas pela faixa do
// topo. A cota é ilustrativa. Os dados vêm do próprio prototipo.html (montado por
// scripts/poc-imagens-ia.mjs, com a galeria). Todo texto entra por textContent.
;(function () {
  const dados = JSON.parse(document.getElementById("dados").textContent)
  const ESPERA_MS = new URLSearchParams(location.search).has("rapido") ? 60 : 2500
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

  // Os modos e as paletas propostos (docs/PROPOSTA-FERRAMENTAS-IA.md, seção 5). As cores
  // são só as amostras da tela: orientam a composição, sem prometer a cor exata.
  const MODOS = [
    { id: "melhorar", nome: "Melhorar a original", descricao: "Mantém o cenário da foto e melhora a luz, as cores, a nitidez e o enquadramento.", paleta: false },
    { id: "estudio", nome: "Fotografia de estúdio", descricao: "Troca o fundo por um estúdio liso, com luz difusa e sombra natural.", paleta: true },
    { id: "decorativo", nome: "Cenário decorativo", descricao: "Compõe um cenário com poucos elementos decorativos, discretos e fora de foco.", paleta: true },
  ]
  const PALETAS = [
    { id: "offwhite", nome: "Off-white quente", cor: "#f1e9df" },
    { id: "branco", nome: "Branco neutro", cor: "#f7f7f5" },
    { id: "rosa", nome: "Rosa suave", cor: "#f3deda" },
    { id: "lavanda", nome: "Lavanda", cor: "#e6e0f0" },
  ]
  const FALHAS = {
    cota: { titulo: "A cota do mês acabou", texto: "Já foram usadas as 40 gerações deste mês. Ela renova no dia 1º. Nada foi enviado nem cobrado.", repetir: false },
    recusa: { titulo: "A OpenAI recusou esta foto", texto: "O filtro do provedor não aceitou o pedido, e nenhuma imagem foi gerada. A tentativa conta na cota, porque pode ter sido cobrada.", repetir: true },
    incerta: { titulo: "Sem resposta da OpenAI", texto: "A geração pode ter sido feita e cobrada, mas o resultado não chegou. Ela conta na cota. Tente de novo daqui a pouco.", repetir: true },
  }

  const exemplo = dados.fotos
    .map((f) => ({ f, c: f.chamadas.find((c) => c.variante === "padrao" && c.resultado) }))
    .find((x) => x.c)
  const nomeDoProduto = exemplo ? exemplo.f.rotulo.replace(/,\s*foto\s*\d+$/i, "") : "Produto de exemplo"
  const cota = { usadas: 4, limite: 40 }
  const imagens = exemplo ? [{ src: exemplo.f.enviada.arquivo, ia: false }] : []
  const estado = { aberta: false, modo: "estudio", paleta: "offwhite", etapa: "escolha", falha: null, fechando: false, conferido: false, origem: null }
  let espera = null

  // ---------------------------------------------------------------- faixa do topo

  const faixa = document.getElementById("faixa")
  faixa.append(el("strong", null, "Protótipo local, sem IA: "),
    "nada é enviado nem gravado. Só o modo Estúdio com o fundo off-white tem um exemplo real (o resultado da prova de conceito). A cota é ilustrativa. ")
  const rotuloSimular = el("label", "simular", "Simular: ")
  const simular = el("select")
  simular.id = "simular"
  for (const [v, t] of [["sucesso", "geração concluída"], ["cota", "cota esgotada"], ["recusa", "recusa do provedor"], ["incerta", "sem resposta"], ["desligada", "ferramenta desligada"]]) {
    const o = el("option", null, t)
    o.value = v
    simular.append(o)
  }
  simular.addEventListener("change", desenharFormulario)
  rotuloSimular.append(simular)
  faixa.append(rotuloSimular)

  // ---------------------------------------------------------------- o formulário

  const painel = document.getElementById("painel")
  function desenharFormulario() {
    painel.replaceChildren()
    painel.append(el("h1", null, "Editar produto"))
    const cartao = el("div", "cartao-form")
    cartao.append(el("p", "rotulo", "Nome do produto"), el("div", "campo", nomeDoProduto))
    const rot = el("p", "rotulo", "Imagens do Produto ")
    rot.append(el("span", "fraco", "— primeira imagem é a capa"))
    cartao.append(rot)
    const grade = el("div", "miniaturas")
    const desligada = simular.value === "desligada"
    imagens.forEach((img, i) => {
      const m = el("div", "miniatura")
      const im = el("img")
      im.src = img.src
      im.alt = `Imagem ${i + 1}`
      m.append(im)
      if (i === 0) m.append(el("span", "capa", "★ Capa"))
      if (img.ia) {
        m.append(el("span", "selo-ia", "IA · ainda não salva"))
      } else {
        const b = botao("✦ Editar com IA", "editar-ia", () => abrir(img))
        if (desligada) {
          b.disabled = true
          b.title = "A edição com IA está desligada neste ambiente."
        }
        m.append(b)
      }
      grade.append(m)
    })
    cartao.append(grade)
    if (desligada) cartao.append(el("p", "nota", "A edição com IA está desligada: o botão aparece, mas não age. Ela só liga com a configuração explícita no servidor."))
    if (!exemplo) cartao.append(el("p", "nota", "Sem resultado na prova de conceito: o protótipo não tem foto para mostrar."))
    cartao.append(el("div", "adicionar", "+ Adicionar mais imagens"))
    const salvar = botao("Salvar", "primario", () => avisar("Protótipo: nada é salvo. No painel, a imagem aprovada iria ao Storage só agora, pelo salvamento normal do produto."))
    cartao.append(el("div", "acoes-form"))
    cartao.lastChild.append(salvar)
    painel.append(cartao)
  }

  // ---------------------------------------------------------------- o diálogo

  const fundo = document.getElementById("dialogo")
  fundo.addEventListener("click", (e) => { if (e.target === fundo && estado.etapa !== "gerando") fechar() })
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && estado.aberta && estado.etapa !== "gerando") fechar() })

  function abrir(img) {
    Object.assign(estado, { aberta: true, etapa: "escolha", falha: null, fechando: false, conferido: false, origem: img })
    fundo.hidden = false
    desenharDialogo()
    fundo.querySelector("input:checked")?.focus()
  }
  function fechar() {
    clearTimeout(espera)
    estado.aberta = false
    fundo.hidden = true
    fundo.replaceChildren()
  }

  const modoAtual = () => MODOS.find((m) => m.id === estado.modo)
  const paletaAtual = () => PALETAS.find((p) => p.id === estado.paleta)
  const temExemplo = () => !!exemplo && estado.modo === "estudio" && estado.paleta === "offwhite"

  function gerar() {
    const s = simular.value
    if (s === "cota") {
      Object.assign(estado, { etapa: "erro", falha: FALHAS.cota })
      return desenharDialogo()
    }
    Object.assign(estado, { etapa: "gerando", fechando: false, conferido: false })
    desenharDialogo()
    espera = setTimeout(() => {
      cota.usadas += 1
      if (s === "recusa" || s === "incerta") Object.assign(estado, { etapa: "erro", falha: FALHAS[s] })
      else estado.etapa = "resultado"
      desenharDialogo()
    }, ESPERA_MS)
  }

  function quadroDeImagem(src, alt) {
    const v = el("div", "visor")
    const img = el("img")
    img.src = src
    img.alt = alt
    img.draggable = false
    v.append(img)
    return { v, img }
  }

  function desenharDialogo() {
    fundo.replaceChildren()
    const d = el("div", "dialogo")
    d.setAttribute("role", "dialog")
    d.setAttribute("aria-modal", "true")
    d.setAttribute("aria-labelledby", "titulo-dialogo")
    const cab = el("header", "cab-dialogo")
    const tit = el("h2", null, "Editar fotografia com IA")
    tit.id = "titulo-dialogo"
    const fechar_ = botao("×", "fechar", () => {
      if (estado.etapa === "gerando") { estado.fechando = true; desenharDialogo() } else fechar()
    })
    fechar_.setAttribute("aria-label", "Fechar")
    cab.append(tit, el("span", "cota", `Cota do mês: ${cota.usadas} de ${cota.limite} gerações`), fechar_)
    const corpo = el("div", "corpo")
    const rodape = el("footer", "rodape")
    d.append(cab, corpo, rodape)

    if (estado.etapa === "escolha") {
      const grade = el("div", "escolha")
      const orig = el("figure", "original")
      orig.append(el("figcaption", null, "A foto escolhida"))
      const { v } = quadroDeImagem(estado.origem.src, "A foto escolhida")
      v.classList.add("contida")
      orig.append(v)
      const form = el("div", "opcoes")
      const fsModo = el("fieldset", "modos")
      fsModo.append(el("legend", null, "1. Modo"))
      for (const m of MODOS) {
        const l = el("label", "cartao-modo")
        const r = el("input")
        r.type = "radio"
        r.name = "modo"
        r.value = m.id
        r.checked = m.id === estado.modo
        r.addEventListener("change", () => { estado.modo = m.id; desenharDialogo(); fundo.querySelector('input[name="modo"]:checked')?.focus() })
        const ex = el("span", "exemplo")
        if (m.id === "estudio" && exemplo) {
          const im = el("img")
          im.src = exemplo.c.resultado
          im.alt = ""
          ex.append(im)
        } else {
          ex.classList.add("sem")
          ex.append(el("span", null, "exemplo depois da avaliação"))
        }
        const txt = el("span", "texto")
        txt.append(el("strong", null, m.nome), el("span", null, m.descricao))
        l.append(r, ex, txt)
        fsModo.append(l)
      }
      form.append(fsModo)
      const fsPaleta = el("fieldset", "paletas")
      fsPaleta.append(el("legend", null, "2. Fundo e paleta"))
      if (modoAtual().paleta) {
        const linha = el("div", "amostras")
        for (const p of PALETAS) {
          const l = el("label", "amostra")
          const r = el("input")
          r.type = "radio"
          r.name = "paleta"
          r.value = p.id
          r.checked = p.id === estado.paleta
          r.addEventListener("change", () => { estado.paleta = p.id })
          const bola = el("span", "bola")
          bola.style.background = p.cor
          l.append(r, bola, el("span", null, p.nome))
          linha.append(l)
        }
        fsPaleta.append(linha, el("p", "fraco", "As cores orientam a composição; não são uma reprodução exata."))
      } else {
        fsPaleta.append(el("p", "fraco", "O modo Melhorar mantém o cenário da foto: não há escolha de fundo."))
      }
      form.append(fsPaleta)
      form.append(el("p", "ajuda", "Formato quadrado, como a loja mostra. Leva cerca de 30 segundos. Cada geração conta 1 na cota, mesmo se for descartada."))
      grade.append(orig, form)
      corpo.append(grade)
      rodape.append(botao("Cancelar", null, fechar), botao("Gerar imagem", "primario gerar", gerar))
    } else if (estado.etapa === "gerando") {
      const g = el("div", "gerando")
      g.setAttribute("role", "status")
      g.append(el("span", "giro"), el("p", "forte", "Gerando a imagem…"),
        el("p", "fraco", `${modoAtual().nome}${modoAtual().paleta ? ` · ${paletaAtual().nome}` : ""}. Costuma levar uns 30 segundos; pode chegar a 2 minutos.`))
      if (estado.fechando) {
        const c = el("div", "confirmar")
        c.append(el("p", null, "Se fechar agora, a geração continua e conta na cota, mas o resultado se perde."),
          botao("Continuar esperando", null, () => { estado.fechando = false; desenharDialogo() }),
          botao("Fechar mesmo assim", "perigo", fechar))
        g.append(c)
      }
      corpo.append(g)
    } else if (estado.etapa === "resultado") {
      const comp = el("div", "comparar")
      const a = el("figure")
      a.append(el("figcaption", null, "Original"))
      const o = quadroDeImagem(estado.origem.src, "Original")
      a.append(o.v)
      const b = el("figure")
      b.append(el("figcaption", null, `Resultado · ${modoAtual().nome}${modoAtual().paleta ? ` · ${paletaAtual().nome}` : ""}`))
      let r = null
      if (temExemplo()) {
        r = quadroDeImagem(exemplo.c.resultado, "Resultado")
        b.append(r.v)
      } else {
        const vazio = el("div", "visor sem-exemplo")
        if (modoAtual().paleta) vazio.style.background = paletaAtual().cor
        vazio.append(el("p", null, "Sem exemplo real deste modo e paleta: a avaliação complementar vai trazer um."))
        b.append(vazio)
      }
      comp.append(a, b)
      const vista = window.criarVista(r ? [o.img, r.img] : [o.img])
      const zoom = el("div", "zoom")
      for (const [t, f] of [["Ajustar", vista.ajustar], ["100%", vista.pixelReal], ["200%", vista.dobro]]) zoom.append(botao(t, null, f))
      const conf = el("div", "conferir-ia")
      conf.append(el("p", "forte", "Antes de usar, confira a 100%, comparando com a original:"))
      const ul = el("ul")
      for (const t of ["formato e proporções", "cores e materiais", "textos, nomes e desenhos", "glitter, transparências e reflexos", "correntes, pompons e acessórios", "nada a mais, nada a menos"]) ul.append(el("li", null, t))
      const marca = el("label", "marca")
      const cb = el("input")
      cb.type = "checkbox"
      cb.checked = estado.conferido
      cb.disabled = !temExemplo()
      marca.append(cb, " Conferi: a peça está fiel ao produto.")
      conf.append(ul, marca)
      corpo.append(zoom, comp, conf)
      const usar = botao("Usar esta imagem", "primario usar", () => {
        imagens.push({ src: exemplo.c.resultado, ia: true })
        fechar()
        desenharFormulario()
        avisar("Imagem adicionada ao formulário, ao lado da original. Ela só vai para a loja quando você salvar o produto.")
      })
      usar.disabled = !estado.conferido || !temExemplo()
      cb.addEventListener("change", () => { estado.conferido = cb.checked; usar.disabled = !cb.checked })
      if (!temExemplo()) rodape.append(el("span", "fraco", "No protótipo, só o exemplo real pode ser usado."))
      rodape.append(botao("Descartar", null, fechar), botao("Gerar outra", "outra", () => { estado.etapa = "escolha"; desenharDialogo() }), usar)
    } else {
      const f = el("div", "falha")
      f.setAttribute("role", "alert")
      f.append(el("p", "forte", estado.falha.titulo), el("p", null, estado.falha.texto))
      corpo.append(f)
      rodape.append(botao("Voltar", null, () => { estado.etapa = "escolha"; desenharDialogo() }))
      if (estado.falha.repetir) rodape.append(botao("Tentar de novo", "primario", gerar))
    }
    fundo.append(d)
  }

  // ---------------------------------------------------------------- aviso rápido

  const aviso = document.getElementById("aviso-rapido")
  let tempoDoAviso = null
  function avisar(texto) {
    aviso.textContent = texto
    aviso.hidden = false
    clearTimeout(tempoDoAviso)
    tempoDoAviso = setTimeout(() => { aviso.hidden = true }, 6000)
  }

  desenharFormulario()
})()
