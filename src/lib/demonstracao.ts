/**
 * Modo demonstração (portfólio, decisão da Ana em 2026-12-15; docs/PLANO-PORTFOLIO.md §3).
 *
 * Com MODO_DEMONSTRACAO=1, a loja continua navegável de ponta a ponta
 * (vitrine, montagem, sacola, checkout e um pagamento simulado), mas nada sai
 * do site:
 *   - o servidor não grava pedido (finalizarCompra recusa; simularCompra só valida);
 *   - nenhum PIX é gerado nem mostrado (conferirConfiguracaoPix falha de propósito);
 *   - nenhum link abre conversa no WhatsApp (whatsappUrl leva a /demonstracao);
 *   - não há cadastro de clientes (signup recusa).
 * Sem a variável, ou com "" ou "0", tudo funciona como loja: os fluxos
 * comerciais continuam inteiros e os testes locais os exercitam.
 *
 * Uma fonte só (HIG-20). Quem decide é o SERVIDOR, em tempo de execução: a
 * variável não tem o prefixo NEXT_PUBLIC_, então o Next nunca a troca pelo
 * valor do build (com o prefixo, troca até no acesso process.env[nome], como a
 * publicação mostrou). O layout raiz, dinâmico, grava a decisão no <html>
 * (ATRIBUTO_MODO), e o NAVEGADOR só lê esse atributo. Servidor e navegador não
 * divergem na hidratação, mesmo com o build e a execução configurados de forma
 * diferente.
 *
 * Transição: enquanto a Vercel só tiver o nome antigo, NEXT_PUBLIC_MODO_DEMONSTRACAO,
 * vale o valor dele (lido só aqui, no servidor; um teste confere que nenhum
 * outro arquivo o lê). Depois de criar MODO_DEMONSTRACAO na Vercel, apagar o
 * nome antigo e este recurso (docs/PROCEDIMENTO-MODO-DEMONSTRACAO.md).
 *
 * A trava do banco (configuracao_loja.modo_demonstracao, EA008) vale para
 * qualquer versão do app, inclusive deployments antigos.
 */
const VARIAVEL = "MODO_DEMONSTRACAO"

/** Atributo do <html> com a decisão do servidor: "1" demonstração, "0" loja comum. */
export const ATRIBUTO_MODO = "data-modo-demonstracao"

/**
 * Na dúvida, demonstração: só a ausência da variável (ou "" ou "0") deixa a
 * loja vender. Um valor digitado errado ("true", "sim", " 1") nunca reabre as compras.
 */
export function valorLigaDemonstracao(valor: string | undefined): boolean {
  const v = (valor ?? "").trim()
  return v !== "" && v !== "0"
}

/**
 * O modo da loja. No servidor (componentes, ações, consultas e a renderização
 * dos componentes de navegador), MODO_DEMONSTRACAO em tempo de execução, ou,
 * sem ela, o nome antigo (transição). Com `env`, as variáveis desse ambiente
 * (testes e conferências). No navegador, a decisão do servidor gravada no
 * <html>; sem o atributo, demonstração.
 */
export function emDemonstracao(env?: Record<string, string | undefined>): boolean {
  if (env) return valorLigaDemonstracao(env[VARIAVEL] ?? env.NEXT_PUBLIC_MODO_DEMONSTRACAO)
  if (typeof window === "undefined") {
    const atual = process.env[VARIAVEL]
    return valorLigaDemonstracao(atual !== undefined ? atual : process.env.NEXT_PUBLIC_MODO_DEMONSTRACAO)
  }
  return document.documentElement.getAttribute(ATRIBUTO_MODO) !== "0"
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
 * SEC-19: na demonstração, contas que já existem não alteram dados pessoais.
 * O app recusa (aqui), o banco também (EA008, migration 20261221000000), e só a
 * administração entra (o login de quem não é administração é desfeito).
 */
export const CONTA_EM_DEMONSTRACAO =
  "Nesta loja de demonstração, os dados da conta não são alterados. Nada foi gravado."

export const ENTRADA_EM_DEMONSTRACAO =
  "Nesta loja de demonstração, a área do cliente está desativada: só a administração entra."

/** Quem é administração, pelo app_metadata do Auth (o mesmo que o banco usa em is_admin()). */
export function ehAdministracao(usuario: { app_metadata?: Record<string, unknown> | null } | null | undefined): boolean {
  return usuario?.app_metadata?.role === "admin"
}

/**
 * Dados de exemplo do checkout na demonstração: o visitante não precisa digitar
 * os seus. O e-mail usa example.com, domínio reservado para exemplos (RFC 2606).
 * Nada disso é gravado nem enviado a ninguém.
 */
export const CLIENTE_DE_EXEMPLO: { name: string; phone: string; email: string; notes: string } = {
  name: "Cliente de Demonstração",
  phone: "(11) 90000-0000",
  email: "cliente@example.com",
  notes: "",
}

/**
 * Endereço de exemplo para a entrega pelos Correios na demonstração: o
 * visitante não digita o seu, e o CEP não é consultado fora do site (ViaCEP).
 * Rua inventada; CEP e cidade só para o cálculo do frete.
 */
export const ENDERECO_DE_EXEMPLO: {
  cep: string
  address: { street: string; number: string; complement: string; district: string; city: string; state: string }
} = {
  cep: "01001000",
  address: { street: "Rua de Demonstração", number: "100", complement: "", district: "Centro", city: "São Paulo", state: "SP" },
}
