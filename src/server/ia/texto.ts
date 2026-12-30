/**
 * Os provedores da sugestão de descrição (docs/PROPOSTA-FERRAMENTAS-IA.md, §4.1): o
 * cliente da API de respostas da OpenAI (o mesmo envio e a mesma regra de endereço da
 * edição de fotos: provedores.ts) e o simulado, sem rede. Os dois devolvem o formato
 * da API de respostas. Só no servidor.
 */
import type { ConfiguracaoDasDescricoes } from "./configuracao"
import { enderecoDaOpenAI, postarNaOpenAI, type RespostaDoProvedor } from "./provedores"
import { camposAplicaveis, type EntradaDosDados } from "@/lib/ia/descricao/dados"

/** Abaixo dos 60 s da função (maxDuration da rota): sobra tempo para concluir no registro. */
export const TEMPO_LIMITE_TEXTO_MS = 45_000

export type ProvedorDeTexto = {
  nome: "openai" | "simulado"
  /** O nome gravado no registro (o modelo, ou "simulado"). */
  modelo: string
  responder(corpo: Record<string, unknown>, dados: EntradaDosDados): Promise<RespostaDoProvedor>
}

export function provedorTextoOpenAI({ chave, modelo, base, tempoLimiteMs = TEMPO_LIMITE_TEXTO_MS, env = process.env }: { chave: string; modelo: string; base?: string; tempoLimiteMs?: number; env?: Record<string, string | undefined> }): ProvedorDeTexto {
  if (!chave) throw new Error("falta a chave da OpenAI")
  const url = `${enderecoDaOpenAI(base, env)}/responses`
  return { nome: "openai", modelo, responder: (corpo) => postarNaOpenAI(url, chave, corpo, tempoLimiteMs) }
}

/** Um uso plausível (a estimativa da proposta): o custo fica perto do real e a cota anda. */
const USO_SIMULADO = { input_tokens: 1500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 600, output_tokens_details: { reasoning_tokens: 200 }, total_tokens: 2100 }

const minusculaInicial = (t: string) => t.charAt(0).toLocaleLowerCase("pt-BR") + t.slice(1)

/**
 * Um texto de exemplo a partir dos dados, para avaliar a tela sem chamadas: segue as
 * regras (só o que está nos dados, sem preço nem prazo) e varia um pouco a cada
 * pedido, para "Gerar outra" mostrar um texto diferente.
 */
export function textoSimulado(d: EntradaDosDados, variacao = 0): { descricao: string; faltou: string[] } {
  // Os mesmos campos que vão nos dados (os que a loja aplica), para o exemplo não citar o que o produto não oferece.
  const aplicaveis = camposAplicaveis(d)
  const campos = [...aplicaveis.personalizacao, ...aplicaveis.adicionais]
  const escolhas = aplicaveis.personalizacao.map((c) => minusculaInicial(c.rotulo.trim())).filter(Boolean)
  const adicionais = aplicaveis.adicionais.map((c) => minusculaInicial(c.rotulo.trim())).filter(Boolean)
  const nome = d.nome.trim()
  const aberturas = [
    `${nome} é uma peça artesanal, feita sob encomenda e personalizada do seu jeito.`,
    `${nome}: uma peça confeccionada artesanalmente, personalizada sob encomenda.`,
    `Com ${nome}, você recebe uma peça artesanal montada com as escolhas que fizer.`,
  ]
  const lista = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`)
  const partes = [aberturas[variacao % aberturas.length]]
  if (escolhas.length) partes.push(`Você define ${lista(escolhas.slice(0, 4))}, entre as opções disponíveis para este produto.`)
  if (adicionais.length) partes.push(`Se quiser, pode acrescentar ${lista(adicionais.slice(0, 2))}.`)
  partes.push("Como cada peça é feita à mão, pequenas variações entre uma e outra podem acontecer.")
  const faltou: string[] = []
  if (!d.descricaoAtual && !d.instrucoes) faltou.push("O material da peça", "O tamanho aproximado")
  if (!campos.length) faltou.push("As opções de personalização")
  return { descricao: partes.length > 2 ? `${partes[0]}\n\n${partes.slice(1).join(" ")}` : partes.join(" "), faltou: faltou.slice(0, 3) }
}

/**
 * O provedor simulado: o texto de exemplo acima, no formato da API de respostas (um
 * item de raciocínio e a mensagem com o JSON), depois de uma espera curta.
 */
/** Conta os pedidos simulados do processo, para "Gerar outra" variar o texto. */
let pedidosSimulados = 0

export function provedorTextoSimulado({ atrasoMs = 700 }: { atrasoMs?: number } = {}): ProvedorDeTexto {
  return {
    nome: "simulado",
    modelo: "simulado",
    async responder(_corpo, dados) {
      if (atrasoMs > 0) await new Promise((ok) => setTimeout(ok, atrasoMs))
      const texto = textoSimulado(dados, pedidosSimulados++)
      return {
        ok: true,
        requestId: "simulado",
        json: {
          id: "resp_simulado",
          status: "completed",
          output: [
            { type: "reasoning", summary: [] },
            { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(texto) }] },
          ],
          usage: USO_SIMULADO,
        },
      }
    },
  }
}

export function criarProvedorDeTexto(configuracao: ConfiguracaoDasDescricoes, modelo: string): ProvedorDeTexto | null {
  if (configuracao.estado === "openai") return provedorTextoOpenAI({ chave: configuracao.chave, modelo })
  if (configuracao.estado === "simulado") return provedorTextoSimulado()
  return null
}
