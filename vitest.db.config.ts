import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// `pnpm test:db`: write paths against the real test database. The invariants
// live in Postgres, so a mock store could not fail any of them.
// `pnpm test:db:fast` runs the same files in parallel on throwaway databases.
//
// Only the test database's address comes from the owner's env file. The rest of it (the
// assistant's thread, the notes folder, tokens) must never reach a test.
const envFile = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
const url = process.env.LOR_TEST_DATABASE_URL ?? (existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")).LOR_TEST_DATABASE_URL : undefined) ?? "";
process.env.LOR_ENV_FILE = "/dev/null";
if (!url) {
  console.warn("\n*** LOR_TEST_DATABASE_URL is not set: every database test will be SKIPPED ***\n");
}

export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    // One database, so one file at a time.
    fileParallelism: false,
    globalSetup: ["tests/db/globalSetup.ts"],
    setupFiles: ["tests/db/setup.ts"],
    // The app's client reads DATABASE_URL at import; point it at the test database.
    env: { LOR_ENV_FILE: "/dev/null", DATABASE_URL: url, LOR_TEST_DATABASE_URL: url, LOR_TZ: "America/Los_Angeles", LOR_AGENT_TOKEN: "test-agent-token-000", GOOGLE_ACCOUNT: "owner@example.com", LOR_PHONE_COUNTRY_CODE: "1" },
  },
});
