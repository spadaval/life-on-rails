import { defineConfig } from "vitest/config";
import dbConfig from "./vitest.db.config.js";

// Run the unchanged page/memory/API tests on the rehearsal's pre-migrated source.
// The ordinary global setup tries to replay migrations on independently prepared schemas.
export default defineConfig({
  ...dbConfig,
  test: { ...dbConfig.test, include: ["tests/db/memory.test.ts"], maxWorkers: 1,
    globalSetup: ["tests/topic-writer/check-source.ts"] },
});
