// Casos compartilhados da validação da configuração de personalização (bloco F).
// Rodam no validador do app (tests/unit/personalizacao-configuracao.test.ts) e na
// função do banco (tests/compat/personalizacao-paridade.mjs): os dois têm de dar
// exatamente os códigos esperados.

/** Biblioteca de teste: id → tipo (o teste de paridade cria estas opções no banco local). */
export const BIBLIOTECA = {
  cor1: { id: "f0000000-0000-4000-8000-000000000c01", type: "color" },
  cor2: { id: "f0000000-0000-4000-8000-000000000c02", type: "color" },
  glitter: { id: "f0000000-0000-4000-8000-000000000a01", type: "glitter" },
  tassel: { id: "f0000000-0000-4000-8000-000000000b01", type: "tassel_color" },
  extra: { id: "f0000000-0000-4000-8000-000000000e01", type: "extra" },
  material: { id: "f0000000-0000-4000-8000-000000000d01", type: "material" },
  envio: { id: "f0000000-0000-4000-8000-000000000f01", type: "shipping" },
  embalagem: { id: "f0000000-0000-4000-8000-000000000f02", type: "packaging" },
}
export const TIPOS = new Map(Object.values(BIBLIOTECA).map((o) => [o.id, o.type]))

const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`
export const ID = { cores: id(1), glitter: id(2), tassel: id(3), nome: id(4), adicionais: id(5), lista: id(6), e1: id(7), e2: id(8), frase: id(9) }

export const padrao = () => ({
  formato: 1,
  versao: 1,
  campos: [
    { id: ID.cores, tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true, legado: "cores" },
    { id: ID.glitter, tipo: "escolha", rotulo: "Glitter", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true, legado: "glitter" },
    { id: ID.tassel, tipo: "escolha", rotulo: "Cor do tassel", origem: { biblioteca: "tassel_color" }, min: 0, max: 1, ativo: true,
      legado: "cor_tassel", condicao: { campo: ID.glitter, operador: "preenchido" } },
    { id: ID.nome, tipo: "texto", rotulo: "Nome personalizado", obrigatorio: false, limite: 15, preco: 2, ativo: true, legado: "nome" },
    { id: ID.adicionais, tipo: "escolha", rotulo: "Adicionais", origem: { biblioteca: "extra" }, min: 0, max: null, ativo: true, legado: "adicionais" },
  ],
})

/** Configuração mais rica: lista com material, preço próprio, condições de campo e de escolha. */
export const rica = () => {
  const d = padrao()
  d.campos.push(
    { id: ID.lista, tipo: "escolha", rotulo: "Profissão", min: 1, max: 1, ativo: true, ajuda: "Escolha uma",
      origem: { lista: [
        { id: ID.e1, rotulo: "Professora", preco: 0, ativo: true },
        { id: ID.e2, material: BIBLIOTECA.material.id, preco: 5.5, ativo: true,
          condicao: { campo: ID.adicionais, operador: "inclui", escolhas: [BIBLIOTECA.extra.id] } },
      ] } },
    { id: ID.frase, tipo: "texto", rotulo: "Frase", obrigatorio: true, limite: 40, preco: 0.29, ativo: false,
      condicao: { campo: ID.lista, operador: "nao_inclui", escolhas: [ID.e1] } },
  )
  return d
}

const com = (doc, f) => {
  const d = structuredClone(doc)
  f(d)
  return d
}
const C = (i) => (d) => d.campos[i]

/** [nome, documento, códigos esperados (qualquer ordem)] */
export const CASOS = [
  ["padrão (a configuração inicial)", padrao(), []],
  ["rica: lista, material, preço com 2 casas, condições", rica(), []],

  ["não é objeto", "x", ["documento"]],
  ["vetor no lugar do documento", [], ["documento"]],
  ["chave desconhecida no documento", com(padrao(), (d) => (d.extra = 1)), ["documento"]],
  ["sem campos", com(padrao(), (d) => delete d.campos), ["documento"]],
  ["campos não é lista", com(padrao(), (d) => (d.campos = {})), ["documento"]],
  ["formato 2", com(padrao(), (d) => (d.formato = 2)), ["formato"]],
  ["formato como texto", com(padrao(), (d) => (d.formato = "1")), ["formato"]],
  ["versão 0", com(padrao(), (d) => (d.versao = 0)), ["versao"]],
  ["versão fracionária", com(padrao(), (d) => (d.versao = 1.5)), ["versao"]],
  ["31 campos", com(padrao(), (d) => (d.campos = Array.from({ length: 31 }, (_, i) =>
    ({ id: id(100 + i), tipo: "texto", rotulo: `C${i}`, obrigatorio: false, limite: 5, preco: 0, ativo: true })))), ["campos_demais"]],
  ["documento grande demais", com(padrao(), (d) => (d.campos = Array.from({ length: 30 }, (_, i) =>
    ({ id: id(200 + i), tipo: "escolha", rotulo: "R".repeat(60), ajuda: "A".repeat(200), min: 0, max: null, ativo: true,
      origem: { lista: Array.from({ length: 30 }, (_, j) => ({ id: id(1000 + i * 100 + j), rotulo: "E".repeat(60), preco: 1, ativo: true })) } })))), ["tamanho"]],

  ["campo não é objeto", com(padrao(), (d) => (d.campos[0] = 7)), ["campo@0"]],
  ["tipo inválido", com(padrao(), (d) => (C(3)(d).tipo = "data")), ["tipo@3", "campo@3", "legado@3"]],
  ["chave desconhecida no campo", com(padrao(), (d) => (C(0)(d).cor = "x")), ["campo@0"]],
  ["chave de texto em campo de escolha", com(padrao(), (d) => (C(0)(d).limite = 5)), ["campo@0"]],
  ["id inválido", com(padrao(), (d) => (C(1)(d).id = "abc")), ["id@1", "condicao_campo@2"]],
  ["id em maiúsculas", com(padrao(), (d) => (C(4)(d).id = C(4)(d).id.toUpperCase())), ["id@4"]],
  ["rótulo só com espaços", com(padrao(), (d) => (C(0)(d).rotulo = "   ")), ["rotulo@0"]],
  ["rótulo com quebra de linha", com(padrao(), (d) => (C(0)(d).rotulo = "Co\nres")), ["rotulo@0"]],
  ["rótulo com tabulação", com(padrao(), (d) => (C(0)(d).rotulo = "Co\tres")), ["rotulo@0"]],
  ["rótulo com separador de linha Unicode", com(padrao(), (d) => (C(0)(d).rotulo = "Co\u2028res")), ["rotulo@0"]],
  ["rótulo com 61 caracteres", com(padrao(), (d) => (C(0)(d).rotulo = "x".repeat(61))), ["rotulo@0"]],
  ["rótulo com 60 caracteres acentuados", com(padrao(), (d) => (C(0)(d).rotulo = "é".repeat(60))), []],
  ["rótulo com emoji conta como 1", com(padrao(), (d) => (C(0)(d).rotulo = "🎨".repeat(60))), []],
  ["rótulo ausente", com(padrao(), (d) => delete C(0)(d).rotulo), ["rotulo@0"]],
  ["ajuda com 201", com(rica(), (d) => (C(5)(d).ajuda = "a".repeat(201))), ["ajuda@5"]],
  ["ajuda vazia vale", com(rica(), (d) => (C(5)(d).ajuda = "")), []],
  ["ativo ausente", com(padrao(), (d) => delete C(2)(d).ativo), ["ativo@2"]],
  ["ativo como texto", com(padrao(), (d) => (C(2)(d).ativo = "sim")), ["ativo@2"]],

  ["legado desconhecido", com(padrao(), (d) => (C(0)(d).legado = "outro")), ["legado@0"]],
  ["legado nome em campo de escolha", com(padrao(), (d) => (C(0)(d).legado = "nome")), ["legado@0"]],
  ["legado cores em campo de texto", com(padrao(), (d) => (C(3)(d).legado = "cores")), ["legado@3"]],
  ["legado repetido", com(padrao(), (d) => (C(1)(d).legado = "cores")), ["legado_repetido"]],

  ["texto sem obrigatorio", com(padrao(), (d) => delete C(3)(d).obrigatorio), ["obrigatorio@3"]],
  ["limite 0", com(padrao(), (d) => (C(3)(d).limite = 0)), ["limite@3"]],
  ["limite 201", com(padrao(), (d) => (C(3)(d).limite = 201)), ["limite@3"]],
  ["limite 200 vale", com(padrao(), (d) => (C(3)(d).limite = 200)), []],
  ["preço com 3 casas", com(padrao(), (d) => (C(3)(d).preco = 1.005)), ["preco@3"]],
  ["preço negativo", com(padrao(), (d) => (C(3)(d).preco = -1)), ["preco@3"]],
  ["preço acima do máximo", com(padrao(), (d) => (C(3)(d).preco = 100000)), ["preco@3"]],
  ["preço máximo vale", com(padrao(), (d) => (C(3)(d).preco = 99999.99)), []],
  ["preço 0,29 vale (sem erro de ponto flutuante)", com(padrao(), (d) => (C(3)(d).preco = 0.29)), []],
  ["preço como texto", com(padrao(), (d) => (C(3)(d).preco = "2")), ["preco@3"]],
  ["preço ausente", com(padrao(), (d) => delete C(3)(d).preco), ["preco@3"]],

  ["min negativo", com(padrao(), (d) => (C(0)(d).min = -1)), ["min@0"]],
  ["min 101", com(padrao(), (d) => (C(0)(d).min = 101)), ["min@0"]],
  ["min ausente", com(padrao(), (d) => delete C(0)(d).min), ["min@0"]],
  ["max 0", com(padrao(), (d) => (C(0)(d).max = 0)), ["max@0"]],
  ["max menor que min", com(padrao(), (d) => (C(0)(d).min = 3)), ["max@0"]],
  ["max ausente", com(padrao(), (d) => delete C(0)(d).max), ["max@0"]],
  ["max como texto", com(padrao(), (d) => (C(0)(d).max = "2")), ["max@0"]],
  ["max nulo vale", com(padrao(), (d) => (C(0)(d).max = null)), []],
  ["min e max inválidos juntos", com(padrao(), (d) => { C(0)(d).min = "a"; C(0)(d).max = 0 }), ["min@0", "max@0"]],

  ["origem com as duas chaves", com(padrao(), (d) => (C(0)(d).origem = { biblioteca: "color", lista: [] })), ["origem@0"]],
  ["origem vazia", com(padrao(), (d) => (C(0)(d).origem = {})), ["origem@0"]],
  ["origem como texto", com(padrao(), (d) => (C(0)(d).origem = "color")), ["origem@0"]],
  ["origem ausente", com(padrao(), (d) => delete C(0)(d).origem), ["origem@0"]],
  ["biblioteca de envio", com(padrao(), (d) => (C(0)(d).origem = { biblioteca: "shipping" })), ["biblioteca@0"]],
  ["biblioteca de material vale", com(padrao(), (d) => (C(4)(d).origem = { biblioteca: "material" })), []],
  ["lista vazia", com(rica(), (d) => (C(5)(d).origem = { lista: [] })), ["lista@5", "condicao_escolha@6"]],
  ["lista com 101", com(rica(), (d) => (C(5)(d).origem = { lista: Array.from({ length: 101 }, (_, j) => ({ id: id(5000 + j), rotulo: "x", preco: 0, ativo: true })) })), ["lista@5", "condicao_escolha@6"]],
  ["min maior que a lista", com(rica(), (d) => { C(5)(d).min = 3; C(5)(d).max = 3 }), ["min@5"]],

  ["escolha não é objeto", com(rica(), (d) => (C(5)(d).origem.lista[0] = "x")), ["escolha@5.0", "condicao_escolha@6"]],
  ["escolha com chave desconhecida", com(rica(), (d) => (C(5)(d).origem.lista[0].cor = 1)), ["escolha@5.0"]],
  ["escolha com id inválido", com(rica(), (d) => (C(5)(d).origem.lista[0].id = "x")), ["escolha_id@5.0", "condicao_escolha@6"]],
  ["escolha com rótulo vazio", com(rica(), (d) => (C(5)(d).origem.lista[0].rotulo = "")), ["escolha_rotulo@5.0"]],
  ["material inexistente", com(rica(), (d) => (C(5)(d).origem.lista[1].material = id(9999))), ["material@5.1"]],
  ["material de envio", com(rica(), (d) => (C(5)(d).origem.lista[1].material = BIBLIOTECA.envio.id)), ["material@5.1"]],
  ["material de embalagem", com(rica(), (d) => (C(5)(d).origem.lista[1].material = BIBLIOTECA.embalagem.id)), ["material@5.1"]],
  ["material não é uuid", com(rica(), (d) => (C(5)(d).origem.lista[1].material = 5)), ["material@5.1"]],
  ["escolha com preço inválido", com(rica(), (d) => (C(5)(d).origem.lista[0].preco = 1.001)), ["escolha_preco@5.0"]],
  ["escolha sem ativo", com(rica(), (d) => delete C(5)(d).origem.lista[0].ativo), ["escolha_ativo@5.0"]],
  ["escolha sem rótulo nem material", com(rica(), (d) => delete C(5)(d).origem.lista[0].rotulo), ["escolha_sem_rotulo@5.0"]],
  ["escolha sem preço nem material", com(rica(), (d) => delete C(5)(d).origem.lista[0].preco), ["escolha_sem_preco@5.0"]],
  ["escolha com material e sem rótulo nem preço vale", com(rica(), (d) => delete C(5)(d).origem.lista[1].preco), []],

  ["condição como texto", com(padrao(), (d) => (C(2)(d).condicao = "glitter")), ["condicao@2"]],
  ["condição com chave desconhecida", com(padrao(), (d) => (C(2)(d).condicao.extra = 1)), ["condicao@2"]],
  ["condição sem operador", com(padrao(), (d) => delete C(2)(d).condicao.operador), ["condicao@2"]],
  ["operador desconhecido", com(padrao(), (d) => (C(2)(d).condicao.operador = "igual")), ["condicao_operador@2"]],
  ["operador desconhecido com escolhas", com(padrao(), (d) => { C(2)(d).condicao.operador = "x"; C(2)(d).condicao.escolhas = [BIBLIOTECA.glitter.id] }), ["condicao_operador@2", "condicao_escolhas@2"]],
  ["condição sobre campo posterior", com(padrao(), (d) => (C(0)(d).condicao = { campo: ID.nome, operador: "vazio" })), ["condicao_campo@0"]],
  ["condição sobre o próprio campo", com(padrao(), (d) => (C(1)(d).condicao = { campo: ID.glitter, operador: "vazio" })), ["condicao_campo@1"]],
  ["condição sobre campo inexistente", com(padrao(), (d) => (C(2)(d).condicao.campo = id(777))), ["condicao_campo@2"]],
  ["condição com campo numérico", com(padrao(), (d) => (C(2)(d).condicao.campo = 3)), ["condicao_campo@2"]],
  ["inclui sem escolhas", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "inclui" })), ["condicao_escolhas@2"]],
  ["inclui com escolhas vazias", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "inclui", escolhas: [] })), ["condicao_escolhas@2"]],
  ["inclui com escolha não uuid", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "inclui", escolhas: ["x"] })), ["condicao_escolhas@2"]],
  ["inclui com escolha repetida", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "inclui", escolhas: [BIBLIOTECA.glitter.id, BIBLIOTECA.glitter.id] })), ["condicao_escolhas@2"]],
  ["preenchido com escolhas", com(padrao(), (d) => (C(2)(d).condicao.escolhas = [BIBLIOTECA.glitter.id])), ["condicao_escolhas@2"]],
  ["inclui sobre campo de texto", com(padrao(), (d) => (C(4)(d).condicao = { campo: ID.nome, operador: "inclui", escolhas: [BIBLIOTECA.extra.id] })), ["condicao_tipo@4"]],
  ["inclui opção de outro tipo da biblioteca", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "inclui", escolhas: [BIBLIOTECA.cor1.id] })), ["condicao_escolha@2"]],
  ["inclui opção inexistente", com(padrao(), (d) => (C(2)(d).condicao = { campo: ID.glitter, operador: "nao_inclui", escolhas: [id(888)] })), ["condicao_escolha@2"]],
  ["inclui escolha fora da lista", com(rica(), (d) => (C(6)(d).condicao.escolhas = [ID.e1, id(889)])), ["condicao_escolha@6"]],
  ["condição de escolha sobre o próprio campo", com(rica(), (d) => (C(5)(d).origem.lista[1].condicao = { campo: ID.lista, operador: "vazio" })), ["condicao_campo@5.1"]],
  ["condição sobre campo com origem inválida", com(padrao(), (d) => {
    C(1)(d).origem = { biblioteca: "color", lista: [] }
    C(2)(d).condicao = { campo: ID.glitter, operador: "inclui", escolhas: [BIBLIOTECA.cor1.id] }
  }), ["origem@1"]],

  ["id repetido entre campo e escolha", com(rica(), (d) => (C(5)(d).origem.lista[0].id = ID.nome)), ["id_repetido", "condicao_escolha@6"]],
  ["id repetido entre campos", com(padrao(), (d) => (C(4)(d).id = ID.cores)), ["id_repetido"]],
]
