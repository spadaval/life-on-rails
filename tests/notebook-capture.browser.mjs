// Real form + server functions. No build, owner config, services or real notes.
// Run with PGHOST set to the test socket directory. See docs/notebook-capture.md.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile, readdir, rm, symlink, readlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { chromium } from "playwright-core";
import { labStatic } from "../scripts/lab/serve.mjs";

const root = path.resolve(import.meta.dirname, "..");
const base = "http://127.0.0.1:3979";
const production = process.env.LOR_NOTEBOOK_TEST_PRODUCTION === "1";
// Never inherit an application URL or fall through to a default database.
const socket = process.env.PGHOST;
assert(socket && path.isAbsolute(socket) && !/[\0\r\n]/.test(socket),
  "Set PGHOST to the absolute socket directory of the test cluster.");
const database = "postgres:///life_on_rails_test?host=" + encodeURIComponent(socket);
if (process.argv.includes("--serve")) {
  assert.equal(process.env.DATABASE_URL, database);
  assert.equal(process.env.PGHOST, socket);
  assert.equal(process.env.LOR_NO_JOBS, "1");
  const { createServer } = await import("vite");
  const lab = labStatic(process.env.LOR_LAB_DIR);
  const vite = await createServer({ root, server: { host: "127.0.0.1", port: 3979, strictPort: true, hmr: false }, plugins: [{
    name: "disposable-notebook-lab", configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith("/lab/")) return next();
        const response = await lab(new Request(base + req.url, { method: req.method }), () => new Response("missing", { status: 404 }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (response.body) Readable.fromWeb(response.body).pipe(res); else res.end();
      });
    },
  }] });
  await vite.listen();
  console.log("NOTEBOOK_FIXTURE_READY");
} else test("private drafts, explicit saves and reconciliation on disposable Notebook files", { timeout: 240_000 }, async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "lor-notebook-browser-"));
  const out = path.resolve(process.env.LOR_NOTEBOOK_TEST_OUT || path.join(fixture, "evidence"));
  const notebook = path.join(fixture, "notes", "Notebook");
  const gitRoot = path.dirname(notebook);
  await mkdir(notebook, { recursive: true });
  await mkdir(out, { recursive: true });
  await mkdir(path.join(fixture, "home"));
  await mkdir(path.join(fixture, "lab"));
  await writeFile(path.join(fixture, "lab", "probe.html"), "<!doctype html><title>Fictional lab boundary</title><p>Storage probe</p>");
  const envFile = path.join(fixture, "env");
  await writeFile(envFile, "# Disposable Notebook fixture. All configuration is supplied explicitly.\n", { mode: 0o600 });
  const env = {
    PATH: process.env.PATH, HOME: path.join(fixture, "home"), LOR_ENV_FILE: envFile,
    DATABASE_URL: database, LOR_TEST_DATABASE_URL: database, LOR_VERIFY_DATABASE_URL: database,
    LOR_UI_DEV_DATABASE_URL: database, PGHOST: socket, LOR_NO_JOBS: "1", LOR_RUN_JOBS: "",
    LOR_BIND: "127.0.0.1", LOR_PORT: "3979", LOR_OWNER_LOGIN: "", LOR_TRMNL_BIND: "",
    LOR_CF_ACCESS_TEAM: "", LOR_CF_ACCESS_AUD: "", LOR_CF_ACCESS_SERVICE_ID: "",
    LOR_LAN_BACKUP_BIND: "", LOR_LAN_BACKUP_TOKEN: "", LOR_CHANNEL_KEY: "", LOR_CHANNEL_THREAD: "",
    LOR_AGENT_TOKEN: "", GOOGLE_ACCOUNT: "", GOOGLE_MAPS_KEY: "",
    GOOGLE_TOKEN_FILE: path.join(fixture, "no-token"), GOOGLE_OAUTH_CLIENT: path.join(fixture, "no-client"),
    LOR_NOTEBOOK_DIR: notebook, LOR_NOTEBOOK_GIT_ROOT: gitRoot, LOR_NOTEBOOK_DRAFT_SECRET: "ab".repeat(32),
    LOR_LAB_DIR: path.join(fixture, "lab"), LOR_VITE_CACHE_DIR: path.join(fixture, "vite-cache"),
    GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args) => execFileSync("git", ["-C", gitRoot, ...args], { env, encoding: "utf8" });
  git("init", "--initial-branch=editor");
  await writeFile(path.join(gitRoot, "unrelated.txt"), "Base\n");
  git("add", "unrelated.txt");
  git("-c", "user.name=Fiction", "-c", "user.email=fiction@example.invalid", "commit", "-qm", "Fictional base");
  await writeFile(path.join(gitRoot, "unrelated.txt"), "Staged unrelated\n");
  git("add", "unrelated.txt");
  await writeFile(path.join(gitRoot, "unrelated.txt"), "Unstaged unrelated\n");
  const head = git("rev-parse", "HEAD"), index = await readFile(path.join(gitRoot, ".git/index"));
  let server, logs = "", keyURL, createURL, checkURL;
  const stop = async () => {
    if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); }
  };
  const start = async (changes = {}) => {
    await stop();
    Object.assign(env, changes);
    server = spawn(process.execPath, production ? ["scripts/serve.mjs"] : [import.meta.filename, "--serve"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
    server.stdout.on("data", (d) => { logs += d; });
    server.stderr.on("data", (d) => { logs += d; });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("fixture start timeout")), 30_000);
      server.stdout.on("data", (d) => { if (String(d).includes(production ? '"msg":"listening"' : "NOTEBOOK_FIXTURE_READY")) { clearTimeout(timer); resolve(); } });
      server.once("exit", (code) => { clearTimeout(timer); reject(Error(`fixture exited ${code}`)); });
    });
  };
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.after(async () => {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: path.join(out, "last-screen.png"), fullPage: true }).catch(() => {});
      await writeFile(path.join(out, "last-screen.txt"), await page.locator("body").innerText().catch(() => "closed"));
    }
    await browser.close(); await stop(); await writeFile(path.join(out, "fixture.log"), logs); if (!process.env.LOR_NOTEBOOK_TEST_KEEP) await rm(fixture, { recursive: true, force: true }); });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageErrors = [], assetErrors = [];
  t.after(async () => {
    await writeFile(path.join(out, "browser-errors.json"), JSON.stringify({ pageErrors, assetErrors }));
  });
  context.on("weberror", (e) => pageErrors.push(e.error().message));
  context.on("response", (r) => {
    const type = r.request().resourceType();
    if (!["script", "stylesheet"].includes(type) || !r.url().startsWith(base)) return;
    const mime = r.headers()["content-type"] ?? "";
    if (!r.ok() || !(type === "stylesheet" ? mime.includes("text/css") : /javascript/.test(mime))) assetErrors.push(new URL(r.url()).pathname);
  });
  // No request except the loopback fixture can leave this disposable context.
  await context.route("**/*", (route) => route.request().url().startsWith(base + "/") ? route.continue() : route.abort());
  await context.addInitScript(() => {
    window.__broadcasts = [];
    const send = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function(value) { window.__broadcasts.push(JSON.stringify(value)); return send.call(this, value); };
  });
  let page = await context.newPage();
  const load = async (p = page) => {
    const hydrated = p.waitForResponse((r) => r.request().method() === "POST" && !(r.request().postData() || "").includes('"name"'));
    await p.goto(base + "/notebook-files");
    await hydrated;
    await p.getByRole("button", { name: "New file", exact: true }).waitFor();
  };
  const newDraft = async (name, body, p = page) => {
    await p.getByRole("button", { name: "New file", exact: true }).click();
    await p.getByLabel("File name").fill(name);
    await p.getByLabel("Note", { exact: true }).fill(body);
  };
  const protectedDraft = async (p = page) => p.getByText("Protected on this device.", { exact: false }).waitFor();
  const shot = async (name) => page.screenshot({ path: path.join(out, name + ".png"), fullPage: true });
  const storage = () => page.evaluate(() => ({ ...localStorage }));
  const counts = { creates: 0, checks: 0 };
  context.on("request", (r) => {
    if (r.method() !== "POST") return;
    const body = r.postData() || "";
    if (!body.includes('"name"')) keyURL ??= r.url();
    if (r.url() === createURL) counts.creates++;
    if (r.url() === checkURL) counts.checks++;
    for (const privateText of ["Offline thought", "Fictional private body"]) assert(!r.url().includes(encodeURIComponent(privateText)));
  });
  await start();
  await load();
  // Use verify-lor's existing screenshot/MIME checker on the same guarded fixture.
  const proof = execFileSync(process.execPath, ["scripts/ui-check.mjs", "/notebook-files", path.join(out, "verify-lor")], { cwd: root, env: { ...env, LOR_UI_BASE: base }, encoding: "utf8", timeout: 30_000 });
  await writeFile(path.join(out, "verify-lor", "notebook-files.log"), proof);
  const body = "  # 春\nFictional private body.\n<img src='https://example.invalid/leak'>\n[[inert]]\n";
  await newDraft("Offline thought", body);
  await protectedDraft();
  await context.setOffline(true);
  await page.getByLabel("Note", { exact: true }).fill(body + "Typed offline.\n");
  await protectedDraft();
  await shot("offline-checkpoint-phone");
  assert.equal(counts.creates, 0);
  const encrypted = await storage();
  assert(!JSON.stringify(encrypted).includes("Offline thought"));
  assert(!JSON.stringify(encrypted).includes("Fictional private body"));
  assert(!JSON.stringify(encrypted).includes(env.LOR_NOTEBOOK_DRAFT_SECRET));
  assert.deepEqual(await page.evaluate(() => window.__broadcasts), []);
  await page.close();
  await context.setOffline(false);
  page = await context.newPage();
  await load();
  await page.getByRole("button", { name: "Recover Offline thought" }).click();
  assert.equal(await page.getByLabel("File name").inputValue(), "Offline thought");
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), body + "Typed offline.\n");
  await protectedDraft();
  await shot("recovered-phone");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert((await page.getByRole("button", { name: "Create file", exact: true }).boundingBox()).height >= 48);
  assert.equal(counts.creates, 0);
  const nextPost = page.waitForRequest((r) => r.method() === "POST" && (r.postData() || "").includes('"name"'));
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  createURL = (await nextPost).url(); counts.creates++;
  await page.getByText("Matching local Git copy confirmed.").waitFor();
  assert.equal(await readFile(path.join(notebook, "Offline thought.md"), "utf8"), body + "Typed offline.\n");
  assert.equal(git("show", "refs/lor/notebook-captures:Notebook/Offline thought.md"), body + "Typed offline.\n");
  await shot("saved-git-phone");
  await page.getByRole("link", { name: "Open file", exact: true }).click();
  await page.getByRole("heading", { name: "Offline thought.md", exact: true }).waitFor();
  assert.equal(await page.locator("img[src*='example.invalid']").count(), 0);
  assert.equal(Object.keys(await storage()).length, 0);

  // A real create completes, but the browser never gets its reply. One POST only.
  await newDraft("Lost reply", "Lost reply exact body\n");
  let dropped = false;
  await context.route(createURL, async (route) => { await route.fetch(); dropped = true; await route.abort("failed"); });
  const checkRequest = page.waitForRequest((r) => r.method() === "POST" && r.url() !== createURL && (r.postData() || "").includes('"name"'));
  const beforeLost = counts.creates;
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  checkURL = (await checkRequest).url(); counts.checks++;
  await page.getByText("Matching file confirmed: Notebook / Lost reply.md").waitFor();
  assert(dropped); assert.equal(counts.creates, beforeLost + 1);
  assert.equal(await page.getByText("The save reply was lost.", { exact: false }).count(), 0);
  await shot("lost-reply-confirmed");
  await context.unroute(createURL);
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // Different existing bytes cannot be replaced; an identical conflict reconciles.
  await writeFile(path.join(notebook, "Competing.md"), "Other editor\n");
  await newDraft("Competing", "My draft\n");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("That file has different text.", { exact: false }).waitFor();
  assert.equal(await readFile(path.join(notebook, "Competing.md"), "utf8"), "Other editor\n");
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "My draft\n");
  assert(await page.getByRole("button", { name: "Create file", exact: true }).isDisabled());
  await shot("conflict-phone");
  await page.getByLabel("File name").fill("Renamed");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("File saved: Notebook / Renamed.md").waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await writeFile(path.join(notebook, "Identical.md"), "Exact match\n");
  await newDraft("Identical", "Exact match\n");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("Matching file confirmed: Notebook / Identical.md").waitFor();
  await page.getByText("No matching local Git copy.", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // A known create refusal can leave an unreadable name, never overwrite it.
  const blocked = path.join(notebook, "Busy.md");
  await symlink("missing-target", blocked);
  await newDraft("Busy", "A separate draft\n");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("That name is taken.", { exact: false }).waitFor();
  assert.equal(await readlink(blocked), "missing-target");
  assert(await page.getByRole("button", { name: "Create file", exact: true }).isDisabled());
  await page.getByLabel("File name").fill("Available");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("File saved: Notebook / Available.md").waitFor();
  assert.equal(await readFile(path.join(notebook, "Available.md"), "utf8"), "A separate draft\n");
  assert.equal(await readlink(blocked), "missing-target");
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // A request that never reaches the server is checked before an explicit retry.
  await newDraft("Not created", "Keep until explicit create\n");
  await context.route(createURL, (route) => route.abort());
  const beforeMissing = counts.creates;
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("No file found for that attempt.", { exact: false }).waitFor();
  assert.equal(counts.creates, beforeMissing + 1);
  assert(!(await readdir(notebook)).includes("Not created.md"));
  await context.unroute(createURL);
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("File saved: Notebook / Not created.md").waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // An uncertain save survives closing; reopening checks, never submits again.
  await newDraft("Uncertain", "Still here\n");
  await context.route(checkURL, (route) => route.abort());
  await context.route(createURL, async (route) => { await route.fetch(); await route.abort(); });
  const beforeUncertain = counts.creates;
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByRole("button", { name: "Check save", exact: true }).waitFor();
  await protectedDraft();
  await page.close(); await context.unroute(createURL); await context.unroute(checkURL);
  page = await context.newPage(); await load();
  await page.getByRole("button", { name: "Recover Uncertain" }).click();
  await page.getByRole("button", { name: "Check save", exact: true }).click();
  await page.getByText("Matching file confirmed: Notebook / Uncertain.md").waitFor();
  assert.equal(counts.creates, beforeUncertain + 1);
  await page.getByRole("button", { name: "Close", exact: true }).click();

  // A delayed create acknowledgement cannot delete text typed meanwhile.
  await newDraft("Late save", "Before response\n");
  let release;
  const delivered = new Promise((resolve) => { release = resolve; });
  let created;
  const createdSignal = new Promise((resolve) => { created = resolve; });
  await context.route(createURL, async (route) => { const response = await route.fetch(); created(); await delivered; await route.fulfill({ response }); });
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await createdSignal;
  await page.getByLabel("Note", { exact: true }).fill("Newer edit while saving\n");
  await protectedDraft(); release();
  await page.getByText("Your newer edit is still a draft.", { exact: false }).waitFor();
  await protectedDraft();
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "Newer edit while saving\n");
  await context.unroute(createURL);
  await page.close(); page = await context.newPage(); await load();
  await page.getByRole("button", { name: "Recover Late save" }).click();
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "Newer edit while saving\n");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Discard draft" }).click();
  assert.equal(Object.keys(await storage()).length, 0);

  // Two mounted forms use different records; discarding one leaves the other.
  await newDraft("Tab A", "A checkpoint\n"); await protectedDraft();
  const second = await context.newPage(); await load(second);
  await second.getByRole("button", { name: "Recover Tab A" }).click();
  await second.getByLabel("File name").fill("Tab B");
  await second.getByLabel("Note", { exact: true }).fill("B checkpoint\n");
  await protectedDraft(second);
  assert.equal(Object.keys(await storage()).length, 2);
  page.once("dialog", (d) => d.accept()); await page.getByRole("button", { name: "Discard draft" }).click();
  assert.equal(Object.keys(await storage()).length, 1);
  await second.close();
  await page.reload(); await page.getByRole("button", { name: "Recover Tab B" }).click();
  await protectedDraft();

  // Quota failure leaves the older valid copy and usable input.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("quota", "QuotaExceededError"); }; });
  await page.getByLabel("Note", { exact: true }).fill("Latest unprotected edit\n");
  await page.getByText("Couldn’t protect the latest edit", { exact: false }).waitFor();
  await shot("checkpoint-failure-phone");
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "Latest unprotected edit\n");
  await page.close(); page = await context.newPage(); await load();
  await page.getByRole("button", { name: "Recover Tab B" }).click();
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "B checkpoint\n");
  await protectedDraft();
  await page.close(); page = await context.newPage();

  // Lab can read ciphertext storage, but its actual CSP blocks the key POST.
  await page.goto(base + "/lab/probe.html");
  assert.equal(await page.evaluate(async (url) => { try { await fetch(url, { method: "POST" }); return "leaked"; } catch { return "blocked"; } }, keyURL), "blocked");
  assert(!JSON.stringify(await storage()).includes("B checkpoint"));
  // CSRF rejects a non-app origin even outside the lab CSP.
  const csrf = await context.request.post(keyURL, { headers: { origin: "https://example.invalid", "sec-fetch-site": "cross-site" } });
  assert.equal(csrf.status(), 403);
  const keyResponse = await context.request.post(keyURL, { headers: { origin: base, "sec-fetch-site": "same-origin" } });
  assert.equal(keyResponse.headers()["cache-control"], "private, no-store");
  const html = await (await context.request.get(base + "/notebook-files")).text();
  const keyBody = await keyResponse.text();
  assert(!html.includes(env.LOR_NOTEBOOK_DRAFT_SECRET));
  const expectedKey = createHmac("sha256", Buffer.from(env.LOR_NOTEBOOK_DRAFT_SECRET, "hex")).update(`lor-notebook-draft:v1:key\0${notebook}`).digest("base64");
  assert(keyBody.includes(expectedKey));
  assert(!html.includes(expectedKey));
  const getKey = await context.request.get(keyURL);
  assert(!(await getKey.text()).includes(expectedKey));

  // Rotation and malformed records retain unreadable checkpoints.
  await page.evaluate(() => localStorage.setItem("lor-notebook-draft:v1:malformed:record", "{broken"));
  const preserved = await storage();
  await page.close(); page = await context.newPage();
  await start({ LOR_NOTEBOOK_DRAFT_SECRET: "cd".repeat(32) });
  await load(); await page.getByText("Some device checkpoints can’t be read", { exact: false }).waitFor();
  assert.deepEqual(await storage(), preserved);
  await shot("rotated-key-retained");
  await page.close(); page = await context.newPage();
  await page.setViewportSize({ width: 1500, height: 950 });
  await start({ LOR_NOTEBOOK_DRAFT_SECRET: "ab".repeat(32), LOR_NOTEBOOK_GIT_ROOT: "" });
  await load(); await page.getByRole("button", { name: "Recover Tab B" }).waitFor();
  await newDraft("No Git", "Plain file\n");
  await page.getByRole("button", { name: "Create file", exact: true }).click();
  await page.getByText("Local Git recording is off.").waitFor();
  await shot("saved-without-git-desktop");
  assert.equal(await readFile(path.join(notebook, "No Git.md"), "utf8"), "Plain file\n");
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.deepEqual(await readFile(path.join(gitRoot, ".git/index")), index);
  assert.equal(await readFile(path.join(gitRoot, "unrelated.txt"), "utf8"), "Unstaged unrelated\n");

  await page.close(); page = await context.newPage();
  await start({ LOR_NOTEBOOK_DRAFT_SECRET: "" });
  await page.setViewportSize({ width: 1500, height: 950 });
  await load(); await newDraft("Recovery disabled", "Copy before closing\n");
  await page.getByText("Device recovery is off.", { exact: false }).waitFor();
  await shot("recovery-disabled-desktop");
  assert.deepEqual(await storage(), preserved);
  await page.close();
  page = await context.newPage();
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } }); });
  await start({ LOR_NOTEBOOK_DRAFT_SECRET: "ab".repeat(32) });
  await load(); await newDraft("Storage denied", "Typing still works\n");
  await page.getByText("Device recovery is unavailable.", { exact: false }).waitFor();
  assert.equal(await page.getByLabel("Note", { exact: true }).inputValue(), "Typing still works\n");
  await shot("storage-denied");
  for (const privateText of ["Fictional private body", "Offline thought.md", env.LOR_NOTEBOOK_DRAFT_SECRET, expectedKey]) {
    if (privateText) assert(!logs.includes(privateText));
  }
  assert.deepEqual(assetErrors, []);
  assert.deepEqual(pageErrors, []);
  await writeFile(path.join(out, "result.json"), JSON.stringify({ ok: true, sourceCommit: execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { env, encoding: "utf8" }).trim(), fixture: { host: "127.0.0.1", port: 3979, production, database: "life_on_rails_test" }, counts, cases: ["offline reopen", "exact bytes", "Git on/off", "lost reply", "matching conflict", "competing edit", "unreadable name", "uncertain reopen", "missing attempt checked before retry", "late acknowledgement", "two tabs", "deliberate discard", "quota", "rotation", "malformed", "denied storage", "disabled recovery", "lab CSP", "CSRF", "no-store", "inert content", "HEAD/index unchanged"], assetErrors, pageErrors }, null, 2));
  console.log(`Notebook browser evidence: ${out}`);
});
