import { defineConfig } from "vitest/config";
// Separate matched restore. The existing two-database writer suite stays unchanged.
export default defineConfig({ test: { include: ["tests/mixed-page-writer/recovery.trial.ts"],
  fileParallelism: false, maxWorkers: 1, testTimeout: 60_000, hookTimeout: 30_000 } });
