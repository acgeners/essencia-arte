// Casos compartilhados da onda 4 (padrão de personalização por categoria;
// docs/MELHORIAS-PAINEL.md §9). Rodam no app (tests/unit/padrao.test.ts, contra
// src/lib/montagem/padrao.ts) e no banco (tests/compat/padroes-paridade.mjs, contra
// public.personalizacao_remapeada e public.padrao_mapa_problemas): os dois têm de
// dar exatamente o esperado.
//
//   - remapeamento: a configuração do padrão com os ids trocados pelo mapa (id do
//     padrão → id do produto), nos campos, nas escolhas de lista e nas condições;
//     o que não está no mapa fica igual (inclusive os ids das opções da biblioteca);
//   - problemas do mapa na adoção: formato, chave que não é do padrão, dois ids do
//     padrão no mesmo id do produto e id que, no produto, tem outro papel (campo ×
//     escolha de lista) ou outro tipo (texto, lista, biblioteca de outro tipo).

const id = (n) => `f4000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const prod = (n) => `f4100000-0000-4000-8000-${String(n).padStart(12, "0")}`
/** Opções da biblioteca citadas (nunca entram no mapa). */
export const OPCAO = { cor: "f4e00000-0000-4000-8000-000000000001", material: "f4e00000-0000-4000-8000-000000000002" }
export const P = {
  cores: id(1), glitter: id(2), tassel: id(3), nome: id(4), tamanho: id(5), pequeno: id(51), grande: id(52),
  acabamento: id(6), comMaterial: id(61), semAcabamento: id(62),
}
export const A = {
  cores: prod(1), glitter: prod(2), nome: prod(4), tamanho: prod(5), pequeno: prod(51), grande: prod(52), outraLista: prod(7), itemDaOutra: prod(71),
  novo: prod(90), novoItem: prod(91),
}

/** O padrão: biblioteca, texto, listas (com material) e condições de campo e de escolha. */
export const padrao = () => ({
  formato: 1,
  versao: 3,
  campos: [
    { id: P.cores, tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true, legado: "cores" },
    { id: P.glitter, tipo: "escolha", rotulo: "Glitter", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true, legado: "glitter" },
    { id: P.tassel, tipo: "escolha", rotulo: "Cor do tassel", origem: { biblioteca: "tassel_color" }, min: 0, max: 1, ativo: true, legado: "cor_tassel",
      condicao: { campo: P.glitter, operador: "preenchido" } },
    { id: P.nome, tipo: "texto", rotulo: "Nome personalizado", obrigatorio: false, limite: 15, preco: 2, ativo: true, legado: "nome" },
    { id: P.tamanho, tipo: "escolha", rotulo: "Tamanho", min: 1, max: 1, ativo: true, origem: { lista: [
      { id: P.pequeno, rotulo: "Pequeno", preco: 0, ativo: true },
      { id: P.grande, rotulo: "Grande", preco: 5, ativo: true, condicao: { campo: P.cores, operador: "inclui", escolhas: [OPCAO.cor] } },
    ] } },
    { id: P.acabamento, tipo: "escolha", rotulo: "Acabamento", min: 0, max: 1, ativo: true,
      condicao: { campo: P.tamanho, operador: "nao_inclui", escolhas: [P.pequeno] },
      origem: { lista: [
        { id: P.comMaterial, material: OPCAO.material, ativo: true },
        { id: P.semAcabamento, rotulo: "Sem acabamento", preco: 0, ativo: true, condicao: { campo: P.tamanho, operador: "inclui", escolhas: [P.grande] } },
      ] } },
  ],
})

/** Troca, num documento (cópia), cada string igual a uma chave do mapa. */
function trocar(doc, mapa) {
  return JSON.parse(JSON.stringify(doc), (_k, v) => (typeof v === "string" && Object.hasOwn(mapa, v) ? mapa[v] : v))
}

const TODOS = {
  [P.cores]: A.cores, [P.glitter]: A.glitter, [P.tassel]: prod(3), [P.nome]: A.nome, [P.tamanho]: A.tamanho, [P.pequeno]: A.pequeno,
  [P.grande]: A.grande, [P.acabamento]: prod(6), [P.comMaterial]: prod(61), [P.semAcabamento]: prod(62),
}

/** Remapeamento: { nome, mapa, esperado } (sobre padrao()). */
export const CASOS_REMAP = [
  { nome: "mapa vazio: igual", mapa: {}, esperado: padrao() },
  { nome: "campos de biblioteca e de texto", mapa: { [P.cores]: A.cores, [P.nome]: A.nome },
    esperado: trocar(padrao(), { [P.cores]: A.cores, [P.nome]: A.nome }) },
  { nome: "campo citado numa condição: a condição acompanha", mapa: { [P.glitter]: A.glitter },
    esperado: trocar(padrao(), { [P.glitter]: A.glitter }) },
  { nome: "lista: campo, escolhas e as condições que as citam", mapa: { [P.tamanho]: A.tamanho, [P.pequeno]: A.pequeno, [P.grande]: A.grande },
    esperado: trocar(padrao(), { [P.tamanho]: A.tamanho, [P.pequeno]: A.pequeno, [P.grande]: A.grande }) },
  { nome: "só a escolha: o campo dela fica", mapa: { [P.grande]: A.grande }, esperado: trocar(padrao(), { [P.grande]: A.grande }) },
  { nome: "todos os ids; as opções da biblioteca ficam", mapa: TODOS, esperado: trocar(padrao(), TODOS) },
]

/** Um produto com a configuração inicial e uma lista própria (o "atual" da adoção). */
export const atual = () => ({
  formato: 1,
  versao: 7,
  campos: [
    { id: A.cores, tipo: "escolha", rotulo: "Cores", origem: { biblioteca: "color" }, min: 1, max: 2, ativo: true, legado: "cores" },
    { id: A.glitter, tipo: "escolha", rotulo: "Glitter", origem: { biblioteca: "glitter" }, min: 0, max: 1, ativo: true, legado: "glitter" },
    { id: A.nome, tipo: "texto", rotulo: "Nome personalizado", obrigatorio: false, limite: 15, preco: 2, ativo: true, legado: "nome" },
    { id: A.tamanho, tipo: "escolha", rotulo: "Tamanho", min: 1, max: 1, ativo: true, origem: { lista: [
      { id: A.pequeno, rotulo: "Pequeno", preco: 0, ativo: true },
      { id: A.grande, rotulo: "Grande", preco: 4, ativo: true },
    ] } },
    { id: A.outraLista, tipo: "escolha", rotulo: "Embrulho", min: 0, max: 1, ativo: true, origem: { lista: [
      { id: A.itemDaOutra, rotulo: "Papel", preco: 1, ativo: true },
    ] } },
  ],
})

/** Problemas do mapa: { nome, mapa, atual?, esperado } (padrão = padrao(); atual = atual() se omitido). */
export const CASOS_MAPA = [
  { nome: "mapa vazio, sem ids em comum", mapa: {}, esperado: [] },
  { nome: "correspondência correta (campos, lista e escolhas)", esperado: [],
    mapa: { [P.cores]: A.cores, [P.glitter]: A.glitter, [P.nome]: A.nome, [P.tamanho]: A.tamanho, [P.pequeno]: A.pequeno, [P.grande]: A.grande } },
  { nome: "ids novos (fora do produto) são aceitos", mapa: { [P.tassel]: A.novo, [P.tamanho]: A.tamanho, [P.grande]: A.novoItem }, esperado: [] },
  { nome: "não é objeto", mapa: [P.cores], esperado: ["mapa"] },
  { nome: "valor que não é id", mapa: { [P.cores]: "x" }, esperado: ["mapa"] },
  { nome: "chave que não é id", mapa: { cores: A.cores }, esperado: ["mapa"] },
  { nome: "chave fora do padrão (id do produto ou de opção)", mapa: { [A.cores]: A.cores, [OPCAO.cor]: A.novo },
    esperado: [`mapa_chave@${A.cores}`, `mapa_chave@${OPCAO.cor}`].sort() },
  { nome: "dois campos do padrão no mesmo id", mapa: { [P.cores]: A.novo, [P.glitter]: A.novo }, esperado: ["mapa_repetido"] },
  { nome: "um id do padrão no id de outro (que fica igual)", mapa: { [P.cores]: P.glitter }, esperado: ["mapa_repetido"] },
  { nome: "campo no id de uma escolha de lista do produto", mapa: { [P.cores]: A.pequeno }, esperado: [`mapa_papel@${P.cores}`] },
  { nome: "texto no id de um campo de escolha", mapa: { [P.nome]: A.cores }, esperado: [`mapa_papel@${P.nome}`] },
  { nome: "biblioteca de outro tipo", mapa: { [P.cores]: A.glitter, [P.glitter]: A.novo }, esperado: [`mapa_papel@${P.cores}`] },
  { nome: "lista no id de um campo de biblioteca", mapa: { [P.tamanho]: A.cores, [P.cores]: A.novo }, esperado: [`mapa_papel@${P.tamanho}`] },
  { nome: "escolha no id de uma escolha de outro campo", mapa: { [P.tamanho]: A.tamanho, [P.pequeno]: A.itemDaOutra },
    esperado: [`mapa_papel@${P.pequeno}`] },
  { nome: "escolha casada, mas o campo dela não", mapa: { [P.pequeno]: A.pequeno }, esperado: [`mapa_papel@${P.pequeno}`] },
  { nome: "escolha no id de um campo", mapa: { [P.tamanho]: A.tamanho, [P.pequeno]: A.outraLista }, esperado: [`mapa_papel@${P.pequeno}`] },
  { nome: "id do padrão que o produto usa com outro tipo (fica igual): colisão", mapa: {},
    atual: () => ({ formato: 1, versao: 1, campos: [{ id: P.nome, tipo: "escolha", rotulo: "Nome", origem: { biblioteca: "extra" }, min: 0, max: null, ativo: true }] }),
    esperado: [`mapa_papel@${P.nome}`] },
  { nome: "id do padrão que o produto usa com o mesmo tipo (fica igual): aceito", mapa: {},
    atual: () => ({ formato: 1, versao: 1, campos: [{ id: P.nome, tipo: "texto", rotulo: "Outro nome", obrigatorio: true, limite: 30, preco: 0, ativo: true }] }),
    esperado: [] },
]
