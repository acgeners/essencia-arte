/**
 * A sugestão de descrição (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1), na ordem das fotos
 * (fotos.ts): a configuração, a conferência da entrada e a montagem dos dados (antes
 * de qualquer reserva: um pedido inválido não gasta nada), a reserva na cota da
 * ferramenta, o envio ao provedor, a conclusão no registro e a resposta. Sem nova
 * tentativa automática. Nada é gravado no produto: o texto volta para a tela, e só o
 * "Salvar" do formulário o grava.
 *
 * Só no servidor; quem chama já conferiu a administração.
 */
import { createHash } from "node:crypto"
import { DESCRICAO_MAXIMA, normalizarDescricao, tamanhoDaDescricao } from "@/lib/catalogo/produto"
import { cotaDoMes, type Cota } from "@/lib/ia/fotos/custos"
import { conferirInstrucoes } from "@/lib/ia/fotos/instrucoes"
import { estadoDaFalha, type EstadoFinal } from "@/lib/ia/fotos/pedido"
import { avisosDaSugestao } from "@/lib/ia/descricao/avisos"
import { BYTES_MAXIMOS_DO_PEDIDO, COTA_DAS_SUGESTOES, RESERVA_DA_SUGESTAO, custoDoUso } from "@/lib/ia/descricao/custos"
import { montarDados, type Dados, type EntradaDosDados, type OpcaoDaBiblioteca } from "@/lib/ia/descricao/dados"
import { mensagemDaRecusa, type MotivoDaRecusa, type RespostaDaCota, type RespostaDaSugestao, type RespostaDosDados } from "@/lib/ia/descricao/mensagens"
import { INSTRUCOES_DO_MODELO, INSTRUCOES_VERSAO, corpoDoPedido, lerResposta } from "@/lib/ia/descricao/pedido"
import type { Configuracao } from "@/lib/montagem/configuracao"
import type { ConfiguracaoDasDescricoes } from "./configuracao"
import type { Registro, Reserva } from "./registro"
import type { ProvedorDeTexto } from "./texto"

/** O que a tela manda: os valores do formulário (podem ainda não estar salvos). */
export type EntradaDaSugestao = { chave?: unknown; produto?: unknown; nome?: unknown; categoria?: unknown; descricao?: unknown; instrucoes?: unknown; modo?: unknown }

/** De onde vêm os dados do produto (a sessão da administração, com a RLS; os testes usam um em memória). */
export type FonteDosDados = {
  /** A personalização salva e os vínculos com a biblioteca; null se o produto não existe. */
  personalizacaoDoProduto(id: string): Promise<{ config: Configuracao | null; vinculos: string[] } | null>
  /** O nome da categoria e o padrão dela (null se não tem); null se a categoria não existe. */
  categoria(id: string): Promise<{ nome: string; padrao: { config: Configuracao; vinculos: string[] } | null } | null>
  opcoes(): Promise<OpcaoDaBiblioteca[]>
}

export type DependenciasDaSugestao = { configuracao: ConfiguracaoDasDescricoes; registro: Registro; provedor: ProvedorDeTexto | null; conta: string; fonte: FonteDosDados }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NOME_MAXIMO = 120
const MODOS = new Set(["seguir", "copiar", "vazio"])

const uuidOuNulo = (v: unknown): string | null | undefined =>
  v === null || v === undefined || v === "" ? null : typeof v === "string" && UUID.test(v) ? v.toLowerCase() : undefined

function recusa(motivo: MotivoDaRecusa, cota: Cota | null, detalhe?: string): Extract<RespostaDaSugestao, { ok: false }> {
  const contaNaCota = motivo === "recusada" || motivo === "incerta" || motivo === "incompleta"
  return { ok: false, motivo, ...mensagemDaRecusa(motivo, detalhe), contaNaCota, cota }
}

async function cotaAtual(registro: Registro): Promise<Cota | null> {
  try {
    return cotaDoMes(await registro.resumo(), COTA_DAS_SUGESTOES, RESERVA_DA_SUGESTAO)
  } catch (e) {
    console.error("ia descrição: não deu para ler a cota:", e instanceof Error ? e.message : "erro")
    return null
  }
}

