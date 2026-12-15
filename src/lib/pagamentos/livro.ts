import { formatBRL } from "@/lib/format"

/**
 * Livro financeiro do pedido (itens 39c-2a e 39c-2b): regras da tela. Quem decide e grava
 * é o banco (registrar_recebimento, registrar_saida, anular_movimento e a visão
 * situacao_financeira, migration 20261216000000); aqui ficam os rótulos, a
 * leitura dos campos do formulário e o resumo da conciliação.
 *
 * Decisões da Ana (2026-12-14): só a administração registra; o restante é
 * registrado inclusive na entrega; os meios são os que a loja usa; a devolução
 * prefere o PIX original; nenhuma retenção nem desconto no reembolso (dependem
 * de orientação jurídica).
 */

/** Recebimento e saída: dinheiro externo. Aplicação: transferência interna entre pedidos (39c-2b). */
export type TipoMovimento = "recebimento" | "saida" | "aplicacao_saida" | "aplicacao_entrada" | "anulacao"
export type MotivoSaida = "reembolso" | "estorno_banco"
export type Meio = "pix" | "devolucao_pix" | "dinheiro" | "cartao_debito" | "cartao_credito" | "transferencia" | "outro"

export const ROTULO_MEIO: Record<Meio, string> = {
  pix: "PIX",
  devolucao_pix: "Devolução do PIX original",
  dinheiro: "Dinheiro",
  cartao_debito: "Cartão de débito",
  cartao_credito: "Cartão de crédito",
  transferencia: "Transferência (TED/DOC)",
  outro: "Outro (descreva na observação)",
}
export const MEIOS_RECEBIMENTO: Meio[] = ["pix", "dinheiro", "cartao_debito", "cartao_credito", "transferencia", "outro"]
export const MEIOS_SAIDA: Meio[] = ["devolucao_pix", "pix", "dinheiro", "cartao_debito", "cartao_credito", "transferencia", "outro"]

export const ROTULO_MOTIVO_SAIDA: Record<MotivoSaida, string> = {
  reembolso: "Reembolso ao cliente",
  estorno_banco: "Estorno pelo banco (devolvido sem ação da loja)",
}

/** Um lançamento, como a tabela movimentos_do_pedido o guarda. */
export type Movimento = {
  id: string
  order_id: string
  tipo: TipoMovimento
  motivo: MotivoSaida | null
  valor: number | null
  data_no_banco: string | null
  meio: Meio | null
  id_transacao: string | null
  devolve_id: string | null
  anula_id: string | null
  observacao: string | null
  registrado_em: string
  /** Aplicação (39c-2b): liga os dois lados; o outro pedido; como o cliente concordou. */
  par_id?: string | null
  pedido_relacionado?: string | null
  consentimento?: Consentimento | null
}

/** A confirmação de pagamento ou de entrega, como o registro de confirmações a guarda (39c-2b). */
export type Confirmacao = {
  id: string
  tipo: "pagamento" | "entrega"
  status_anterior: string
  recebimento_id: string | null
  liquido: number
  saldo_declarado: number | null
  declaracao: string | null
  registrado_em: string
}

export type MeioConsentimento = "whatsapp" | "telefone" | "presencial" | "email" | "outro"
export const ROTULO_MEIO_CONSENTIMENTO: Record<MeioConsentimento, string> = {
  whatsapp: "WhatsApp",
  telefone: "Telefone",
  presencial: "Pessoalmente",
  email: "E-mail",
  outro: "Outro",
}
export type Consentimento = {
  meio: MeioConsentimento
  data: string
  descricao: string
  cliente_concordou: boolean
  titulares_diferentes_confirmado?: boolean
}

export type Situacao =
  | "inconsistente"
  | "anterior_ao_registro"
  | "a_devolver"
  | "devolvido"
  | "sem_lancamento"
  | "excedente"
  | "aguardando_entrada"
  | "entrada_parcial"
  | "entrada_recebida"
  | "entregue_sem_lancamento"
  | "restante_nao_registrado"
  | "quitado"
  | "confirmado_sem_lancamento"
  | "restante_a_receber"

/** A linha da visão situacao_financeira. */
export type SituacaoFinanceira = {
  order_id: string
  code: string
  status: string
  created_at: string
  customer_name: string
  total: number
  deposit: number
  recebido: number
  saidas: number
  liquido: number
  /** Transferências internas (39c-2b): não são dinheiro externo. */
  aplicado_entrada: number
  aplicado_saida: number
  lancamentos: number
  anulacoes: number
  anterior_ao_livro: boolean
  situacao: Situacao
  valor_pendente: number | null
}

