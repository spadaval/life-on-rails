import { defineConfig } from "vitest/config";
import { localDatabase } from "./scripts/page-archive.js";
// Validate before loading test modules which import application helpers/settings.
if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1")
  throw Error("explicit synthetic environment required before loading installed-topic tests");
const source = process.env.LOR_TOPIC_SOURCE_URL ?? "", target = process.env.LOR_TOPIC_TARGET_URL ?? "";
const names = ["wiki_catalog_source_test", "wiki_catalog_recovery_test"];
if (source !== process.env.DATABASE_URL || source !== process.env.LOR_TEST_DATABASE_URL ||
  [source, target].map(localDatabase).some((t, i) => t.database !== names[i] || t.host !== process.env.PGHOST || t.port !== 5432))
  throw Error("explicit source/target synthetic databases required before loading installed-topic tests");
export default defineConfig({ test: { include: ["tests/installed-topic-writer/**/*.test.ts"],
  fileParallelism: false, maxWorkers: 1, testTimeout: 60_000, hookTimeout: 30_000 } });