/** Só os números do uso (nada de texto de fora vai para o registro). */
function usoLimpo(uso: unknown): Record<string, unknown> | null {
  if (!uso || typeof uso !== "object") return null
  const u = uso as Record<string, unknown>
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined)
  const ent = (u.input_tokens_details ?? null) as Record<string, unknown> | null
  const sai = (u.output_tokens_details ?? null) as Record<string, unknown> | null
  return JSON.parse(JSON.stringify({
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    total_tokens: n(u.total_tokens),
    input_tokens_details: ent ? { cached_tokens: n(ent.cached_tokens) } : undefined,
    output_tokens_details: sai ? { reasoning_tokens: n(sai.reasoning_tokens) } : undefined,
  }))
}

type Preparo =
  | { ok: true; entrada: EntradaDosDados; dados: Dados; produto: string | null; comInstrucoes: boolean }
  | { ok: false; motivo: MotivoDaRecusa; detalhe?: string }

/**
 * A entrada conferida e os dados montados, sem custo: o nome e a categoria vêm do
 * formulário; a personalização, do banco (a salva, ou o padrão da categoria no produto
 * novo que o segue ou copia).
 */
export async function prepararDados(entrada: EntradaDaSugestao, fonte: FonteDosDados): Promise<Preparo> {
  const nome = typeof entrada.nome === "string" ? entrada.nome.replace(/\s+/g, " ").trim() : ""
  if (!nome) return { ok: false, motivo: "entrada", detalhe: "Dê um nome ao produto antes de pedir a sugestão. Nada foi enviado." }
  if ([...nome].length > NOME_MAXIMO) return { ok: false, motivo: "entrada", detalhe: "O nome do produto está longo demais. Nada foi enviado." }
  const produto = uuidOuNulo(entrada.produto)
  const categoria = uuidOuNulo(entrada.categoria)
  const modo = entrada.modo === null || entrada.modo === undefined || entrada.modo === "" ? null : typeof entrada.modo === "string" && MODOS.has(entrada.modo) ? entrada.modo : undefined
  if (produto === undefined || categoria === undefined || modo === undefined) return { ok: false, motivo: "entrada" }
  const descricaoAtual = normalizarDescricao(entrada.descricao)
  if (tamanhoDaDescricao(descricaoAtual) > DESCRICAO_MAXIMA) return { ok: false, motivo: "grande" }
  const instrucoes = conferirInstrucoes(entrada.instrucoes)
  if (!instrucoes.ok) return { ok: false, motivo: "instrucoes", detalhe: instrucoes.erro }

  let config: Configuracao | null = null
  let vinculos: string[] = []
  let nomeDaCategoria: string | null = null
  let opcoes: OpcaoDaBiblioteca[] = []
  try {
    const cat = categoria ? await fonte.categoria(categoria) : null
    nomeDaCategoria = cat?.nome ?? null
    if (produto) {
      const salvo = await fonte.personalizacaoDoProduto(produto)
      if (!salvo) return { ok: false, motivo: "entrada", detalhe: "Produto não encontrado. Recarregue a página. Nada foi enviado." }
      config = salvo.config
      vinculos = salvo.vinculos
    } else if (cat?.padrao && (modo === "seguir" || modo === "copiar")) {
      config = cat.padrao.config
      vinculos = cat.padrao.vinculos
    }
    opcoes = config?.campos.length ? await fonte.opcoes() : []
  } catch (e) {
    console.error("ia descrição: não deu para ler os dados do produto:", e instanceof Error ? e.message : "erro")
    return { ok: false, motivo: "dados" }
  }

  const ent: EntradaDosDados = { nome, categoria: nomeDaCategoria, descricaoAtual: descricaoAtual || null, personalizacao: config, opcoes, vinculos: new Set(vinculos), instrucoes: instrucoes.texto }
  const dados = montarDados(ent)
  if (Buffer.byteLength(INSTRUCOES_DO_MODELO + dados.texto, "utf8") > BYTES_MAXIMOS_DO_PEDIDO) return { ok: false, motivo: "grande" }
  return { ok: true, entrada: ent, dados, produto, comInstrucoes: instrucoes.texto !== null }
}

/** "Dados usados": o bloco que iria ao modelo, sem reserva nem envio. */
export async function previaDosDados(entrada: EntradaDaSugestao, { configuracao, fonte }: Pick<DependenciasDaSugestao, "configuracao" | "fonte">): Promise<RespostaDosDados> {
  if (configuracao.estado === "desligada") return { ok: false, motivo: "desligada", ...mensagemDaRecusa("desligada") }
  const p = await prepararDados(entrada, fonte)
  if (!p.ok) return { ok: false, motivo: p.motivo, ...mensagemDaRecusa(p.motivo, p.detalhe) }
  return { ok: true, dados: p.dados.texto, resumo: p.dados.resumo }
}

