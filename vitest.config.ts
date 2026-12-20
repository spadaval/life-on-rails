import { defineConfig } from "vitest/config";

// `pnpm test`: pure functions only. No database, no network.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/db/**", "tests/page-archive/**", "tests/topic-writer/**", "tests/dated-writer/**", "tests/installed-topic-writer/**", "tests/installed-page-serving/**", "tests/mixed-page-writer/**", "node_modules/**", "archive/**"],
  },
});
