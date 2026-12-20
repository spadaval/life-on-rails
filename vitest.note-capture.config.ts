import { defineConfig } from "vitest/config";

// Opt-in destructive tests; provisioned only by tests/note-capture/run.sh.
export default defineConfig({
  test: { include: ["tests/note-capture/*.trial.ts"], fileParallelism: false,
    testTimeout: 30_000, hookTimeout: 60_000 },
});
