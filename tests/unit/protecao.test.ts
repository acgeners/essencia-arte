// Item 39b: a rotina de limpeza no painel distingue aguardando a primeira
// execução, funcionamento comprovado e falha ou atraso.
import { describe, expect, it } from "vitest"
import { avaliarLimpeza } from "@/lib/checkout/protecao"

const agora = "2026-12-14T12:00:00.000Z"
const h = (horas: number) => new Date(Date.parse(agora) - horas * 3_600_000).toISOString()
const base = { agora, registro_mais_antigo: null, limpeza: { tarefa: true, ativa: true, agendador: true, execucoes: 0 } }

describe("rotina de limpeza", () => {
  it.each([
    ["nunca rodou, agendada, agendador ativo", base, "aguardando_primeira"],
    ["sucesso há 1 h", { ...base, limpeza: { ...base.limpeza, execucoes: 3, ultimo_sucesso: h(1) } }, "comprovada"],
    ["sucesso há 3 h (atrasada)", { ...base, limpeza: { ...base.limpeza, execucoes: 3, ultimo_sucesso: h(3) } }, "falha"],
    ["falha depois do último sucesso", { ...base, limpeza: { ...base.limpeza, execucoes: 3, ultimo_sucesso: h(2), ultima_falha: h(1) } }, "falha"],
    ["rodou, mas nunca com sucesso", { ...base, limpeza: { ...base.limpeza, execucoes: 2, ultima_falha: h(1) } }, "falha"],
    ["agendador parado (nunca vai rodar)", { ...base, limpeza: { ...base.limpeza, agendador: false } }, "falha"],
    ["rotina desligada", { ...base, limpeza: { ...base.limpeza, ativa: false } }, "falha"],
    ["sem rotina", { ...base, limpeza: { tarefa: false } }, "falha"],
    ["dados com mais de 72 h, mesmo aguardando", { ...base, registro_mais_antigo: h(75) }, "falha"],
  ])("%s → %s", (_nome, estado, esperado) => {
    expect(avaliarLimpeza(estado).situacao).toBe(esperado)
  })
})