/** Título curto e, quando há valor, o que ele significa. */
export const ROTULO_SITUACAO: Record<Situacao, { titulo: string; valor?: string; pendencia: boolean }> = {
  inconsistente: { titulo: "Inconsistente: saídas maiores que os recebimentos", valor: "a recuperar", pendencia: true },
  anterior_ao_registro: { titulo: "Anterior ao registro financeiro: pode haver valores não registrados", pendencia: false },
  a_devolver: { titulo: "Cancelado com valor recebido: a devolver", valor: "a devolver", pendencia: true },
  devolvido: { titulo: "Cancelado: nada a devolver (devolvido ou aplicado em outro pedido)", pendencia: false },
  sem_lancamento: { titulo: "Nenhum lançamento registrado", pendencia: false },
  excedente: { titulo: "Pago a mais", valor: "excedente", pendencia: true },
  aguardando_entrada: { titulo: "Aguardando a entrada", valor: "entrada", pendencia: false },
  entrada_parcial: { titulo: "Entrada parcial", valor: "faltam", pendencia: true },
  entrada_recebida: { titulo: "Entrada recebida: falta confirmar o pedido", pendencia: true },
  entregue_sem_lancamento: { titulo: "Entregue sem lançamento: registre o que foi recebido", pendencia: true },
  restante_nao_registrado: { titulo: "Entregue com saldo a receber", valor: "saldo", pendencia: true },
  quitado: { titulo: "Quitado", pendencia: false },
  confirmado_sem_lancamento: { titulo: "Pago sem lançamento: registre o recebimento", pendencia: true },
  restante_a_receber: { titulo: "Entrada recebida; restante a receber", valor: "restante", pendencia: false },
}

export const SITUACOES_PENDENTES = (Object.keys(ROTULO_SITUACAO) as Situacao[]).filter((s) => ROTULO_SITUACAO[s].pendencia)

/** Recusas do banco (HINT) em linguagem da loja. */
export const MENSAGEM_DO_MOTIVO = {
  chave_obrigatoria: "Envio sem identificação. Recarregue a página e tente de novo.",
  chave_reutilizada: "O envio anterior deste formulário foi gravado com outros dados. Confira a lista de lançamentos antes de registrar de novo.",
  valor_invalido: "Valor inválido: maior que zero, com até 2 casas decimais.",
  data_invalida: "Data inválida: informe o dia em que aconteceu no banco (não pode ser no futuro).",
  meio_invalido: "Escolha o meio.",
  motivo_invalido: "Escolha se é reembolso ou estorno pelo banco.",
  meio_outro_sem_descricao: "Meio \"outro\": descreva qual na observação.",
  txid_nao_e_transacao:
    "Isso é o código do pedido (txid), que é o mesmo em todo pagamento deste pedido. Informe o identificador da transação no comprovante, ou deixe em branco.",
  id_transacao_formato:
    "Identificador do PIX fora do formato: são 32 caracteres (uma letra, 20 números e 11 letras ou números), como aparece no comprovante.",
  transacao_ja_registrada: "Esta transação do banco já está registrada",
  lancamento_igual: "Já existe um lançamento igual (mesmo valor, data e meio) neste pedido, sem identificador da transação.",
  saida_maior_que_liquido: "Esta saída passa do que foi recebido no pedido.",
  anulacao_inconsistente: "Depois desta anulação, as saídas passam dos recebimentos do pedido.",
  devolucao_sem_original: "Escolha o recebimento por PIX que está sendo devolvido.",
  devolucao_acima_do_original: "A devolução passa do valor do PIX original. Confira o valor.",
  devolve_so_com_devolucao_pix: "Só a devolução do PIX aponta um recebimento.",
  motivo_obrigatorio: "Informe o motivo da anulação (pelo menos 5 caracteres).",
  ja_anulado: "Este lançamento já foi anulado.",
  anulacao_nao_anulavel: "Uma anulação não se anula: registre o lançamento de novo.",
  anular_devolucoes_antes: "Há devolução apontando este lançamento: anule a devolução antes.",
  // Item 39c-2b
  entrada_insuficiente: "O registrado não cobre a entrada: o pedido não foi confirmado e nada foi gravado.",
  restante_pendente: "Falta registrar o restante, ou declarar que ficou saldo a receber. Nada foi gravado.",
  transicao_invalida: "Este pedido não está no status certo para esta confirmação.",
  recebimento_malformado: "Recebimento malformado. Confira os campos.",
  consentimento_obrigatorio: "Registre como o cliente concordou (meio, data e descrição de pelo menos 10 caracteres) e confirme.",
  mesmo_pedido: "Escolha outro pedido: a aplicação precisa de dois pedidos diferentes.",
  valor_acima_do_disponivel: "Valor maior que o disponível no pedido de origem",
  valor_acima_do_devido_destino: "Valor maior que o que falta no pedido de destino",
  destino_cancelado: "O pedido de destino está cancelado.",
  titulares_diferentes: "Os pedidos têm titulares diferentes",
  declaracao_obrigatoria: "Justifique a entrega sem quitação (pelo menos 10 caracteres): fica registrada com a confirmação.",
} as const

