"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { NAO_AUTORIZADO, requireAdmin } from "@/server/auth"
import { mensagemDosErros, validarProduto, type CampoDoProduto, type DadosDoProdutoValidos } from "@/lib/catalogo/produto"
import { mensagemDoCatalogo } from "@/lib/catalogo/mensagens"
import { ehSituacao, podeMudar } from "@/lib/catalogo/situacao"
import { destinoDosEnvios, ordenarImagens } from "@/lib/catalogo/imagens"
import { podeTerGravado, type ErroBanco } from "@/lib/supabase/erros"
import type { Json } from "@/types/database"
import { configuracaoVazia, copiarConfiguracao } from "@/lib/montagem/editor"
import { TIPOS_BIBLIOTECA } from "@/lib/montagem/configuracao"
import { lerPadrao } from "@/server/queries/admin/padroes"
import { PRODUTO_ALTERADO_EM_OUTRA_TELA, versaoLida } from "@/server/catalogo/produto-atual"
import { enviarImagens, limparImagensDescartadas, registrarEnvios, type ImagemEnviada } from "@/server/catalogo/imagens"
import { ferramentaDasFotosLigada } from "@/server/ia/configuracao"
import { reconhecerGeradas, registrarGeradas, type Reconhecimento } from "@/server/ia/procedencia"

/** Onda 3: falha de comunicação com o banco; a mudança pode ter acontecido. */
const INCERTO = "Não deu para confirmar a gravação. Recarregue a página para ver a situação atual antes de tentar de novo."

/** A limpeza das imagens, depois da resposta (a fila do banco guarda o que faltar). */
function limparDepois() {
  after(async () => {
    try {
      const r = await limparImagensDescartadas()
      if (r.falha) console.error("imagens: limpeza parcial:", r.falha)
    } catch (e) {
      console.error("imagens: limpeza interrompida:", e instanceof Error ? e.message : "erro")
    }
  })
}

/**
 * Depois de uma gravação do produto com arquivos enviados (onda 3, §8): o
 * resultado decide o que fazer com eles. Sucesso: nada (o produto os usa) e a
 * fila é processada (as imagens retiradas). Recusa definitiva do banco (nada
 * gravado): os enviados viram órfãos certos, registrados e removidos. Resultado
 * incerto: registrados como possíveis órfãos e preservados.
 */
async function depoisDaGravacao(erro: ErroBanco | null, incerto: boolean, enviadas: ImagemEnviada[]) {
  const destino = destinoDosEnvios(erro, incerto)
  if (destino === "no_produto") return limparDepois()
  await registrarEnvios(enviadas.map((e) => e.caminho), destino)
  // O incerto fica preservado: a limpeza nunca o remove sozinha.
  if (destino === "envio_sem_gravacao") limparDepois()
}

/**
 * O formulário do produto não edita vínculo nenhum (onda 1b, item 4).
 *   - Cores, glitters, cores do tassel, adicionais e materiais se marcam na
 *     Personalização (F3).
 *   - A entrega por produto não tem efeito na loja (COE-13): a seção virou uma nota,
 *     e os vínculos de entrega já gravados ficam como estão.
 * Sem tipos editados e sem diferença, salvar_produto não cria nem apaga vínculo.
 */
const TIPOS_DO_FORMULARIO: string[] = []

type DadosDoProduto = DadosDoProdutoValidos & {
  images: string[]
  /** Só no produto novo (D3: vazia). Na edição, o banco mantém a atual e sobe a versão. */
  personalizacao?: Json
  /** Onda 4: o produto novo segue o padrão da categoria (a versão do padrão que a tela mostrou). */
  seguir_padrao?: number
  /** Onda 4: a cópia do padrão (os vínculos da personalização dele). */
  vinculos_adicionar?: string[]
}

/** Os campos obrigatórios, validados como na tela (src/lib/catalogo/produto.ts). */
function lerFormulario(formData: FormData):
  | { ok: true; dados: DadosDoProdutoValidos }
  | { ok: false; erro: string; erros: Partial<Record<CampoDoProduto, string>> } {
  const lido = validarProduto({
    nome: formData.get("name"),
    preco: formData.get("basePrice"),
    prazoMinimo: formData.get("productionDaysMin"),
    prazoMaximo: formData.get("productionDaysMax"),
    categoria: formData.get("categoryId"),
    descricao: formData.get("descricao"),
  })
  return lido.ok ? lido : { ok: false, erro: mensagemDosErros(lido.erros), erros: lido.erros }
}

