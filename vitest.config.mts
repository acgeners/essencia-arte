import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// Testes unitários: funções puras e server actions com o banco simulado.
// Nenhum teste daqui fala com banco de verdade (ver tests/setup.ts).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
  },
})
