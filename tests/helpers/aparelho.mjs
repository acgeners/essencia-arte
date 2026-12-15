// HIG-22: preparar o "aparelho" (localStorage da sacola e das compras) sem
// corrida com o app. Antes, os testes abriam a página, gravavam e recarregavam;
// nesse meio-tempo o app (que grava a sacola ao carregar e ao reconciliar as
// compras) podia gravar o próprio estado por cima do que o teste gravou. Aqui a
// gravação entra por addInitScript, ANTES de qualquer script do app na próxima
// navegação, e uma vez só por chamada: uma marca no sessionStorage impede
// regravar nas recargas seguintes, que o teste usa para conferir o que o app
// guardou. Nenhuma espera fixa.
import { randomUUID } from "node:crypto"

const SACOLA = "essencia-arte-cart"
const COMPRAS = "essencia-arte-compras"

/**
 * Agenda a gravação para a próxima navegação da aba `p`.
 *   sacola: { items, delivery } grava; null apaga; ausente não mexe.
 *   compras: lista grava; null apaga; ausente não mexe.
 *   acrescentar: uma linha posta no fim da sacola já gravada (simula outra aba).
 */
export async function gravarAntesDoApp(p, { sacola, compras, acrescentar } = {}) {
  await p.addInitScript(
    (a) => {
      if (!/^https?:$/.test(location.protocol)) return
      if (sessionStorage.getItem(a.marca)) return
      sessionStorage.setItem(a.marca, "1")
      if (a.mexeSacola) {
        if (a.sacola) localStorage.setItem(a.SACOLA, JSON.stringify({ state: a.sacola, version: 1 }))
        else localStorage.removeItem(a.SACOLA)
      }
      if (a.acrescentar) {
        const v = JSON.parse(localStorage.getItem(a.SACOLA) ?? "null") ?? { state: { items: [], delivery: null }, version: 1 }
        v.state.items.push(a.acrescentar)
        localStorage.setItem(a.SACOLA, JSON.stringify(v))
      }
      if (a.mexeCompras) {
        if (a.compras) localStorage.setItem(a.COMPRAS, JSON.stringify({ versao: 1, compras: a.compras }))
        else localStorage.removeItem(a.COMPRAS)
      }
    },
    {
      marca: `preparo-${randomUUID()}`,
      SACOLA,
      COMPRAS,
      sacola: sacola ?? null,
      compras: compras ?? null,
      acrescentar: acrescentar ?? null,
      mexeSacola: sacola !== undefined,
      mexeCompras: compras !== undefined,
    }
  )
}

/** Agenda a gravação e abre `url`: o app já carrega com ela. */
export async function abrirComAparelho(p, url, dados = {}) {
  await gravarAntesDoApp(p, dados)
  await p.goto(url)
}
