/**
 * Cor neutra para uma amostra sem cor cadastrada.
 *
 * F4a (bloco F): acabou o recurso ao COLOR_MAP (a cor tirada do NOME da opção). As
 * cores e cores do tassel têm sempre a sua (options.cor_hex, obrigatória no banco
 * desde a migration 20261224000000); isto só cobre um dado inesperado, sem inventar
 * a cor pelo nome. É o cinza que a tabela antiga usava para nome desconhecido.
 */
export const COR_SEM_AMOSTRA = "#CCCCCC"
