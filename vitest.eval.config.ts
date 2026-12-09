import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Evals call the real model, so results vary a little between runs. They are judged by a
// pass rate (see evals/intent.eval.ts), not by every case passing, and run before a release
// (`yarn eval`), not on every save or commit.
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["evals/**/*.eval.ts"],
    // Pick up ANTHROPIC_API_KEY (and EVAL_* settings) from .env.local, like `next dev` does.
    env: loadEnv(mode, process.cwd(), ""),
    testTimeout: 15 * 60_000,
    hookTimeout: 60_000,
    disableConsoleIntercept: true, // always show the pass-rate report, even when the eval passes
    retry: 0, // flakiness is absorbed by the pass-rate threshold, not by retrying
  },
}));