export type MotivoRecusa = keyof typeof MENSAGEM_DO_MOTIVO

/**
 * Fatos que o banco registra com confirmação explícita: um lançamento igual a
 * outro (dois pagamentos iguais no mesmo dia podem ser reais) e saídas maiores
 * que os recebimentos (o banco pode ter devolvido a mais).
 */
/** HIG-19: o livro do pedido mudou depois que a tela foi aberta (nada foi gravado). */
export const LIVRO_DESATUALIZADO =
  "Os pagamentos deste pedido mudaram depois que a tela foi aberta. Nada foi gravado. A tela foi atualizada: confira os valores e envie de novo."

export const CONFIRMAVEIS: readonly MotivoRecusa[] = ["lancamento_igual", "saida_maior_que_liquido", "anulacao_inconsistente"]

export function mensagemDoMotivo(motivo: string | null | undefined, detalhe?: string | null): string {
  if (motivo && Object.hasOwn(MENSAGEM_DO_MOTIVO, motivo)) {
    const base = MENSAGEM_DO_MOTIVO[motivo as MotivoRecusa]
    if (motivo === "transacao_ja_registrada" && detalhe) return `${base} (pedido ${detalhe}).`
    if ((motivo === "valor_acima_do_disponivel" || motivo === "valor_acima_do_devido_destino") && detalhe) {
      return `${base} (até ${formatBRL(Number(detalhe))}).`
    }
    if (motivo === "titulares_diferentes" && detalhe) return `${base} (destino: ${detalhe}): confirme que o dono do valor autorizou.`
    if (motivo === "entrada_insuficiente" && detalhe) return `${base} Faltam ${formatBRL(Number(detalhe))}.`
    if (motivo === "restante_pendente" && detalhe) return `${base} Faltam ${formatBRL(Number(detalhe))}.`
    if (motivo === "transacao_ja_registrada" || motivo === "valor_acima_do_disponivel" || motivo === "valor_acima_do_devido_destino" || motivo === "titulares_diferentes") return `${base}.`
    return base
  }
  return "O banco recusou o lançamento."
}

/**
 * Valor digitado em reais ("1.234,56", "12,5", "12.50", "30") em centavos, ou
 * null se não for um valor positivo com até 2 casas.
 */
export function lerValor(texto: string): number | null {
  const t = texto.trim().replace(/^R\$\s*/i, "")
  let normal: string
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) normal = t.replace(/\./g, "").replace(",", ".")
  else if (/^\d+(,\d{1,2})?$/.test(t)) normal = t.replace(",", ".")
  else if (/^\d+\.\d{1,2}$/.test(t)) normal = t
  else return null
  const partes = normal.split(".")
  const inteiro = partes[0] ?? ""
  const dec = partes[1] ?? ""
  if (inteiro.length > 8) return null
  const centavos = Number(inteiro) * 100 + Number(dec.padEnd(2, "0"))
  return Number.isSafeInteger(centavos) && centavos > 0 ? centavos : null
}

/** O identificador do PIX (fim a fim, ou da devolução): 32 caracteres, uma letra, 20 números e 11 letras ou números. */
export const FORMATO_ID_PIX = /^[A-Z][0-9]{20}[A-Za-z0-9]{11}$/

/** É o código do pedido ou o txid (o mesmo em todo pagamento do pedido), e não o identificador de uma transação? */
export function pareceTxid(id: string, pedido: { codigo: string; txid: string | null }): boolean {
  const t = id.trim().toUpperCase()
  return /^PED-?[A-Z0-9]{8}$/.test(t) || t === pedido.codigo.toUpperCase() || (!!pedido.txid && t === pedido.txid.toUpperCase())
}

export type CamposLancamento = {
  valor: string
  data: string
  meio: string
  idTransacao: string
  observacao: string
}

export type LeituraLancamento =
  | { ok: true; valorCentavos: number; data: string; meio: Meio; idTransacao: string | null; observacao: string | null }
  | { ok: false; erros: Partial<Record<keyof CamposLancamento, string>> }

/**
 * Confere o formulário antes de enviar (o banco confere de novo). Nada vem
 * preenchido: valor, data e meio são obrigatórios.
 */