export async function lerCotaDasSugestoes({ configuracao, registro }: Pick<DependenciasDaSugestao, "configuracao" | "registro">): Promise<RespostaDaCota> {
  if (configuracao.estado === "desligada") return { ok: true, disponivel: false, simulado: false, cota: null }
  const cota = await cotaAtual(registro)
  if (!cota) return { ok: false, mensagem: "Não deu para ler a cota do mês. Tente de novo em instantes." }
  return { ok: true, disponivel: true, simulado: configuracao.estado === "simulado", cota }
}

export async function gerarSugestao(entrada: EntradaDaSugestao, { configuracao, registro, provedor, conta, fonte }: DependenciasDaSugestao): Promise<RespostaDaSugestao> {
  if (configuracao.estado === "desligada" || !provedor) return recusa("desligada", null)

  // 1. A entrada e os dados, antes da reserva.
  const chave = typeof entrada.chave === "string" && UUID.test(entrada.chave) ? entrada.chave.toLowerCase() : null
  if (!chave) return recusa("entrada", null)
  const p = await prepararDados(entrada, fonte)
  if (!p.ok) return recusa(p.motivo, null, p.detalhe)

  // 2. A reserva, sob a trava da ferramenta (a cota e o andamento das fotos não entram).
  let reserva: Reserva
  try {
    reserva = await registro.reservar({
      conta, produto: p.produto, chave, modelo: provedor.modelo, modo: null, paleta: null, presetsVersao: INSTRUCOES_VERSAO,
      comInstrucoes: p.comInstrucoes, reserva: RESERVA_DA_SUGESTAO, limiteDolares: COTA_DAS_SUGESTOES.dolares, limiteGeracoes: COTA_DAS_SUGESTOES.geracoes,
    })
  } catch (e) {
    console.error("ia descrição: reserva sem resposta do banco:", e instanceof Error ? e.message : "erro")
    return recusa("registro", null)
  }
  if (!reserva.ok) return recusa(reserva.motivo, await cotaAtual(registro))
  const idDaReserva = reserva.id

  // 3. O envio, uma vez.
  const resposta = await provedor.responder(corpoDoPedido(p.dados.texto, provedor.modelo), p.entrada)

  // 4. A conclusão no registro (o texto e as instruções não vão para lá).
  async function concluir(estado: EstadoFinal, extra: { custoReal?: number | null; uso?: Record<string, unknown> | null; erro?: string | null; sha256?: string | null; pedido?: string | null }) {
    try {
      const ok = await registro.concluir({ id: idDaReserva, conta, estado, custoReal: extra.custoReal ?? null, uso: extra.uso ?? null, pedido: extra.pedido ?? null, erro: extra.erro ?? null, sha256: extra.sha256 ?? null })
      if (!ok) console.error("ia descrição: a reserva não estava mais em aberto ao concluir:", estado)
    } catch (e) {
      console.error("ia descrição: conclusão sem resposta do banco:", e instanceof Error ? e.message : "erro")
    }
  }

  if (!resposta.ok) {
    const estado = estadoDaFalha(resposta)
    await concluir(estado, { erro: resposta.codigo, pedido: resposta.requestId })
    return recusa(estado === "sem_cobranca" ? "indisponivel" : estado, await cotaAtual(registro))
  }
  const lida = lerResposta(resposta.json)
  if (!lida.ok) {
    // Respondeu sem um texto utilizável: pode ter sido cobrada (vale a reserva).
    await concluir("recusada", { erro: lida.motivo, pedido: resposta.requestId })
    return recusa(lida.motivo === "recusa" ? "recusada" : "incompleta", await cotaAtual(registro))
  }
  const uso = usoLimpo(lida.uso)
  const sha256 = createHash("sha256").update(lida.descricao, "utf8").digest("hex")
  await concluir("concluida", { custoReal: custoDoUso(uso), uso, sha256, pedido: resposta.requestId })
  return { ok: true, descricao: lida.descricao, faltou: lida.faltou, dados: p.dados.texto, avisos: avisosDaSugestao(lida.descricao, p.dados.texto), cota: await cotaAtual(registro) }
}
