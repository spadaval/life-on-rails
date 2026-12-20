import { defineConfig } from "vitest/config";
// Reuse the installed suite's pre-import synthetic database checks.
import "./vitest.installed-topic-writer.config.js";
export default defineConfig({ test: { include: ["tests/installed-topic-writer/helper.test.ts", "tests/installed-topic-writer/helper-admission.test.ts"],
  fileParallelism: false, maxWorkers: 1, testTimeout: 60_000, hookTimeout: 30_000 } });
