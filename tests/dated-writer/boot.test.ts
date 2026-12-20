// No pool is constructed here. The ordinary default is simulated only by
// replacing the complete client module, never by connecting env's default URL.
import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  sql: Object.assign(vi.fn(async () => [{ present: false }]), { begin: vi.fn() }),
  seed: vi.fn(async () => {}),
  env: { LOR_AGENT_TOKEN: "", DATABASE_URL: "postgres:///ordinary-default-mock-only", LOR_DATED_MODE: "", LOR_DATED_REPOSITORY: "", LOR_DATED_PREFIX: "" },
}));
vi.mock("../../src/db/client.js", () => ({ sql: mock.sql, connect: () => { throw Error("no real pool in implicit-default tests"); } }));
vi.mock("../../src/server/env.js", () => ({ env: mock.env }));
vi.mock("../../src/db/seed.js", () => ({ ensureSeed: mock.seed }));
vi.mock("../../src/server/channel/channel.js", () => ({ channelConfigured: () => false, runChannelLoop: vi.fn() }));
vi.mock("../../src/server/jobs/registry.js", () => ({ JOBS: [] }));
vi.mock("../../src/server/jobs/scheduler.js", () => ({ registerJobs: vi.fn(), startScheduler: vi.fn() }));
import { boot } from "../../src/server/boot.js";
import { initializePageWriter, withPageRead } from "../../src/server/memory/client.js";
import { closeDatedServing } from "../../src/server/memory/datedServing.js";
import type { Sql } from "../../src/db/client.js";
const previous = process.env.DATABASE_URL;
// The serving coordinator may transact on the existing pool; it must never
// open a publisher connection with an implicit database or absent installation.
const tx = Object.assign(vi.fn(async () => [{ present: false }]), {
  savepoint: vi.fn(async (fn: (tx: unknown) => unknown) => fn(tx)),
});
mock.sql.begin.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(tx));
afterEach(async () => {
  if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous;
  delete globalThis.__lorReady;
  await closeDatedServing(); vi.clearAllMocks();
});
it.each([
  ["", "", ""], ["off", "", ""], ["", "", "Journal"], ["git", "", ""], ["git", "/mock-vault", "Journal"],
])("keeps ordinary boot alive without DATABASE_URL for settings %s %s %s", async (mode, repository, prefix) => {
  delete process.env.DATABASE_URL;
  Object.assign(mock.env, { LOR_DATED_MODE: mode, LOR_DATED_REPOSITORY: repository, LOR_DATED_PREFIX: prefix });
  process.env.LOR_RUN_JOBS = "1"; process.env.LOR_NO_JOBS = "1";
  boot(); await globalThis.__lorReady;
  expect(mock.seed).toHaveBeenCalledOnce();
  const db = mock.sql as unknown as Sql;
  expect(await withPageRead(db, async () => "ordinary brief available", "briefs/2026-12-01")).toBe("ordinary brief available");
  if (mode || repository || prefix) await expect(withPageRead(db, async () => "must refuse", "days/2026-12-01")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
});
