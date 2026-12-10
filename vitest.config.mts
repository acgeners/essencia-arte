import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Testes unitários: funções puras e server actions com o banco simulado.
// Nenhum teste daqui fala com banco de verdade (ver tests/setup.ts).
//   pnpm test           tests/unit: comportamento correto, validado
//   pnpm bugs:abertos   tests/bugs-conhecidos: confirma os bugs abertos ("passed" = bug ainda presente)
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/bugs-conhecidos/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
  },
})
