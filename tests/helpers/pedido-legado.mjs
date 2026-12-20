// Pedidos no formato antigo (campos fixos e "extras", sem o instantâneo), para os
// testes sobre os pedidos que já existem. Desde o F4b (20261225000000), a
// create_order_from_cart só aceita o instantâneo; os pedidos antigos continuam nas
// tabelas e precisam continuar legíveis, canceláveis e devolvendo o estoque.
//
// Em vez de imitar as linhas à mão, usa o próprio código antigo: a função do F1
// (20261222000000), copiada do arquivo da migration para uma função TEMPORÁRIA da
// sessão (pg_temp.pedido_legado), com a mesma assinatura. Nada muda no esquema
// public. tests/compat/pedido-reversao.mjs confere que ela grava o mesmo que a
// função do F1 de verdade.
import { readFileSync } from "node:fs"

const F1 = readFileSync("supabase/migrations/20261222000000_personalizacao.sql", "utf8")
const ini = F1.indexOf("CREATE FUNCTION public.create_order_from_cart(")
const fim = F1.indexOf("$function$;", ini) + "$function$;".length
if (ini < 0 || fim < ini) throw new Error("função de pedido do F1 não encontrada na migration")

/** CREATE da função temporária com o código antigo (execute como o dono do banco). */
export const FUNCAO_LEGADA = F1.slice(ini, fim).replace(
  "CREATE FUNCTION public.create_order_from_cart(",
  "CREATE OR REPLACE FUNCTION pg_temp.pedido_legado(",
)