/**
 * As imagens novas do formulário (2026-12-22): uma recusa (tipo, tamanho ou o
 * Storage) interrompe a gravação com a mensagem, antes de salvar_produto. O que
 * pode ter chegado ao Storage (os enviados e o da recusa) vira órfão certo,
 * porque nenhum produto o usa, e sai na limpeza da onda 3 (reserva sob a trava,
 * lápide). Depois do envio completo, valem os destinos de depoisDaGravacao.
 *
 * Edição com IA (2026-12-29): antes do envio, o servidor reconhece as versões geradas
 * (pela impressão digital registrada na geração, ou pelo manifesto da OpenAI), que
 * vão com o prefixo ia-; depois da gravação, cada uma fica ligada à geração.
 */
async function imagensNovas(formData: FormData, conta: string): Promise<{ ok: true; enviadas: ImagemEnviada[]; reconhecidas: Reconhecimento[] } | { ok: false; erro: string }> {
  const files = formData.getAll("imageFiles").filter((f): f is File => f instanceof File)
  const reconhecidas = await reconhecerGeradas(conta, files, { consultarRegistro: ferramentaDasFotosLigada() })
  const r = await enviarImagens(files, { geradas: reconhecidas.map((x) => x.gerada) })
  if (r.ok) return { ...r, reconhecidas }
  if (r.orfas.length > 0) {
    await registrarEnvios(r.orfas, "envio_sem_gravacao")
    limparDepois()
  }
  return { ok: false, erro: r.erro }
}

/** salvar_produto, com a falha de comunicação separada (pode ter gravado). */
async function salvarComResultado(...args: Parameters<typeof salvar>) {
  try {
    const { data, error } = await salvar(...args)
    return { data, error, incerto: false }
  } catch (e) {
    console.error("salvar_produto: falha de comunicação:", e instanceof Error ? e.message : "erro")
    return { data: null, error: null, incerto: true }
  }
}

/**
 * Bloco F (§17.1): produto e vínculos numa transação só (salvar_produto), em vez
 * das três gravações separadas de antes (A5). Uma leitura da loja nunca vê o
 * produto pela metade, e uma falha não deixa vínculos incompletos.
 *
 * F3 (migration 20261223000000): na edição, a versão que a tela leu vai junto
 * (EA009 se outra tela gravou depois) e o banco sobe a versão da configuração
 * (src/server/catalogo/produto-atual.ts). Desde a onda 1b, o formulário não manda
 * vínculo nenhum.
 */
async function salvar(
  supabase: NonNullable<Awaited<ReturnType<typeof requireAdmin>>>["supabase"],
  id: string | null,
  dados: DadosDoProduto,
  versaoEsperada?: number,
  tipos: string[] = TIPOS_DO_FORMULARIO
) {
  return supabase.rpc("salvar_produto", {
    p_produto: id as string,
    p_dados: dados,
    p_tipos_editados: tipos,
    ...(versaoEsperada !== undefined ? { p_versao_esperada: versaoEsperada } : {}),
  })
}

export async function createProduct(formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro, erros: lido.erros }

  // Onda 4: numa categoria com padrão, a tela escolhe como a personalização começa:
  // seguindo o padrão (o banco confere a versão que a tela mostrou), como cópia dele
  // (ids novos e as opções dele; personalização própria) ou vazia (D3).
  const modo = formData.get("modoPersonalizacao")
  let personalizacao: Pick<DadosDoProduto, "personalizacao" | "seguir_padrao" | "vinculos_adicionar"> = { personalizacao: configuracaoVazia() as unknown as Json }
  let tipos = TIPOS_DO_FORMULARIO
  if (modo === "seguir") {
    const versaoDoPadrao = versaoLida(formData.get("versaoDoPadrao"))
    if (versaoDoPadrao === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }
    personalizacao = { seguir_padrao: versaoDoPadrao }
  } else if (modo === "copiar") {
    const padrao = await lerPadrao(admin.supabase, lido.dados.category_id).catch(() => null)
    if (!padrao) return { success: false, error: "O padrão da categoria não foi encontrado (pode ter sido removido). Recarregue a página. Nada foi alterado." }
    personalizacao = { personalizacao: copiarConfiguracao(padrao.config, 1) as unknown as Json, vinculos_adicionar: padrao.vinculos }
    tipos = [...TIPOS_BIBLIOTECA]
  }

  const envio = await imagensNovas(formData, admin.user.id)
  if (!envio.ok) return { success: false, error: envio.erro }
  const { enviadas } = envio
  // D3: produto novo começa sem personalização (o editor oferece copiar de outro).
  // Onda 3: nasce rascunho (o padrão da coluna); só vai para a loja publicado.
  const images = ordenarImagens(formData.getAll("ordemImagens"), [], enviadas.map((e) => e.url))
  const { data, error, incerto } = await salvarComResultado(admin.supabase, null, {
    ...lido.dados, images, ...personalizacao,
  }, undefined, tipos)
  await depoisDaGravacao(error, incerto, enviadas)
  if (incerto) return { success: false, error: INCERTO }
  if (error) return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }
  await registrarGeradas(admin.user.id, enviadas.map((e) => e.caminho), envio.reconhecidas)

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  return { success: true, id: typeof data === "string" ? data : null }
}

