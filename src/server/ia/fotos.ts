/**
 * A geração de uma versão (docs/PROPOSTA-FERRAMENTAS-IA.md, §5.4 a §5.8), na ordem:
 * a configuração, a conferência da entrada (antes de qualquer reserva: um pedido
 * inválido não gasta nada), a reserva na cota, o envio ao provedor, a conclusão no
 * registro e a resposta. Sem nova tentativa automática: tentar de novo é um clique
 * novo, que conta na cota. Só no servidor; quem chama já conferiu a administração.
 */
import { createHash } from "node:crypto"
import { LADO_MAXIMO, conferirImagem, tipoPelosBytes } from "@/lib/catalogo/imagens"
import { COTA_MENSAL, RESERVA_POR_GERACAO, cotaDoMes, custoDoUso, type Cota } from "@/lib/ia/fotos/custos"
import { conferirInstrucoes } from "@/lib/ia/fotos/instrucoes"
import { mensagemDaRecusa, type MotivoDaRecusa, type RespostaDaCota, type RespostaDaGeracao } from "@/lib/ia/fotos/mensagens"
import { corpoDoPedido, estadoDaFalha, lerResposta, type EstadoFinal } from "@/lib/ia/fotos/pedido"
import { PRESETS_VERSAO, conferirEstilo } from "@/lib/ia/fotos/presets"
import { dimensoesDaImagem, metadadosNaImagem, semMetadadosNoJpeg } from "@/lib/ia/fotos/procedencia"
import type { ConfiguracaoDasFotos } from "./configuracao"
import type { Provedor } from "./provedores"
import type { Registro, Reserva } from "./registro"

export type EntradaDaGeracao = { foto: unknown; modo: unknown; paleta: unknown; instrucoes: unknown; chave: unknown; produto: unknown }
export type Dependencias = { configuracao: ConfiguracaoDasFotos; registro: Registro; provedor: Provedor | null; conta: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function recusa(motivo: MotivoDaRecusa, cota: Cota | null, extra: { comInstrucoes?: boolean; detalhe?: string } = {}): RespostaDaGeracao {
  const contaNaCota = motivo === "recusada" || motivo === "incerta"
  return { ok: false, motivo, ...mensagemDaRecusa(motivo, extra), contaNaCota, cota }
}

async function cotaAtual(registro: Registro): Promise<Cota | null> {
  try {
    return cotaDoMes(await registro.resumo())
  } catch (e) {
    console.error("ia: não deu para ler a cota:", e instanceof Error ? e.message : "erro")
    return null
  }
}

/** Só os números do uso (nada de texto de fora vai para o registro). */
function usoLimpo(uso: unknown): Record<string, unknown> | null {
  if (!uso || typeof uso !== "object") return null
  const u = uso as Record<string, unknown>
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined)
  const det = (u.input_tokens_details ?? null) as Record<string, unknown> | null
  return JSON.parse(JSON.stringify({
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    total_tokens: n(u.total_tokens),
    input_tokens_details: det ? { text_tokens: n(det.text_tokens), image_tokens: n(det.image_tokens) } : undefined,
  }))
}

export async function lerCota({ configuracao, registro }: Pick<Dependencias, "configuracao" | "registro">): Promise<RespostaDaCota> {
  if (configuracao.estado === "desligada") return { ok: true, disponivel: false, simulado: false, cota: null }
  const cota = await cotaAtual(registro)
  if (!cota) return { ok: false, mensagem: "Não deu para ler a cota do mês. Tente de novo em instantes." }
  return { ok: true, disponivel: true, simulado: configuracao.estado === "simulado", cota }
}

