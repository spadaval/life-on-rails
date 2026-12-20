// Opt-in project Playwright check. No build, real env, shared profile or external requests.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { checkedDatabase, clean, fixture } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { readSnapshot } from "../../scripts/page-archive.js";
import { createPage } from "../../src/server/memory/pages.js";

const source = process.env.LOR_TOPIC_SOURCE_URL!;
const db = await checkedDatabase(source), origin = "http://127.0.0.1:3997";
try {
  for (const schema of ["lor_topic_writer", "lor_dated_writer"]) for (const table of ["control", "member"]) {
    await clean(db);
    const f = await fixture(db, source);
    let server: ReturnType<typeof spawn> | undefined;
    let browser: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
    try {
      await createPage(db, { slug: "notes/other", title: "Other ordinary note", body: "Independent fictional note", via: "agent" });
      const plan = await Topic.inspect(f.options);
      const topic = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
      await topic.close(); await f.dated.close();
      const before = await db.begin(tx => readSnapshot(tx));
      const home = path.join(f.root, "home"); await mkdir(home, { mode: 0o700 });
      const env = { PATH: process.env.PATH, HOME: home, PGHOST: process.env.PGHOST, DATABASE_URL: source,
        LOR_TEST_DATABASE_URL: source, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1",
        LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal",
        LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki",
        LOR_VITE_CACHE_DIR: path.join(f.root, "vite-cache") };
      // Disable Vite's own .env loading too, independently of the app's LOR_ENV_FILE.
      const launch = `import { createServer } from 'vite';
        const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 3997, strictPort: true } });
        await server.listen(); server.printUrls();`;
      server = spawn(process.execPath, ["--input-type=module", "--eval", launch],
        { cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe"] });
      const child = server;
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error("isolated Vite did not start")), 30_000);
        let output = "";
        const read = (bytes: Buffer) => {
          output += bytes.toString();
          if (output.includes(origin)) { clearTimeout(timeout); resolve(); }
        };
        child.stdout!.on("data", read); child.stderr!.on("data", read);
        child.once("error", e => { clearTimeout(timeout); reject(e); });
        child.once("exit", code => { clearTimeout(timeout); reject(Error(`isolated Vite exited ${code}: ${output}`)); });
      });
      browser = await chromium.launchPersistentContext(path.join(f.root, "browser-profile"), {
        executablePath: "/usr/bin/google-chrome", headless: true, serviceWorkers: "block",
        args: ["--disable-background-networking", "--disable-component-update", "--no-first-run"],
      });
      await browser.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await browser.exposeBinding("damageGuard", async () => {
        await db.unsafe(`DROP TABLE ${schema}.${table}`);
      });
      const page = await browser.newPage();
      await page.goto(origin + "/notes?slug=notes%2Fcontrol");
      await page.locator(".cm-content").waitFor({ timeout: 60_000 });
      const result = await page.evaluate(async ({ module, good }) => {
        const { checkGuardDraft } = await import(module);
        return checkGuardDraft(good);
      }, { module: "/tests/page-guard/notes.browser.mjs", good: "notes/other" });
      assert.equal(result.passed, true);
      assert.deepEqual(await db.begin(tx => readSnapshot(tx)), before);
      console.log(JSON.stringify({ schema, table, ...result }));
    } finally {
      try { await browser?.close(); }
      finally {
        try {
          if (server && server.exitCode === null && server.signalCode === null) {
            const stopped = once(server, "exit"); server.kill("SIGTERM"); await stopped;
          }
        } finally { await f.close(); await clean(db); }
      }
    }
  }
} finally { await db.end(); }
