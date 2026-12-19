import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["tests/dated-writer/**/*.test.ts"],
  fileParallelism: false, maxWorkers: 1, testTimeout: 60_000, hookTimeout: 30_000 } });
