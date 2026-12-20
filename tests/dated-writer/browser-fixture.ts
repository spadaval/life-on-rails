// Synthetic loopback rehearsal only. Never migrates a database or starts jobs.
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import postgres from "postgres";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { DatedWriter, DATED_CONFIRMATION, prepareDatedRepository } from "../../scripts/dated-writer.js";
import { archiveGit as git, localDatabase, checkConnection } from "../../scripts/page-archive.js";
import { createPage } from "../../src/server/memory/pages.js";
const url = process.env.LOR_DATED_SOURCE_URL!;
if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
    process.env.DATABASE_URL !== url || process.env.LOR_TEST_DATABASE_URL !== url || !localDatabase(url).database.endsWith("_test")) throw new Error("explicit synthetic source required");
const db = postgres({ ...localDatabase(url), max: 1, onnotice: () => {} });
await db.begin(tx => checkConnection(tx, localDatabase(url)));
try {
  if (process.argv[2] === "prepare") {
    await db`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await db`TRUNCATE page, page_version`;
    const repository = await mkdtemp(path.join(tmpdir(), "lor-dated-browser-"));
    await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
    await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
    for (const [slug, body] of [["days/2026-12-01", "# Synthetic day\n\nAlpha synthetic.\n\n[[notes/control]]\n"],
      ["notes/control", "# Synthetic control\n\n[[days/2026-12-01]]\n"], ["briefs/2026-12-01", "Watch synthetic clouds.\n"]]) {
      await createPage(db, { slug: slug!, title: slug!, body: body!, via: "agent", sourceRef: "synthetic-browser" });
    }
    const opts = { databaseUrl: url, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }) };
    const plan = await DatedWriter.inspect(opts); const w = await DatedWriter.activate(opts, plan.members, plan.pin, DATED_CONFIRMATION);
    try { console.log(JSON.stringify({ repository, baseline: (await w.status()).baseline })); } finally { await w.close(); }
  } else if (process.argv[2] === "serve") {
    if (process.env.LOR_DATED_MODE !== "git" || !process.env.LOR_DATED_REPOSITORY || process.env.LOR_DATED_PREFIX !== "Journal") throw new Error("explicit synthetic serving config required");
    const { createServer } = await import("vite");
    // HMR is disabled for deterministic trials. Freeze dependency discovery,
    // otherwise a late route changes React's optimizer URL mid-hydration.
    // Keep cache paths stable across restarts: cached ESM must not point at
    // a previous run's private optimizer directory.
    const server = await createServer({ cacheDir: path.join(tmpdir(), "lor-dated-browser-cache", path.basename(process.cwd())),
      resolve: { dedupe: ["react", "react-dom"] },
      optimizeDeps: { noDiscovery: true, include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-router > @tanstack/react-store"] }, server: { host: "127.0.0.1", port: 3979, strictPort: true, hmr: false, watch: { ignored: ["**/.atelier/**"] } } });
    await server.listen(); console.log("DATED_FIXTURE_READY");
  } else throw new Error("usage: browser-fixture.ts prepare|serve");
} finally { await db.end(); }