export async function updateProduct(id: string, formData: FormData) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const lido = lerFormulario(formData)
  if (!lido.ok) return { success: false, error: lido.erro, erros: lido.erros }

  const versao = versaoLida(formData.get("versaoPersonalizacao"))
  if (versao === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }

  const existentes = (formData.getAll("existingImageUrls") as string[]).filter(Boolean)
  const envio = await imagensNovas(formData, admin.user.id)
  if (!envio.ok) return { success: false, error: envio.erro }
  const { enviadas } = envio
  // A ordem da tela (capa primeiro), com as novas onde a tela as pôs.
  const images = ordenarImagens(formData.getAll("ordemImagens"), existentes, enviadas.map((e) => e.url))
  // As imagens retiradas entram na fila do banco na mesma transação (gatilho).
  const { error, incerto } = await salvarComResultado(admin.supabase, id, { ...lido.dados, images }, versao)
  await depoisDaGravacao(error, incerto, enviadas)
  if (incerto) return { success: false, error: INCERTO }
  if (error) {
    if (error.code === "EA009") return { success: false, error: PRODUTO_ALTERADO_EM_OUTRA_TELA }
    return { success: false, error: mensagemDoCatalogo(error, "salvar_produto") }
  }
  await registrarGeradas(admin.user.id, enviadas.map((e) => e.caminho), envio.reconhecidas)

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  revalidatePath(`/produto/${id}`)
  return { success: true }
}

/**
 * Onda 3: publicar, arquivar ou restaurar, com o estado que a tela conferiu (a
 * situação e a versão da configuração que ela mostrou). Outra tela mudou o
 * produto: EA009, nada muda. As regras (transição, imagem) são as do banco.
 */
export async function alterarSituacaoProduto(id: string, de: string, para: string, versao: unknown) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const v = versaoLida(versao)
  if (!ehSituacao(de) || !ehSituacao(para) || !podeMudar(de, para) || v === null) {
    return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }
  }
  let resposta
  try {
    resposta = await admin.supabase.rpc("alterar_situacao_produto", { p_produto: id, p_de: de, p_para: para, p_versao_esperada: v })
  } catch {
    return { success: false, error: INCERTO }
  }
  const { error } = resposta
  if (error) return { success: false, error: podeTerGravado(error) ? INCERTO : mensagemDoCatalogo(error, "mudar_situacao") }

  revalidatePath("/")
  revalidatePath("/admin/produtos")
  revalidatePath(`/produto/${id}`)
  return { success: true }
}

/**
 * Exclusão definitiva (onda 3): só rascunho ou arquivado, sem pedido, com a versão
 * que a tela mostrou. As imagens do produto entram na fila do banco na mesma
 * transação; o Storage é limpo depois, só do que nenhum outro produto usa.
 */
export async function excluirProduto(id: string, versao: unknown) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO
  const v = versaoLida(versao)
  if (v === null) return { success: false, error: "Recarregue a página e tente de novo. Nada foi alterado." }
  let resposta
  try {
    resposta = await admin.supabase.rpc("excluir_produto", { p_produto: id, p_versao_esperada: v })
  } catch {
    return { success: false, error: INCERTO }
  }
  const { error } = resposta
  if (error) return { success: false, error: podeTerGravado(error) ? INCERTO : mensagemDoCatalogo(error, "excluir_produto") }

  limparDepois()
  revalidatePath("/")
  revalidatePath("/admin/produtos")
  revalidatePath(`/produto/${id}`)
  return { success: true }
}

export async function createCategory(name: string) {
  const admin = await requireAdmin()
  if (!admin) return NAO_AUTORIZADO

  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")

  const { supabase } = admin
  const { data, error } = await supabase
    .from("categories")
    .insert({ name, slug })
    .select("id, name")
    .single()

  if (error) {
    return { success: false as const, error: mensagemDoCatalogo(error, "salvar_categoria") }
  }

  revalidatePath("/admin/produtos")
  return { success: true as const, category: data }
}
