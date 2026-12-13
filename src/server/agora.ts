/**
 * O horário de referência para as regras de prazo (item 39a): o relógio do
 * servidor (Vercel, sincronizado), e nunca o do navegador, que o usuário pode
 * mudar. Usado só por componentes e ações do servidor; as páginas do painel são
 * dinâmicas (sessão do admin), então a hora é lida a cada requisição.
 */
export function agoraDoServidor(): Date {
  return new Date()
}
