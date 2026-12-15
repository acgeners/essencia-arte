#!/bin/sh
# Confere, neste clone, que a varredura de segredos antes do commit está
# ativa e funciona (SEC-16; README, "Varredura de segredos").
#
# O teste não mexe no índice, nos commits nem nos objetos do repositório:
# usa um índice e uma pasta de objetos temporários, apagados no fim. O
# segredo é sintético, gerado na hora, e o valor nunca é impresso.
#
# Uso: pnpm segredos:verificar   (ou: sh scripts/verificar-segredos.sh)

set -u
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

raiz="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "Rode dentro de um clone do projeto."
  exit 1
}
cd "$raiz" || exit 1
echo "Clone: $raiz"

falhas=0
ok() { echo "OK     $1"; }
falha() { echo "FALHA  $1"; falhas=$((falhas + 1)); }

# 1. Gitleaks instalado, na mesma versão do GitHub
versao_ci="$(sed -n 's/^ *GITLEAKS_VERSION: *"\([0-9.]*\)".*/\1/p' .github/workflows/segredos.yml 2>/dev/null)"
if command -v gitleaks >/dev/null 2>&1; then
  versao_local="$(gitleaks version 2>/dev/null)"
  if [ "$versao_local" = "$versao_ci" ]; then
    ok "Gitleaks $versao_local instalado, a mesma versão do GitHub"
  else
    ok "Gitleaks $versao_local instalado (aviso: o GitHub usa ${versao_ci:-?}; atualize um dos dois)"
  fi
else
  falha "Gitleaks não instalado (brew install gitleaks)"
fi

# 2. Hook ativado neste clone
caminho="$(git config --get core.hooksPath 2>/dev/null)"
if [ "$caminho" = ".githooks" ]; then
  ok "core.hooksPath = .githooks"
else
  falha "core.hooksPath = '${caminho:-não definido}' (rode: git config core.hooksPath .githooks)"
fi
if [ -x .githooks/pre-commit ]; then
  ok "hook .githooks/pre-commit presente e executável"
else
  falha "hook .githooks/pre-commit ausente ou sem permissão de execução"
fi

# 3. Teste do hook de verdade, como o git commit o chamaria
if [ "$falhas" -gt 0 ]; then
  falha "teste do hook não executado (corrija os itens acima)"
else
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT INT TERM
  mkdir "$tmp/objetos"
  objetos="$(cd "$(git rev-parse --git-common-dir)/objects" && pwd)"
  isolado() {
    GIT_INDEX_FILE="$tmp/indice" GIT_OBJECT_DIRECTORY="$tmp/objetos" \
      GIT_ALTERNATE_OBJECT_DIRECTORIES="$objetos" "$@"
  }

  isolado git read-tree HEAD
  if isolado git hook run pre-commit >/dev/null 2>&1; then
    ok "commit sem segredo é aceito"
  else
    falha "o hook recusou um commit sem segredo"
  fi

  token="gh""p_$(openssl rand -hex 18)"
  blob="$(printf 'token = "%s"\n' "$token" | isolado git hash-object -w --stdin)"
  isolado git update-index --add --cacheinfo "100644,$blob,verificacao-segredo-sintetico.txt"
  saida="$(isolado git hook run pre-commit 2>&1)"
  codigo=$?
  if [ "$codigo" -ne 0 ]; then
    ok "commit com segredo sintético é recusado"
  else
    falha "o hook aceitou um commit com segredo sintético"
  fi
  if printf '%s' "$saida" | grep -qF "$token"; then
    falha "o valor do segredo apareceu na saída do hook"
  else
    ok "o valor do segredo não aparece na saída"
  fi
fi

if [ "$falhas" -gt 0 ]; then
  echo "Resultado: $falhas falha(s). A proteção antes do commit NÃO está garantida neste clone."
  exit 1
fi
echo "Resultado: proteção antes do commit ativa e funcionando neste clone."
