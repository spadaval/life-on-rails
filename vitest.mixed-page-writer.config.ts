import { defineConfig } from "vitest/config";
// Explicit, pre-migrated source only. No migrations, service boot or global DB fixture.
export default defineConfig({ test: { include: ["tests/mixed-page-writer/**/*.test.ts"],
  fileParallelism: false, maxWorkers: 1, testTimeout: 60_000, hookTimeout: 30_000 } });
