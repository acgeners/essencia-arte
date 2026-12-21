# Bugs conhecidos

Testes que confirmam um comportamento ERRADO de hoje, exatamente, cada um com o
ID da pendência (DIAGNOSTICO-E-PLANO.md). Não entram em `pnpm test`; rodam à
parte com `pnpm bugs:abertos`. "passed" aqui quer dizer "o bug continua aberto".

Quando um bug é corrigido, o teste sai daqui e vira teste de regressão em
`tests/unit`, com o comportamento certo.

Vazio desde 2026-12-21: o COE-40 (a busca tratava %, _ e * como curingas,
achado pelo `test:vitrine` em 2026-12-15) virou regressão em
`tests/unit/busca.test.ts`. Atenção ao trazer um teste para cá: o falso banco
precisa acompanhar a consulta. O do COE-40 parou de exercitar o bug quando a
onda 3 acrescentou um filtro (`.eq`) que ele não tinha, e passou a falhar por
outro motivo, sem que ninguém notasse (a pasta não entra na CI).

Antes, vazio desde o item 38 (2026-12-12): os cinco que estavam aqui (COE-22 acento no
nome, COE-22 acento na cidade, COE-22 celular sem +55, COE-23 e COE-24) viraram
regressões em `tests/unit/pix.test.ts`, `tests/unit/precos.test.ts` e
`tests/unit/checkout.test.ts`.