export async function gerarVersao(entrada: EntradaDaGeracao, { configuracao, registro, provedor, conta }: Dependencias): Promise<RespostaDaGeracao> {
  if (configuracao.estado === "desligada" || !provedor) return recusa("desligada", null)

  // 1. A entrada, toda conferida antes da reserva.
  const estilo = conferirEstilo(entrada.modo, entrada.paleta)
  const chave = typeof entrada.chave === "string" && UUID.test(entrada.chave) ? entrada.chave.toLowerCase() : null
  const produto = entrada.produto === null || entrada.produto === undefined || entrada.produto === "" ? null
    : typeof entrada.produto === "string" && UUID.test(entrada.produto) ? entrada.produto.toLowerCase() : undefined
  if (!estilo.ok || !chave || produto === undefined) return recusa("entrada", null)
  const instrucoes = conferirInstrucoes(entrada.instrucoes)
  if (!instrucoes.ok) return recusa("instrucoes", null, { detalhe: instrucoes.erro })
  if (!(entrada.foto instanceof Blob)) return recusa("entrada", null)
  const bytes = new Uint8Array(await entrada.foto.arrayBuffer())
  const conferida = conferirImagem("enviada", bytes.length, bytes.subarray(0, 16))
  if (!conferida.ok) return recusa("foto", null, { detalhe: conferida.erro })
  // O JPEG do Safari e do iOS sai do navegador com um Exif técnico e um IPTC vazio: o
  // servidor retira esses segmentos. Qualquer metadado que sobrar ainda é recusado.
  const foto = conferida.tipo === "image/jpeg" ? semMetadadosNoJpeg(bytes) : bytes
  if (metadadosNaImagem(foto).length > 0) return recusa("foto", null, { detalhe: "A foto ainda tem dados da câmera ou outros metadados; envie-a pelo formulário, que os retira." })
  // O lado máximo de que a reserva depende (o pior caso conta a foto de LADO_MAXIMO px),
  // conferido aqui, seja qual for o preparo do navegador.
  const dimensoes = dimensoesDaImagem(foto)
  if (!dimensoes) return recusa("foto", null, { detalhe: "Não deu para ler as dimensões da foto; envie-a pelo formulário." })
  if (Math.max(dimensoes.largura, dimensoes.altura) > LADO_MAXIMO) return recusa("foto", null, { detalhe: `A foto passa de ${LADO_MAXIMO.toLocaleString("pt-BR")} px no lado maior; envie-a pelo formulário, que a reduz.` })
  const comInstrucoes = instrucoes.texto !== null

  // 2. A reserva, sob a trava do banco (uma por vez, idempotência, cota, revisão).
  let reserva: Reserva
  try {
    reserva = await registro.reservar({
      conta, produto, chave, modelo: provedor.modelo, modo: estilo.modo, paleta: estilo.paleta, presetsVersao: PRESETS_VERSAO,
      comInstrucoes, reserva: RESERVA_POR_GERACAO, limiteDolares: COTA_MENSAL.dolares, limiteGeracoes: COTA_MENSAL.geracoes,
    })
  } catch (e) {
    console.error("ia: reserva sem resposta do banco:", e instanceof Error ? e.message : "erro")
    return recusa("registro", null)
  }
  if (!reserva.ok) return recusa(reserva.motivo, await cotaAtual(registro))
  const idDaReserva = reserva.id

  // 3. O envio, uma vez.
  const corpo = corpoDoPedido({ imagem: foto, tipo: conferida.tipo, modo: estilo.modo, paleta: estilo.paleta, instrucoes: instrucoes.texto })
  const resposta = await provedor.editar(corpo, { produto, modo: estilo.modo, paleta: estilo.paleta })

  // 4. A conclusão no registro. Falha do banco aqui não esconde o resultado: a reserva
  // expira e passa a pesar o pior caso, e o resultado continua com o manifesto C2PA.
  async function concluir(estado: EstadoFinal, extra: { custoReal?: number | null; uso?: Record<string, unknown> | null; erro?: string | null; sha256?: string | null; pedido?: string | null }) {
    try {
      const ok = await registro.concluir({
        id: idDaReserva, conta, estado, custoReal: extra.custoReal ?? null, uso: extra.uso ?? null,
        pedido: extra.pedido ?? null, erro: extra.erro ?? null, sha256: extra.sha256 ?? null,
      })
      if (!ok) console.error("ia: a reserva não estava mais em aberto ao concluir:", estado)
    } catch (e) {
      console.error("ia: conclusão sem resposta do banco:", e instanceof Error ? e.message : "erro")
    }
  }

  if (!resposta.ok) {
    const estado = estadoDaFalha(resposta)
    await concluir(estado, { erro: resposta.codigo, pedido: resposta.requestId })
    const motivo: MotivoDaRecusa = estado === "sem_cobranca" ? "indisponivel" : estado
    return recusa(motivo, await cotaAtual(registro), { comInstrucoes })
  }
  const lida = lerResposta(resposta.json)
  const imagem = lida ? new Uint8Array(Buffer.from(lida.b64, "base64")) : null
  const tipo = imagem ? tipoPelosBytes(imagem) : null
  if (!lida || !imagem || !tipo) {
    // Respondeu sem uma imagem válida: pode ter sido cobrada.
    await concluir("recusada", { erro: "sem_imagem", pedido: resposta.requestId })
    return recusa("recusada", await cotaAtual(registro), { comInstrucoes })
  }
  const uso = usoLimpo(lida.uso)
  const sha256 = createHash("sha256").update(imagem).digest("hex")
  await concluir("concluida", { custoReal: custoDoUso(uso), uso, sha256, pedido: resposta.requestId })
  return { ok: true, imagem: { base64: lida.b64, tipo }, cota: await cotaAtual(registro) }
}
