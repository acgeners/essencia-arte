/**
 * Os tipos de opção em português, para o painel (etapa 5, entrega 4). O Estoque mostrava o
 * nome interno ("packaging", "extra"), embora o UI-9 estivesse marcado como resolvido: a
 * tradução existia só na lista de Opções. Agora as duas telas usam este mapa.
 */
const TIPOS: Record<string, { um: string; grupo: string }> = {
  color: { um: "Cor", grupo: "Cores" },
  glitter: { um: "Glitter", grupo: "Glitters" },
  tassel_color: { um: "Cor do tassel", grupo: "Cores do tassel" },
  extra: { um: "Adicional", grupo: "Adicionais" },
  material: { um: "Material", grupo: "Materiais" },
  packaging: { um: "Embalagem", grupo: "Embalagens" },
  shipping: { um: "Forma de envio", grupo: "Formas de envio" },
}

/** O nome do tipo para um item ("Embalagem") ou para um grupo ("Embalagens"). Um tipo desconhecido vira "Outro". */
export function nomeDoTipo(tipo: string | null | undefined, forma: "um" | "grupo" = "um"): string {
  const t = tipo ? TIPOS[tipo] : undefined
  return t ? t[forma] : forma === "grupo" ? "Outros" : "Outro"
}
