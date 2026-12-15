/**
 * Modo demonstração (portfólio, decisão da Ana em 2026-12-15; docs/PLANO-PORTFOLIO.md §3).
 *
 * Com NEXT_PUBLIC_MODO_DEMONSTRACAO=1, a loja continua navegável de ponta a
 * ponta (vitrine, montagem, sacola, checkout e um pagamento simulado), mas nada
 * sai do site:
 *   - o servidor não grava pedido (finalizarCompra recusa; simularCompra só valida);
 *   - nenhum PIX é gerado nem mostrado (conferirConfiguracaoPix falha de propósito);
 *   - nenhum link abre conversa no WhatsApp (whatsappUrl leva a /demonstracao);
 *   - não há cadastro de clientes (signup recusa).
 * Sem a variável, ou com outro valor, tudo funciona como loja: os fluxos
 * comerciais continuam inteiros e os testes locais os exercitam.
 *
 * A variável entra no código no build (NEXT_PUBLIC_, inclusive no navegador):
 * mudou, refaça o deploy. A trava do banco (configuracao_loja.modo_demonstracao,
 * EA008) vale para qualquer versão do app, inclusive deployments antigos.
 */
export function emDemonstracao(env?: Record<string, string | undefined>): boolean {
  // O acesso literal a process.env.NEXT_PUBLIC_… é o que o Next troca pelo valor no build.
  const valor = env ? env.NEXT_PUBLIC_MODO_DEMONSTRACAO : process.env.NEXT_PUBLIC_MODO_DEMONSTRACAO
  return valor === "1"
}

/** Página que explica a demonstração (e destino dos links de WhatsApp nela). */
export const PAGINA_DEMONSTRACAO = "/demonstracao"

/** Aviso do checkout na demonstração. */
export const COMPRA_EM_DEMONSTRACAO =
  "Loja de demonstração: os dados de exemplo já estão preenchidos (não use dados reais). Nada é gravado nem cobrado: \"Confirmar e pagar\" mostra o pagamento simulado."

/** Recusa da compra de verdade no modo demonstração (no app ou pela trava do banco, EA008). */
export const PEDIDOS_EM_DEMONSTRACAO =
  "Esta é uma loja de demonstração: nenhum pedido é gravado e nenhum pagamento é cobrado. Nada foi gravado."

export const CADASTRO_EM_DEMONSTRACAO =
  "O cadastro está desativado nesta loja de demonstração: nenhum dado pessoal é coletado."

/**
 * Dados de exemplo do checkout na demonstração: o visitante não precisa digitar
 * os seus. O e-mail usa example.com, domínio reservado para exemplos (RFC 2606).
 * Nada disso é gravado nem enviado a ninguém.
 */
export const CLIENTE_DE_EXEMPLO = {
  name: "Cliente de Demonstração",
  phone: "(11) 90000-0000",
  email: "cliente@example.com",
  notes: "",
}
