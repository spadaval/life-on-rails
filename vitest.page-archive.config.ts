import { defineConfig } from "vitest/config";

// Opt-in two-database rehearsal. Never loads LoR's env file or the shared DB setup.
export default defineConfig({
  test: { include: ["tests/page-archive/**/*.test.ts"], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 },
});
