import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Fast, offline, deterministic tests: `yarn test`. Model-backed evals have their own config
// (vitest.eval.config.ts, `yarn eval`).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"] },
});