export function lerLancamento(
  c: CamposLancamento,
  ctx: { meios: Meio[]; hoje: string; pedido: { codigo: string; txid: string | null } }
): LeituraLancamento {
  const erros: Partial<Record<keyof CamposLancamento, string>> = {}
  const valorCentavos = lerValor(c.valor)
  if (valorCentavos === null) erros.valor = "Informe o valor (por exemplo, 25,00)."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.data) || Number.isNaN(Date.parse(c.data))) erros.data = "Informe a data em que aconteceu no banco."
  else if (c.data > ctx.hoje) erros.data = "A data não pode ser no futuro."
  const meio = c.meio as Meio
  if (!ctx.meios.includes(meio)) erros.meio = "Escolha o meio."
  const observacao = c.observacao.trim() || null
  if (meio === "outro" && (observacao?.length ?? 0) < 3) erros.observacao = "Descreva o meio na observação."
  const idTransacao = c.idTransacao.trim() || null
  if (idTransacao) {
    if (pareceTxid(idTransacao, ctx.pedido)) erros.idTransacao = MENSAGEM_DO_MOTIVO.txid_nao_e_transacao
    else if ((meio === "pix" || meio === "devolucao_pix") && !FORMATO_ID_PIX.test(idTransacao)) erros.idTransacao = MENSAGEM_DO_MOTIVO.id_transacao_formato
    else if (idTransacao.length > 64) erros.idTransacao = "Identificador longo demais."
  }
  if (Object.keys(erros).length > 0 || valorCentavos === null) return { ok: false, erros }
  return { ok: true, valorCentavos, data: c.data, meio, idTransacao, observacao }
}

/** Ids dos lançamentos anulados. */
export function anulados(movimentos: Movimento[]): Set<string> {
  return new Set(movimentos.filter((m) => m.tipo === "anulacao" && m.anula_id).map((m) => m.anula_id as string))
}

/**
 * Um PIX que ainda pode ser devolvido neste pedido (função pix_devolviveis do
 * banco): os dele e os do pedido de onde um valor foi aplicado nele (39c-2b),
 * com quanto resta de cada um. Decisão: preferir a devolução pelo PIX original.
 */
export type PixDevolvivel = { id: string; pedido: string; proprio: boolean; data: string; valor: number; id_transacao: string | null; resta: number }

/** O que está disponível para aplicar em outro pedido: num cancelado, todo o líquido; num ativo, só o excedente. */
export function disponivelParaAplicar(s: Pick<SituacaoFinanceira, "status" | "liquido" | "total">): number {
  const d = Number(s.liquido) - (s.status === "cancelled" ? 0 : Number(s.total))
  return d > 0 ? Math.round(d * 100) / 100 : 0
}

export type LinhaConciliacao = Movimento & { codigo: string; anulado: boolean }

/**
 * Resumo para conferir contra o extrato: só os movimentos externos (recebimento
 * e saída) não anulados entram nos totais, por dia e por meio. Os anulados
 * aparecem à parte, para a auditoria. Transferências internas entre pedidos
 * (39c-2b) não entram: não passam pelo banco.
 */
export function resumoDaConciliacao(linhas: LinhaConciliacao[]) {
  const validas = linhas.filter((l) => !l.anulado && (l.tipo === "recebimento" || l.tipo === "saida"))
  const porDia = new Map<string, { entradas: number; saidas: number }>()
  const porMeio = new Map<string, { entradas: number; saidas: number }>()
  let entradas = 0
  let saidas = 0
  for (const l of validas) {
    const c = Math.round(Number(l.valor) * 100)
    const dia = porDia.get(l.data_no_banco ?? "") ?? { entradas: 0, saidas: 0 }
    const meio = porMeio.get(l.meio ?? "") ?? { entradas: 0, saidas: 0 }
    if (l.tipo === "recebimento") {
      entradas += c
      dia.entradas += c
      meio.entradas += c
    } else {
      saidas += c
      dia.saidas += c
      meio.saidas += c
    }
    porDia.set(l.data_no_banco ?? "", dia)
    porMeio.set(l.meio ?? "", meio)
  }
  return {
    entradas,
    saidas,
    porDia: [...porDia.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([dia, v]) => ({ dia, ...v })),
    porMeio: [...porMeio.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([meio, v]) => ({ meio, ...v })),
    semIdentificador: validas.filter((l) => !l.id_transacao).length,
    anulados: linhas.filter((l) => l.anulado).length,
  }
}

/** O dia (AAAA-MM-DD) em São Paulo, a partir do horário do servidor. */
export function diaEmSaoPaulo(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}
