import { defineConfig } from "vitest/config";

// `pnpm test`: pure functions only. No database, no network, and nothing from the owner's env file.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/db/**", "node_modules/**", "archive/**"],
    env: { LOR_ENV_FILE: "/dev/null" },
  },
});
