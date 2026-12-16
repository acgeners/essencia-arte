# Bugs conhecidos

Testes que confirmam um comportamento ERRADO de hoje, exatamente, cada um com o
ID da pendência (DIAGNOSTICO-E-PLANO.md). Não entram em `pnpm test`; rodam à
parte com `pnpm bugs:abertos`. "passed" aqui quer dizer "o bug continua aberto".

Quando um bug é corrigido, o teste sai daqui e vira teste de regressão em
`tests/unit`, com o comportamento certo.

Aberto desde 2026-12-15: COE-40, a busca trata % e _ como curingas
(`busca-curingas.test.ts`, achado pelo `test:vitrine`).

Antes disso, vazio desde o item 38 (2026-12-12): os cinco que estavam aqui (COE-22 acento no
nome, COE-22 acento na cidade, COE-22 celular sem +55, COE-23 e COE-24) viraram
regressões em `tests/unit/pix.test.ts`, `tests/unit/precos.test.ts` e
`tests/unit/checkout.test.ts`.
