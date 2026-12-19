import { defineConfig } from "vitest/config";

// Requires two pre-migrated, dedicated local databases. No shared DB setup or env-file loader.
export default defineConfig({
  test: { include: ["tests/topic-writer/**/*.test.ts"], fileParallelism: false, maxWorkers: 1,
    testTimeout: 60_000, hookTimeout: 30_000 },
});
