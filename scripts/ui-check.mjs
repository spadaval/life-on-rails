#!/usr/bin/env node
// A scripted browser pass over the UI, against a server on the TEST database:
//   DATABASE_URL=postgres:///life_on_rails_test?host=/var/run/postgresql LOR_PORT=3857 LOR_OWNER_LOGIN= node scripts/serve.mjs
//   node scripts/ui-check.mjs <flow|/path> [outDir]
// Uses the system Chrome through playwright-core. Screenshots go to outDir.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseEnv } from "node:util";
import path from "node:path";
import { chromium } from "playwright-core";
import { checkAssistantOrdering } from "./ui-assistant-ordering.mjs";

const BASE = process.env.LOR_UI_BASE ?? "http://127.0.0.1:3857";
/** The server's env file, read as scripts/serve.mjs reads it (Node's own parser). */
const ENV_FILE = (() => {
  const file = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
})();
/** The server's LOR_TZ: the environment, then the env file, then env.ts's default. */
const SERVER_TZ = process.env.LOR_TZ || ENV_FILE.LOR_TZ || "America/New_York";
// Flows empty tables and write as the agent: never on lor-web's ports, which hold the owner's real data.
// The port alone decides, as numbers and with the scheme's default, as in cli/lor.mjs (lor-y8lw).
const BASE_PORT = Number(new URL(BASE).port || (new URL(BASE).protocol === "https:" ? 443 : 80));
if ([3847, 3848, 3849, Number(ENV_FILE.LOR_PORT), Number(ENV_FILE.LOR_SERVE_PORT), Number(ENV_FILE.LOR_TRMNL_PORT)].includes(BASE_PORT)) {
  console.error(`ui-check: refused: ${BASE} is on a port of lor-web, with the owner's real data. Use the test server on :3857 (the verify skill's \`up\`).`);
  process.exit(3);
}
const flow = process.argv[2] ?? "graph";
const out = process.argv[3] ?? "/tmp/lor-ui";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const single = flow.startsWith("/");
const origin = new URL(BASE).origin;
const errors = [];
const assetErrors = new Map();

// Chrome can quote the whole asset URL again in a MIME error. Keep only paths in diagnostics.
const diagnostic = (message) => String(message).replace(/https?:\/\/[^\s"'<>]+/gi, (url) => URL.canParse(url) ? new URL(url).pathname : "[url]");

function checkAsset(request, response) {
  const type = request.resourceType();
  if (type !== "stylesheet" && type !== "script") return;
  const url = new URL(request.url());
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol)) return;
  let reason = "network failure";
  if (response) {
    const status = response.status();
    if (status >= 300 && status < 400) return; // Redirects have a separate final response. A 304 uses the cache.
    reason = `HTTP ${status}`;
    if (response.ok()) {
      // A missing chunk can fall through to the app's HTML with a 200.
      const mime = (response.headers()["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      if (type === "stylesheet" ? mime === "text/css" : /^(application|text)\/(x-)?(java|ecma)script$/.test(mime)) return;
      reason = "unexpected content type";
    }
  }
  const asset = `${type} ${url.pathname}`;
  if (!assetErrors.has(asset)) assetErrors.set(asset, reason);
}

// Listen on the context so a popup's first requests are covered too.
async function newPage(options) {
  const p = await browser.newPage(options);
  const context = p.context();
  context.on("response", (response) => checkAsset(response.request(), response));
  context.on("requestfailed", (request) => checkAsset(request));
  context.on("weberror", (e) => errors.push(`pageerror: ${diagnostic(e.error().message)}`));
  context.on("console", (m) => m.type() === "error" && errors.push(`console: ${diagnostic(m.text())}`));
  return p;
}

const page = await newPage({
  viewport: single ? { width: 1500, height: 950 } : { width: 412, height: 915 },
  deviceScaleFactor: single ? 1 : 2,
  timezoneId: "America/Los_Angeles",
});
const shot = async (name) => {
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
  console.log(`shot ${name}${errors.length ? ` (browser errors so far: ${errors.length})` : ""}`);
};
const settle = () => page.waitForLoadState("networkidle");

/** Run SQL against the test database. */
const psql = (sql) => execFileSync("psql", ["-d", "life_on_rails_test", "-v", "ON_ERROR_STOP=1", "-Atqc", sql], { encoding: "utf8" });
/**
 * The local day a flow works on: today in the server's time zone. A flow that fixes the clock passes it whole
 * (`?at=<DAY>T15:30`), which the server takes as is even when LOR_FAKE_NOW sets another day, so the page,
 * the fixtures and the SQL checks all mean the same day.
 */
const DAY = () => psql(`SELECT to_char(now() AT TIME ZONE '${SERVER_TZ}', 'YYYY-MM-DD')`).trim();
/** SQL for a local time on `day` in the server's time zone. */
const at = (day, hours) => `(('${day}'::date + interval '${hours} hours') AT TIME ZONE '${SERVER_TZ}')`;
/** Fail the flow with what was expected and what was found. */
const expect = (ok, what, found) => {
  if (!ok) throw new Error(`expected ${what}${found === undefined ? "" : `; found ${typeof found === "string" ? found : JSON.stringify(found)}`}`);
  console.log(`ok: ${what}`);
};

/** Run `lor` as the agent against the test server. */
const lor = (args, input) =>
  execFileSync("node", ["cli/lor.mjs", ...args], { encoding: "utf8", input, env: { ...process.env, LOR_PORT: new URL(BASE).port, LOR_THREAD: "ui-check-thread" } });

const flows = {
  async "assistant-ordering"() {
    await checkAssistantOrdering({ page, base: BASE, lor, shot, expect });
  },
  async assistant() {
    const source = "screen-" + Date.now();
    const capture = (key, state, title, why) => JSON.parse(lor(["work", "capture", "--source", source, "--key", key,
      "--state", state, "--title", title, "--why", why, "--project", "Weekend plans"]));
    const proposal = capture("compare", "proposed", "Compare two walking routes", "Check both routes for shade and water stops.");
    const question = capture("test", "needs_you", "Plan a walk along the river", "Should I look for a shorter route home?");
    const update = "Your last appointment ends at 3. You have 45 minutes before the train.";
    lor(["message", update]);
    const snapshot = () => page.evaluate(async () => (await fetch("/device/assistant")).json());
    const row = id => page.locator(`[data-work-id="${id}"]`);
    const action = (id, name) => row(id).getByRole("button", {name, exact:true}).click();
    const composer = page.getByRole("textbox", {name:"Message the assistant"});
    const queue = page.locator("[data-assistant-queue]");
    const switcher = page.getByRole("group", {name:"Assistant view"});
    const inbox = switcher.getByRole("button", { name: /^Inbox/ });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
    const expectInbox = async () => {
      await composer.waitFor();
      expect(!await queue.isVisible(), "work stays behind the switch");
      await page.getByText(update, {exact:true}).last().waitFor();
      await fits();
    };

    // Work links must not acknowledge unread messages, even on desktop.
    await page.setViewportSize({width:1500,height:950});
    await page.goto(`${BASE}/assistant?view=proposed`);
    await row(proposal.id).waitFor();
    expect(!await composer.isVisible(), "legacy filter opens the work queue");
    await page.goto(`${BASE}/assistant?item=${question.id}`);
    await row(question.id).locator("textarea").waitFor();
    await settle();
    const before = await snapshot();
    const message = before.messages.filter(m => m.text === update).at(-1);
    expect(message && !message.read, "hidden inbox leaves the new message unread");
    await page.goto(`${BASE}/assistant`);
    await expectInbox();
    await settle();
    await shot("assistant-desktop");
    expect((await snapshot()).unread === 0, "opening the inbox marks the new message read");

    await page.setViewportSize({width:390, height:844});
    await page.goto(`${BASE}/assistant`);
    await expectInbox();
    await composer.fill("When do I need to leave for the station?");
    await shot("assistant-phone");
    await page.getByRole("button", {name:/^Needs you .*Review/}).click();
    await row(question.id).waitFor();
    expect(!await row(proposal.id).isVisible(), "review isolates decisions from proposals");
    await inbox.click();
    expect(await composer.inputValue() === "When do I need to leave for the station?", "switching keeps the draft");
    await switcher.getByRole("button", {name:"Work queue"}).click();
    await queue.getByRole("button", {name:/^Active/}).click();
    await row(question.id).waitFor();
    const width = await row(question.id).locator("h3").evaluate(el => el.getBoundingClientRect().width);
    expect(width >= 180, "phone title to have room beside a long status and project", width);
    await fits();
    await shot("assistant-queue-phone");
    await action(question.id, "Answer");
    await row(question.id).locator("textarea").fill("Use the river path.");
    await action(question.id, "Answer & queue");
    await page.locator(`[data-work-id="${question.id}"][data-work-state="ready"]`).waitFor();
    await action(proposal.id, "Approve");
    await page.locator(`[data-work-id="${proposal.id}"][data-work-state="ready"]`).waitFor();
    expect((await snapshot()).work.find(w => w.id === question.id).history.some(e => e.text === "Use the river path."), "the worker gets the owner's answer");

    // Intercept every send. Refuse the first and hold the third while composing another reply.
    const sends = [];
    let hold;
    const request = new Promise(resolve => { hold = resolve; });
    await page.route("**/device/assistant", route => {
      if (route.request().method() === "POST" && route.request().postDataJSON().action === "submission-submit") {
        const payload = route.request().postDataJSON();
        sends.push(payload);
        if (sends.length === 1) return route.fulfill({status:409,json:{version:1,submission_id:payload.submission.id,outcome:"refused",phase:"preflight",code:"assistant-unavailable"}});
        if (sends.length === 3) return hold(route);
        return route.fulfill({json:{version:1,submission_id:payload.submission.id,outcome:"accepted",observation_id:message.id}});
      }
      return route.continue();
    });
    await page.goto(`${BASE}/assistant?reply=${message.id}`);
    await page.locator("[data-reply-context]").waitFor();
    await composer.fill("Can I walk there in time?");
    await shot("assistant-reply-phone");
    await page.getByRole("button", {name:"Send reply"}).click();
    await page.getByText(/^Not sent\. Assistant is unavailable/).waitFor();
    expect((await page.getByText(/^Not sent\. Assistant is unavailable/).count()) === 1, "one notice for the refused send");
    const dismiss = page.locator("[data-inbox-composer]").getByRole("button", {name:"dismiss"});
    expect(await dismiss.evaluate(button => button.type) === "button", "dismissing feedback is never a form submission");
    await dismiss.evaluate(button => button.click());
    await settle();
    expect(sends.length === 1, "dismissing a refusal does not retry Send");
    expect(await composer.inputValue() === "Can I walk there in time?" && await page.locator("[data-reply-context]").isVisible(),
      "a refused send keeps the text and reply target");
    await page.getByRole("button", {name:"Send reply"}).click();
    await page.getByText(/^Sent to Assistant\. Check your inbox/).waitFor();
    expect(await page.getByRole("button", {name:"Start a new submission"}).count() === 0, "a cleared reply needs no start-over action");
    expect(sends.slice(0, 2).every(send => send.submission.reply_to === message.id && send.submission.text === "Can I walk there in time?"), "reply retains its target");
    await page.setViewportSize({width:1500,height:950});
    await composer.fill("First message");
    await composer.press("Control+Enter");
    const held = await request;
    expect(sends[2].submission.reply_to === null, "the next message starts outside the previous reply");
    await page.getByRole("button", {name:"Reply", exact:true}).last().click();
    await composer.fill("Next draft");
    const arrived = page.waitForResponse(response => response.request() === held.request());
    await held.fulfill({json:{version:1,submission_id:sends[2].submission.id,outcome:"accepted",observation_id:message.id}});
    await arrived;
    await settle();
    expect(await composer.inputValue() === "Next draft", "send preserves the next draft");
    expect(await page.locator("[data-reply-context]").isVisible(), "send preserves the new reply target");
    expect(await page.getByText(/^Sent to Assistant\. Check your inbox/).count() === 0, "a late acceptance does not confirm the new draft");
  },

  // The test server's fixed clock (src/server/clock.ts): Today drawn at 09:00 by link stays at
  // 09:00 past the page's 20-second tick, keeps the time across a link, and at 00:05 the whole waking day is ahead.
  // Changes no rows; meant for the demo set (pnpm demo:test).
  async clock() {
    await page.setViewportSize({ width: 1500, height: 950 });
    const stamp = () => page.locator("aside p").first().innerText();
    await page.goto(`${BASE}/?at=09:00`);
    await settle();
    // The hero, the minutes to the next event and the sidebar's clock: any of them moves with a running clock.
    const read = async () => {
      const text = await page.locator("main").innerText();
      return { hero: text.match(/\d+h( \d+m)?(?=\s*remaining)/i)?.[0], next: text.match(/next [^\n]*/)?.[0], stamp: await stamp() };
    };
    const before = await read();
    const focus = await page.locator(".day-focus").innerText();
    if (!/LAST SESSION · 20m/i.test(focus) || !/55m counted today/.test(focus)) throw new Error("last session and total are ambiguous");
    if (!/No time estimate/.test(focus) || /\bfits\b/.test(focus)) throw new Error("unknown lengths must not claim a fit");
    const lane = page.getByRole("region", { name: "Planned and actual" });
    const labels = await lane.locator("button[title]").evaluateAll((buttons) => buttons.map((b) => b.title));
    if (!labels.some((l) => l.includes("08:25–09:00")) || labels.some((l) => /^\d\d:\d\d–/.test(l) && l.slice(6, 11) > "09:00")) throw new Error("future time shown under Actual: " + labels);
    console.log("Actual at 09:00", labels);
    await shot("clock-1-0900");
    await page.waitForTimeout(21_000);
    const after = await read();
    await shot("clock-2-0900-after-tick");
    console.log("09:00 before tick:", JSON.stringify(before), "after:", JSON.stringify(after));
    if (!before.hero || JSON.stringify(before) !== JSON.stringify(after) || !/09:00/.test(before.stamp) || !/in 30m/.test(before.next ?? "")) throw new Error("the clock moved, or is not 09:00");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Time", exact: true }).click();
    const sessions = page.locator("section", { has: page.getByRole("heading", { name: "Sessions", exact: true }) }).last();
    await sessions.waitFor();
    const rows = await sessions.locator("li").allInnerTexts();
    const spans = rows.map((row) => row.match(/(\d\d:\d\d) – (\d\d:\d\d)/));
    expect(rows.length === 6 && spans.every((span) => span && span[1] <= "09:00" && span[2] <= "09:00") && rows[0].includes("08:25 – 09:00"),
      "Time lists only the six elapsed sessions through 09:00, including the clipped stay", rows);
    await shot("clock-time-0900");
    await page.getByRole("link", { name: "Goals" }).first().click();
    await settle();
    console.log("after a link:", page.url(), "stamp", await stamp());
    if (!/at=09%3A00|at=09:00/.test(page.url()) || !/09:00/.test(await stamp())) throw new Error("the link dropped the tab's clock");
    await page.goto(`${BASE}/?at=00:05`);
    await settle();
    const early = { text: await page.locator("main").innerText(), stamp: await stamp() };
    await shot("clock-3-0005");
    // Before the waking day starts (08:00) nothing of it is "remaining": the page says when it starts.
    console.log("00:05:", early.stamp, early.text.match(/The waking day starts at [0-9:]+/)?.[0], early.text.match(/next [^\n]*/)?.[0]);
    if (!/00:05/.test(early.stamp) || !/not yet/i.test(early.text) || !/The waking day starts at 08:00/.test(early.text) || /\bremaining\b/i.test(early.text)) {
      throw new Error("00:05 did not say the waking day starts at 08:00, or still counted hours remaining");
    }
  },

  async people() {
    psql(`DELETE FROM page WHERE slug NOT IN ('agent', 'me', 'inbox'); UPDATE intent SET waiting_on_entity_id = NULL; DELETE FROM entity_identifier; DELETE FROM entity; DELETE FROM observation WHERE source = 'gmail';`);
    const priya = JSON.parse(lor(["entity", "upsert", "--kind", "person", "--name", "Priya Raman", "--email", "priya@example.com"]));
    lor(["entity", "upsert", "--kind", "person", "--name", "Jo Bloggs", "--email", "jo@example.com"]);
    lor(["entity", "upsert", "--kind", "org", "--name", "Acme", "--id", "domain:acme.com"]);
    const soon = psql(`SELECT to_char('${DAY()}'::date + 2, 'MM-DD')`).trim();
    lor(["entity", "set", priya.id, "--keep-in-touch", "30", "--birthday", soon, "--priority", "on"]);
    lor(["entity", "set", "jo@example.com", "--keep-in-touch", "14"]);
    lor(["page", "create", "people/priya-raman", "--title", "Priya Raman", "--entity", priya.id], "# Priya Raman\n\nMoved to Austin in March. Prefers calls to email. Old friend from [[me]].\n");
    lor(["intent", "create", "--type", "task", "--title", "Get the deposit back from Priya", "--waiting-on", priya.id, "--due", new Date(Date.now() + 86400000).toISOString()]);
    psql(`INSERT INTO observation (id, t_start, t_end, device, source, title, payload) VALUES
      (gen_random_uuid(), now() - interval '45 days', now() - interval '45 days', 'buildbot', 'gmail', 'Lunch?', '{"direction":"in","from_email":"priya@example.com","gmail_id":"a1"}'),
      (gen_random_uuid(), now() - interval '3 days', now() - interval '3 days', 'buildbot', 'gmail', 'Re: plans', '{"direction":"sent","to_emails":["jo@example.com"],"gmail_id":"a2"}'),
      (gen_random_uuid(), now() - interval '1 days', now() - interval '1 days', 'buildbot', 'gmail', 'Invoice', '{"direction":"in","from_email":"billing@acme.com","gmail_id":"a3"}')`);
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.goto(`${BASE}/people`);
    await settle();
    const table = page.getByRole("table", { name: "People" });
    expect(await table.getByRole("columnheader").count() === 5 && await table.evaluate(el => getComputedStyle(el).display === "table"), "five wide table columns");
    await shot("people-1-who-matters");
    await page.click('a:has-text("Due a hello")');
    await page.waitForURL(/filter=overdue/);
    await settle();
    await shot("people-2-overdue");
    await page.goto(`${BASE}/people?filter=all`);
    await settle();
    await page.setViewportSize({ width: 390, height: 844 });
    const filters = page.getByRole("navigation", { name: "People filters" });
    const positions = await filters.getByRole("link").evaluateAll(links => links.map(a => [a.offsetLeft, a.offsetTop]));
    expect(positions.length === 6 && new Set(positions.map(p => p[0])).size === 2 && new Set(positions.map(p => p[1])).size === 3, "six aligned phone filters", positions);
    expect(await filters.locator('[aria-current="page"]').allTextContents().then(t => t.join() === "Everyone"), "only Everyone selected");
    const row = table.getByRole("row").filter({ hasText: "Priya Raman" });
    expect(await row.locator("th, td").evaluateAll(cells => cells.length === 5 && cells.every(el => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && box.height > 0;
    })), "all five phone fields visible without panning");
    expect(/they emailed/.test(await row.innerText()) && /in 2 days/.test(await row.innerText()), "contact source and birthday on the phone", await row.innerText());
    expect(await row.getByRole("checkbox").isChecked(), "Priya's existing priority stays on");
    await shot("people-phone");
    const acme = page.getByRole("link", { name: "Acme", exact: true });
    await acme.focus();
    await page.keyboard.press("Tab");
    const cadence = page.getByRole("combobox", { name: "Keep in touch with Acme" });
    expect(await cadence.evaluate(el => el === document.activeElement), "Tab from Acme reaches cadence");
    await cadence.selectOption({ label: "Every 3 months" });
    await page.waitForFunction(() => document.querySelector('select[aria-label="Keep in touch with Acme"]')?.value === "90");
    await page.keyboard.press("Tab");
    const mail = page.getByRole("checkbox", { name: "Acme's mail reaches the agent at once" });
    expect(await mail.evaluate(el => el === document.activeElement && !el.checked), "Tab reaches the unchanged mail checkbox");
    const settings = psql("SELECT keep_in_touch_days, priority FROM entity WHERE name = 'Acme'").trim();
    expect(settings === "90|f", "cadence saved without enabling priority mail", settings);
    expect(await row.getByRole("checkbox").isChecked(), "changing Acme's cadence leaves Priya's priority on");
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.click('a:has-text("Priya Raman")');
    await page.waitForSelector("text=Waiting on them");
    await settle();
    await shot("people-3-hub");
    console.log("hub waiting:", await page.locator('section:has-text("Waiting on them") li').allInnerTexts());
    console.log("hub mail:", await page.locator('section:has(h2:text("Mail")) li').allInnerTexts());
  },

  async search() {
    psql("DELETE FROM page WHERE slug IN ('topics/stargazing', 'notes/stargazing-on-friday')");
    lor(["page", "create", "topics/stargazing", "--title", "Stargazing on the coast with a long list of places to visit when the sky is clear"], "Pack the binoculars.");
    const counts = () => psql("SELECT count(*), (SELECT count(*) FROM intent) FROM page").trim();
    const before = counts();
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.goto(`${BASE}/search`);
    await settle();
    const field = page.getByRole("searchbox", { name: "Search", exact: true });
    expect(await field.isVisible() && await page.getByLabel("Search everything").count() === 0, "only the page search field");
    const writes = [];
    page.on("request", req => { if (req.method() === "POST") writes.push(new URL(req.url()).pathname); });
    await field.fill("Stargazing");
    await field.press("Enter");
    const results = page.getByRole("list", { name: "Found" });
    await results.getByRole("link", { name: /^Open Stargazing/ }).waitFor();
    expect(await results.evaluate(el => el.children.length === 1 && el.firstElementChild.offsetWidth === el.offsetWidth), "a single result spans the full list");
    await shot("search-wide");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await shot("search-phone");
    const create = page.locator("section").filter({ has: page.getByRole("button", { name: "New note" }) });
    for (const name of ["Add task", "New note", "Ask Agent"]) {
      expect(await create.getByRole("button", { name, exact: true }).isVisible(), name + " available");
    }
    const newNote = create.getByRole("button", { name: "New note" });
    const body = page.getByRole("textbox", { name: "Note text" });
    await newNote.press("Enter");
    await body.waitFor();
    expect(await body.inputValue() === "Stargazing" && new URL(page.url()).pathname === "/notes" && !page.url().includes("Stargazing"), "unsaved words in the Notebook editor only");
    await shot("search-draft-phone");
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Cancel" }).click();
    await body.waitFor({ state: "detached" });
    await page.reload();
    await settle();
    expect(await body.count() === 0, "cancelled note stays closed after reload");
    await page.goBack();
    await field.waitFor();
    const long = "Stargazing" + "x".repeat(85);
    await field.fill(long);
    await field.press("Enter");
    await create.getByText(long, { exact: true }).first().waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "unbroken search text fits on the phone");
    await field.fill("Stargazing on Friday");
    await field.press("Enter");
    await create.getByText("Stargazing on Friday", { exact: true }).first().waitFor();
    await newNote.click();
    await body.waitFor();
    expect(await body.inputValue() === "Stargazing on Friday", "draft retains the date in the submitted words");
    const edited = "Stargazing on Friday\nTake the telescope.";
    await body.fill(edited);
    await settle();
    expect(counts() === before && !writes.length, "search, prefill, cancel and editing make no writes", writes);
    await page.getByRole("button", { name: "Save note" }).click();
    await page.waitForURL(/slug=notes%2Fstargazing-on-friday/);
    expect(psql("SELECT body FROM page WHERE slug = 'notes/stargazing-on-friday'").trim() === edited, "Save note stores the edited text without a title field");
    await page.reload();
    await page.getByRole("textbox", { name: /^Stargazing on Friday$/i }).waitFor();
    expect(await page.getByRole("heading", { level: 2, name: /^Stargazing on Friday$/i }).isVisible(), "the first line names the reopened note and its editor");
    await shot("search-saved-phone");
  },

  async notes() {
    psql(`DELETE FROM page WHERE slug NOT IN ('agent', 'me', 'inbox'); UPDATE intent SET waiting_on_entity_id = NULL; DELETE FROM entity_identifier; DELETE FROM entity; DELETE FROM observation;`);
    const entity = JSON.parse(lor(["entity", "upsert", "--kind", "person", "--name", "Priya Raman", "--email", "priya@example.com"]));
    lor(["page", "create", "people/priya-raman", "--title", "Priya Raman", "--entity", entity.id],
      "# Priya Raman\n\nMoved to Austin in March [^move] and prefers calls to email. See [[me]] and [[topics/austin]].\n\n[^move]: mail:18c2f4a9d0e1b2c3 \"we close on the house March 3\"\n");
    lor(["page", "update", "people/priya-raman", "--base", "1", "--find", "prefers calls to email", "--replace", "HATES phone calls", "--note", "a wrong edit"]);
    lor(["page", "create", "topics/austin", "--title", "Austin"], "# Austin\n\nWhere [[people/priya-raman|Priya]] lives now. Trip ideas in [[topics/travel]].\n");
    lor(["page", "create", "topics/travel", "--title", "Travel"], "# Travel\n\nPlaces: [[topics/austin]].\n");
    lor(["page", "create", "projects/wedding", "--title", "Wedding"], "# Wedding\n\nVenues, vendors. Ask [[people/priya-raman]].\n");
    const y = new Date(Date.now() - 86400000 - 7 * 3600000).toISOString().slice(0, 10);
    lor(["page", "create", `days/${y}`, "--title", y], `# ${y}\n\nA quiet day. Called [[people/priya-raman|Priya]] about the [[projects/wedding|wedding]].\n`);

    await page.setViewportSize({ width: 1500, height: 950 });
    await page.goto(`${BASE}/notes`);
    await settle();
    await shot("notes-1-index");
    await page.getByRole("searchbox", { name: "Search notebook" }).fill("vendors");
    await page.getByText("1 matching page", { exact: true }).waitFor();
    await page.getByText(/Ask Priya Raman/).waitFor();
    if (await page.getByText(/\[\[people/).count()) throw new Error("raw wiki link in a Notebook excerpt");
    await shot("notes-1-search");
    await page.getByRole("searchbox", { name: "Search notebook" }).fill("");
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "New note" }).click();
    await page.getByLabel("Note text").fill("Pottery class\nTry a cobalt glaze");
    await shot("notes-capture-phone");
    await page.getByRole("button", { name: "Save note" }).click();
    await page.waitForURL(/slug=notes%2Fpottery-class/);
    await page.locator(".cm-line", { hasText: "cobalt" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" on stoneware");
    await page.getByRole("link", { name: "All pages" }).click();
    await page.getByLabel("Started by me").check();
    await page.getByRole("link", { name: /Pottery class/ }).click();
    await page.locator(".cm-line", { hasText: "on stoneware" }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the editor fits a narrow window");
    expect(await page.getByText(/started by you · version/).isVisible(), "the note shows who started it");
    expect(await page.getByRole("heading", { level: 2, name: /^Pottery class$/i }).isVisible(), "the text-only note reopens with its saved title");
    expect(await page.getByRole("textbox", { name: /^Pottery class$/i }).isVisible(), "the note title names the editor");
    await shot("notes-read-phone");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("button", { name: "New note" }).click();
    await page.getByLabel("Title", { exact: true }).fill("Word".repeat(40));
    await page.getByLabel("Note text").fill("A narrow screen still works.");
    await page.getByRole("button", { name: "Save note" }).click();
    await page.locator(".cm-line", { hasText: "A narrow screen" }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "long unbroken titles and paths wrap");
    await shot("notes-long-phone");
    await page.goto(`${BASE}/notes`);
    await page.setViewportSize({ width: 1500, height: 950 });
    await settle();
    await page.click('a:has-text("Priya Raman")');
    await page.waitForSelector("text=HATES phone calls");
    await settle();
    await shot("notes-2-page");
    console.log("gmail link:", await page.locator('[data-url*="mail.google.com"]').first().getAttribute("data-url"));
    console.log("links here:", await page.locator('section:has(h4:has-text("Links here")) li').allInnerTexts());

    await page.click(`button:has-text("Take back the agent's last edit")`);
    await page.waitForSelector("text=prefers calls to email");

    // Typing saves by itself, and a run of typing is one version.
    const ed = page.locator(".cm-content");
    const versions = () => psql("SELECT string_agg(version || ':' || via, ' ' ORDER BY version) FROM page_version v JOIN page p ON p.id = v.page_id WHERE p.slug = 'people/priya-raman'").trim();
    await page.locator(".cm-line", { hasText: "Moved to Austin" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" She has a dog called Biscuit.");
    await page.waitForSelector("text=Saved", { timeout: 5000 });
    await page.keyboard.type(" And a cat.");
    await page.waitForFunction(() => document.body.innerText.includes("Saved") && !document.body.innerText.includes("Saving"));
    await page.waitForTimeout(1600);
    console.log("versions after typing:", versions());

    // [[ suggests pages; the link reads as the page's title once the cursor leaves the line.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Ask about [[trav");
    await page.waitForSelector(".cm-tooltip-autocomplete");
    await shot("notes-2b-suggest");
    await page.keyboard.press("Enter");
    await page.keyboard.type(" and [[Home Network");
    await page.waitForSelector('.cm-tooltip-autocomplete li:has-text("New page")');
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(1600);
    console.log("body now:", JSON.stringify(psql("SELECT body FROM page WHERE slug = 'people/priya-raman'").trim()));
    await shot("notes-2c-links");

    // The agent writes while this page is open and nothing is unsaved: it simply appears.
    lor(["page", "update", "people/priya-raman", "--append"], "- The agent added this meanwhile.\n");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForSelector(".cm-content >> text=The agent added this meanwhile");
    console.log("agent edit picked up:", true);

    console.log("agent lines marked:", await page.locator(".cm-by-agent").count());

    // The agent writes elsewhere while there is unsaved typing: merged, nothing asked.
    await page.locator(".cm-line", { hasText: "Ask about" }).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Mine.");
    lor(["page", "update", "people/priya-raman", "--append"], "- And this, too.\n");
    await page.waitForSelector("text=Merged with the agent's edit");
    await page.waitForFunction(() => document.body.innerText.includes("Saved") && !document.body.innerText.includes("Saving"));
    await page.waitForTimeout(400);
    const body = psql("SELECT body FROM page WHERE slug = 'people/priya-raman'");
    console.log("merged:", body.includes("Mine.") && body.includes("And this, too."));

    // Different words of one paragraph: merged, nothing asked.
    await page.locator(".cm-line", { hasText: "Biscuit" }).click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\nShe walks him at seven.");
    const head0 = psql("SELECT head_version FROM page WHERE slug = 'people/priya-raman'").trim();
    lor(["page", "update", "people/priya-raman", "--base", head0, "--find", "called Biscuit", "--replace", "called Biscotti"]);
    await page.waitForFunction(() => document.body.innerText.includes("Saved") && !document.body.innerText.includes("Saving"));
    await page.waitForTimeout(400);
    const words = psql("SELECT body FROM page WHERE slug = 'people/priya-raman'");
    console.log("word-level merge:", words.includes("Biscotti") && words.includes("walks him at seven"));

    // The same words changed both ways: only that passage is put to you.
    await page.locator(".cm-line", { hasText: "walks him" }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await page.keyboard.type("She walks him at eight.");
    const head = psql("SELECT head_version FROM page WHERE slug = 'people/priya-raman'").trim();
    lor(["page", "update", "people/priya-raman", "--base", head, "--find", "at seven", "--replace", "at six"]);
    await page.waitForSelector('section[aria-label="Settle the clash"]');
    await shot("notes-2d-clash");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Goals" }).click();
    expect(await page.getByRole("region", { name: "Settle the clash" }).isVisible(), "leaving a clash keeps both edits on screen");
    await page.click('button:has-text("Keep yours")');
    await page.click('section[aria-label="Settle the clash"] button:has-text("Done")');
    await page.waitForFunction(() => document.body.innerText.includes("Saved") && !document.body.innerText.includes("Saving"));
    await page.waitForTimeout(400);
    const settled = psql("SELECT body FROM page WHERE slug = 'people/priya-raman'");
    console.log("clash settled as mine:", settled.includes("at eight") && !settled.includes("at six") && settled.includes("Biscotti"));

    // Take back one old agent edit, keeping everything since.
    const agentV = psql("SELECT min(v.version) FROM page_version v JOIN page p ON p.id = v.page_id WHERE p.slug = 'people/priya-raman' AND v.via = 'agent' AND v.body LIKE '%meanwhile%'").trim();
    await page.click('button:has-text("History")');
    await page.locator("li", { hasText: `Version ${agentV}` }).getByRole("button", { name: "take back" }).click();
    await page.waitForSelector(`text=Took back version ${agentV}`);
    await page.waitForTimeout(800);
    const after = psql("SELECT body FROM page WHERE slug = 'people/priya-raman'");
    console.log("took back:", !after.includes("meanwhile") && after.includes("Biscotti") && after.includes("And this, too."));
    await shot("notes-2e-history");
    console.log("versions:", versions());

    // A link to a page nobody wrote starts it.
    await page.locator(".cm-wikilink-missing").first().click();
    await page.waitForURL(/slug=home-network/);
    await page.waitForSelector(".cm-content >> text=Home Network");
    console.log("started:", psql("SELECT slug || ' / ' || title FROM page WHERE slug = 'home-network'").trim());
    await page.goBack();
    await page.waitForSelector(".cm-wikilink >> text=Travel");
    await page.locator(".cm-wikilink", { hasText: "Travel" }).click();
    await page.waitForURL(/slug=topics%2Ftravel/);
    console.log("followed to:", page.url());

    await page.goto(`${BASE}/notes?view=graph`);
    await settle();
    await shot("notes-3-graph");
    await page.locator('[data-slug="topics/austin"]').click();
    await page.waitForURL(/slug=topics/);
    await settle();
    await shot("notes-4-graph-selected");
    await page.locator('[data-slug="topics/austin"]').click();
    await page.waitForSelector("text=Trip ideas");
    console.log("opened from graph:", page.url());

    await page.goto(`${BASE}/?date=${y}`);
    await settle();
    await shot("notes-5-day-record");
    await page.goto(`${BASE}/search?q=austin`);
    await settle();
    await shot("notes-6-search");
    console.log("search kinds:", await page.locator("li .chip").allInnerTexts());
  },

  // In New York it's almost midnight on the eve of the spring clock change.
  // Chrome runs in Los Angeles. The links and deadlines use the server's local day.
  async dates() {
    const day = "2027-03-13";
    const tomorrow = "2027-03-14";
    const clock = `at=${day}T23:59`;
    psql(`
      DELETE FROM google_sync_state;
      INSERT INTO google_sync_state (calendar_id, summary, last_polled_at) VALUES ('cal', 'cal', ${at(day, 23.99)});
      INSERT INTO google_event (calendar_id, event_id, title, t_start, t_end) VALUES
        ('cal', 'walk', 'Walk with Sam', ${at(tomorrow, 9)}, ${at(tomorrow, 10)}),
        ('cal', 'train', 'Train to the city', ${at(tomorrow, 15)}, ${at(tomorrow, 16.5)});
      DELETE FROM intent WHERE source_ref = 'dates-fixture';
      INSERT INTO intent (id, type, title, due_at, source_ref) VALUES
        (gen_random_uuid(), 'task', 'Renew the passport', ${at(tomorrow, 0)}, 'dates-fixture'),
        (gen_random_uuid(), 'task', 'Send the revised introduction and illustrations to the reading group', ${at(tomorrow, 23.99)}, 'dates-fixture');`);
    const records = () => psql(`
      SELECT md5(json_agg(b ORDER BY id)::text) FROM time_block b;
      SELECT md5(json_agg(c ORDER BY id)::text) FROM commitment c;
      SELECT md5(json_agg(i ORDER BY id)::text) FROM intent i;`);
    const before = records();
    const selected = async (label) => {
      const links = await page.locator('nav[aria-label="Main"] a[aria-current="page"]').allTextContents();
      expect(links.length === 1 && links[0] === label, `only ${label} highlighted`, links);
    };
    const main = page.getByRole("main");
    const review = main.getByRole("link", { name: "Review actual time" });
    const pick = page.getByLabel("Calendar date");
    const plan = async () => {
      await main.getByRole("heading", { name: "Tomorrow’s plan" }).waitFor();
      await main.getByRole("link", { name: "Renew the passport", exact: true }).waitFor();
      await selected("Calendar");
      expect(new URL(page.url()).pathname === "/calendar" && await pick.inputValue() === tomorrow, "tomorrow in Calendar");
      expect(!await review.count() && !await page.locator("[data-session]").count(), "no actual time review in the future");
    };
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/?${clock}`);
    await settle();
    await selected("Today");
    const next = main.getByRole("link", { name: "Plan tomorrow" });
    await next.focus();
    await page.keyboard.press("Enter");
    await plan();
    const agenda = main.getByRole("list", { name: "Schedule" });
    expect(/Walk with Sam[\s\S]*5h open[\s\S]*Train to the city/.test(await agenda.innerText()), "a five-hour opening between commitments");
    await shot("tomorrow");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "date controls and long titles fit at 390px");
    await shot("tomorrow-phone");
    // Chrome emits even the intermediate year 0002. No segment should navigate on its own.
    const selectedDate = () => new URL(page.url()).searchParams.get("date");
    await pick.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("2026");
    expect(await pick.inputValue() === "2026-03-14" && selectedDate() === tomorrow, "a four-digit year stays editable");
    await page.keyboard.press("Enter");
    await page.waitForURL(/date=2026-03-14/);
    await review.waitFor();
    await pick.focus();
    await page.keyboard.type("04152026");
    expect(await pick.inputValue() === "2026-04-15" && selectedDate() === "2026-03-14", "all eight digits before navigating");
    await page.keyboard.press("Enter");
    await page.waitForURL(/date=2026-04-15/);
    await main.getByText("Wednesday, 15 April 2026").waitFor();
    const go = main.getByRole("button", { name: "Go", exact: true });
    await pick.fill("2027-03-21");
    await go.click();
    await main.getByText(/Outside the last sync window/).waitFor();
    expect(!/open/i.test(await agenda.innerText()) && !await review.count(), "no invented free time outside calendar coverage");
    await shot("outside");
    await pick.fill(day);
    await go.click();
    await review.waitFor();
    expect(/14h gap/.test(await agenda.innerText()), "at 23:59 the waking day is a past gap");
    await review.click();
    await next.waitFor();
    await selected("Time");
    await next.click();
    await plan();
    await page.goto(`${BASE}/?date=${tomorrow}&view=time&${clock}`);
    await plan();
    await page.goto(`${BASE}/?date=${tomorrow}&${clock}`);
    await plan();
    await page.goto(`${BASE}/?date=${tomorrow}&view=time&at=${tomorrow}T00:00`);
    await next.waitFor();
    await selected("Time");
    await main.getByRole("link", { name: "Previous day" }).click();
    await main.getByRole("link", { name: "Today", exact: true }).waitFor();
    await selected("Time");
    expect(new URL(page.url()).searchParams.get("date") === day, "Time steps back to yesterday after midnight");
    await main.getByRole("link", { name: "Today", exact: true }).click();
    await next.waitFor();
    await selected("Time");
    await page.goto(`${BASE}/?date=${day}&at=${tomorrow}T00:01`);
    await page.getByRole("heading", { name: "Day", exact: true }).waitFor();
    await selected("Today");
    await shot("yesterday");
    psql("UPDATE google_sync_state SET last_polled_at = NULL");
    await page.goto(`${BASE}/calendar?date=${tomorrow}&${clock}`);
    await plan();
    await main.getByText(/No calendar sync recorded/).waitFor();
    expect(!/open/i.test(await agenda.innerText()), "deadlines remain without a sync and no free time is promised");
    await shot("missing-sync");
    expect(records() === before, "browsing leaves timers, sessions, commitments and tasks untouched");
  },

  // Today as src/routes/index.tsx draws it, on the test server's fixed clock (`?at=`, src/server/clock.ts)
  // so the timer has real minutes in it: the lists come right after the arc and lanes, the brief opens and closes
  // by mouse and keyboard and stays open across a data refresh; the goals read as facts ("No data yet", last touched),
  // the day's breakdown lists Work, Sleep, Leisure and Admin, and the habits show what the phone sensed. The one timer
  // is in the page head: start at 15:30 from its picker, switch to Work at 16:00, stop at 16:10, then select the
  // Dentist block in the Planned and actual lanes and relabel it, remembering the title.
  async today() {
    const day = DAY();
    psql(`
      DELETE FROM intent_link; UPDATE time_block SET commitment_id = NULL; DELETE FROM commitment;
      DELETE FROM time_block_observation; DELETE FROM time_block; DELETE FROM google_event; DELETE FROM attribution_rule; DELETE FROM intent WHERE NOT system;
      DELETE FROM google_sync_state;
      INSERT INTO google_sync_state (calendar_id, summary, last_polled_at) VALUES ('cal', 'cal', ${at(day, 15.5)});
      INSERT INTO google_event (calendar_id, event_id, title, t_start, t_end, all_day) VALUES
        ('cal', 'standup', 'Standup', ${at(day, 9)}, ${at(day, 9.5)}, false),
        ('cal', 'hold', 'Afternoon hold', ${at(day, 13)}, ${at(day, 17)}, false),
        ('cal', 'dentist', 'Dentist', ${at(day, 14)}, ${at(day, 15)}, false),
        ('cal', 'visit', 'Priya in town', ${at(day, 0)}, ${at(day, 24)}, true);
      INSERT INTO google_event (calendar_id, event_id, title, t_start, t_end, event_type) VALUES ('cal', 'focus', 'Focus time', ${at(day, 10)}, ${at(day, 12)}, 'focusTime');
      INSERT INTO intent (id, type, title, weight, weekly_hour_target) VALUES (gen_random_uuid(), 'goal', 'Ship Life on Rails', 3, 10);
      INSERT INTO intent (id, type, title) VALUES (gen_random_uuid(), 'project', 'Health admin');
      -- Two tasks due tomorrow: the sooner one needs longer than any free stretch, so the slot offers the other.
      INSERT INTO intent (id, type, title, due_at, estimate_hours) VALUES
        (gen_random_uuid(), 'task', 'Rewrite the whole spec', ${at(day, 30)}, 20),
        (gen_random_uuid(), 'task', 'Renew the passport', ${at(day, 33)}, 1);
      -- A timer block nobody labelled, so the strip asks for a label.
      INSERT INTO time_block (id, t_start, t_end, origin) VALUES (gen_random_uuid(), ${at(day, 12)}, ${at(day, 12.5)}, 'manual');
      -- Four habits, and what the phone sensed this week toward three of them. Nothing logs a habit.
      INSERT INTO intent (id, type, title, frequency, frequency_horizon) VALUES
        (gen_random_uuid(), 'habit', 'Walk or work out', 2, 'week'), (gen_random_uuid(), 'habit', 'Call home', 1, 'week'),
        (gen_random_uuid(), 'habit', 'Message a friend', 1, 'week'), (gen_random_uuid(), 'habit', 'PT exercises', 5, 'week');
      DELETE FROM observation WHERE payload->>'kind' IN ('steps', 'exercise', 'call', 'sms', 'whatsapp') AND t_start >= ${at(day, -8 * 24)};
      INSERT INTO observation (id, t_start, t_end, device, source, title, payload) VALUES
        (gen_random_uuid(), ${at(day, 0)}, ${at(day, 24)}, 'fold', 'android', '4210 steps', '{"kind":"steps","count":4210,"date":"${day}"}'),
        (gen_random_uuid(), ${at(day, -5)}, ${at(day, -4.3)}, 'fold', 'android', 'Amma', '{"kind":"call","direction":"out","phone":"+14155550100","name":"Amma","duration_s":2520}'),
        (gen_random_uuid(), ${at(day, -4)}, ${at(day, -4)}, 'fold', 'android', 'Unknown', '{"kind":"call","direction":"missed","phone":"+14155550101","duration_s":0}'),
        (gen_random_uuid(), ${at(day, -3)}, ${at(day, -3)}, 'fold', 'android', 'Lena', '{"kind":"whatsapp","direction":"out","chat":"fixture-lena","group":false,"chat_name":"Lena","text":"icons?"}'),
        (gen_random_uuid(), ${at(day, -2)}, ${at(day, -2)}, 'fold', 'android', 'Lena', '{"kind":"whatsapp","direction":"in","chat":"fixture-lena","group":false,"chat_name":"Lena","text":"sent"}');
      DELETE FROM page WHERE slug = 'briefs/${day}';
    `);
    lor(["intent", "create", "--type", "task", "--title", "Call the dentist back", "--flag", "They need an answer about Thursday."]);
    lor(["intent", "create", "--type", "task", "--title", "Find a physio near work", "--assign", "agent"]);
    lor(["intent", "create", "--type", "task", "--title", "Compare the two quotes", "--assign", "agent"]);
    lor(["page", "create", `briefs/${day}`, "--title", `Brief ${day}`], "Finish the spec before the design review at 14:00. Lena is waiting on the icon sizes.\n\n- 09:30 standup, 14:00 dentist.\n- One flag: the dentist.\n");
    const local = (col) => `to_char(${col} AT TIME ZONE '${SERVER_TZ}', 'HH24:MI')`;
    // Today's blocks, one a line. Phone and place blocks from earlier data (the demo set) stay; they are fill below the calendar.
    const blocks = () =>
      psql(`SELECT ${local("b.t_start")} || '-' || coalesce(${local("b.t_end")}, 'open') || ' ' || b.origin || ' ' || coalesce(b.title, '') || ' -> ' || coalesce(i.title, '-')
              || CASE WHEN b.paused_at IS NOT NULL THEN ' [paused ' || ${local("b.paused_at")} || ']' ELSE '' END || CASE WHEN b.committed THEN ' [committed]' ELSE '' END
            FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id WHERE b.t_start >= ${at(day, 0)} AND b.t_start < ${at(day, 24)} ORDER BY b.t_start`).trim();
    const lanes = page.locator('section[aria-label="Planned and actual"]');
    // The page's sections in order after the lanes: each panel's heading, and the Ask box.
    const order = () =>
      page.evaluate(() => {
        const lanes = document.querySelector('section[aria-label="Planned and actual"]');
        const after = (el) => lanes && lanes.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
        return [...document.querySelectorAll("main h2, main input[aria-label='Ask the agent']")]
          .filter(after)
          .map((el) => (el.tagName === "INPUT" ? "Ask" : el.textContent.trim()));
      });
    const briefToggle = page.locator('button[aria-controls="brief-rest"]');
    const briefOpen = async () => (await briefToggle.getAttribute("aria-expanded")) === "true" && (await page.locator("#brief-rest").isVisible());
    const actual = (text) => lanes.locator(`button[title*="${text}"]`);
    // The one timer: the control in the page head, and the picker it opens over the page.
    const head = page.locator("main header").first();
    const stop = head.getByRole("button", { name: "Stop", exact: true });
    const card = head.locator('[data-timer="running"]');
    const headStart = head.getByRole("button", { name: "Start timer", exact: true });
    const picker = page.locator("#timer-picker");
    const titleBox = picker.locator('input[placeholder="What are you doing? (optional)"]');
    const panelOf = (title) => page.locator("section", { has: page.locator("h2", { hasText: title }) }).last();
    // Whether a click at the element's middle lands on it: nothing else, such as the lanes' hour row, lies over it.
    const onTop = (loc) =>
      loc.evaluate((el) => {
        el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit && el.contains(hit) ? "on top" : `covered by <${hit?.tagName.toLowerCase()} class="${hit?.getAttribute("class") ?? ""}">`;
      });

    await page.setViewportSize({ width: 1500, height: 950 });
    await page.goto(`${BASE}/?at=${day}T15:30`);
    await settle();
    await shot("today-1-open");
    const first = await order();
    expect(
      ["Your tasks", "Habits", "Flagged for you", "Goals", "Where today went", "Ask"].every((h, i) => first[i] === h),
      "Tasks and habits first, then flags, goals and where the day went, then the Ask box",
      first,
    );
    const dueText = await panelOf("Your tasks").innerText();
    expect(/All 5 tasks/.test(dueText) && /Rewrite the whole spec/.test(dueText) && !/Renew the passport|Call the dentist back|Compare the two quotes|Find a physio near work/.test(dueText),
      "Your tasks to link to all five tasks and show only actionable personal tasks", dueText);
    // Honest numbers. A goal with no committed time says so; it is never 0 against its target.
    const goalRow = () => panelOf("Goals").locator("[data-goal]", { hasText: "Ship Life on Rails" }).innerText();
    expect(/No data yet · 10h a week/i.test(await goalRow()) && !/0 \/ 10|last touched/i.test(await goalRow()), "the goal with no hours to read No data yet · 10h a week, with no 0 / 10h and no last touched", await goalRow());
    // The day's breakdown: nothing is counted yet, and the four categories that are no goal are listed anyway.
    const went = panelOf("Where today went");
    const wentRows = () => went.locator("[data-time-row]").evaluateAll((rows) => rows.map((r) => r.innerText.replace(/\s+/g, " ").trim()));
    expect(/No data yet/i.test(await went.locator("header").innerText()), "Where today went to say No data yet before anything is counted", await went.locator("header").innerText());
    expect(JSON.stringify((await wentRows()).slice(0, 4)) === JSON.stringify(["Work —", "Sleep —", "Leisure —", "Admin —"]), "Work, Sleep, Leisure and Admin listed in the breakdown, each with no time yet", await wentRows());
    expect((await wentRows()).some((r) => /^Not counted \(unlabelled, or a guess\) 30m$/i.test(r)), "the unlabelled half hour named as not counted", await wentRows());
    // The habits, with what the phone sensed, and no form to fill in.
    const habits = panelOf("Habits");
    const habit = (title) => habits.locator(`[data-habit="${title}"]`).innerText();
    expect(/Sensed by phone · 4,210 steps today · 4,210 steps in 7 days \(1 day reported\)/i.test(await habit("Walk or work out")), "Walk or work out to show today's steps and the week's", await habit("Walk or work out"));
    expect(/0 of 1 logged in the last 7 days\s+Sensed by phone · 1 call in the last 7 days · Amma 42m/i.test(await habit("Call home")), "Call home to show the one call that connected, with Amma, and not the missed one", await habit("Call home"));
    expect(/1 message sent to 1 person in the last 7 days · Lena/i.test(await habit("Message a friend")), "Message a friend to show the one sent message, to Lena", await habit("Message a friend"));
    expect(/No sensor for this one/i.test(await habit("PT exercises")), "PT exercises to say no sensor sees it", await habit("PT exercises"));
    expect((await habits.locator("input, select, textarea").count()) === 0, "no check-in form on the habit rows");
    // One timer on the page: Start timer in the page head, and no second set of timer buttons under the arc.
    expect((await page.locator("main").getByRole("button", { name: "Start timer", exact: true }).count()) === 1, "one Start timer button on Today");
    expect((await page.getByRole("button", { name: /Something else|^Pause$/ }).count()) === 0, "no timer card under the arc: no Something else…, no Pause");
    const needs = page.locator("h2", { hasText: "Flagged for you" });
    const firstNeed = page.locator("section", { has: needs }).locator("li").first();
    const bottom = await firstNeed.evaluate((el) => (window.scrollY === 0 ? el.getBoundingClientRect().bottom : Infinity));
    expect(bottom <= 950, "the first Flagged for you item inside the 950px window without scrolling", `bottom at ${Math.round(bottom)}px`);
    await habits.screenshot({ path: path.join(out, "today-logged-and-sensed.png"), scale: "css" });
    // The strip under the lanes: the legend behind its help mark, the label hint while a block has no label, one free slot.
    const legendMark = page.getByRole("button", { name: "What the lanes mean" });
    const legend = page.locator("#lanes-legend");
    const legendText = "Solid: counted · dashed: a guess, not counted";
    expect(!(await legend.isVisible()), "the legend not printed on the page until asked for");
    await legendMark.hover();
    expect((await legend.isVisible()) && (await legend.innerText()).startsWith(legendText), "the legend shown on hovering its help mark", await legend.innerText());
    await shot("today-1c-legend");
    await page.mouse.move(5, 5);
    expect(!(await legend.isVisible()), "the legend gone when the pointer leaves");
    await legendMark.click();
    await page.mouse.move(5, 5);
    expect((await legend.isVisible()) && (await legendMark.getAttribute("aria-expanded")) === "true", "the legend held open by a click");
    await legendMark.click();
    await page.mouse.move(5, 5);
    expect(!(await legend.isVisible()), "the legend closed by a second click");
    await page.keyboard.press("Shift");
    await legendMark.focus();
    expect(await legend.isVisible(), "the legend shown while its help mark has keyboard focus");
    await page.keyboard.press("Escape");
    expect(!(await legend.isVisible()), "the legend hidden by Escape while its help mark keeps focus");
    await legendMark.blur();
    await legendMark.hover();
    await page.keyboard.press("Escape");
    expect(!(await legend.isVisible()), "the legend hidden by Escape while the pointer stays on its help mark");
    await page.mouse.move(5, 5);
    const hint = lanes.getByText("Click a block to label it.");
    expect(await hint.isVisible(), "the label hint while the 12:00 timer block has no label");
    // One next action for the free stretch after the afternoon hold (lor-4s3y): the task due soonest that fits by its
    // estimate, why, and the flagged call as the other choice. The 20-hour rewrite does not fit and is not offered.
    const nextUp = page.locator("[data-next-up]");
    const priority = page.locator(".day-brief");
    expect(/Next free · 17:00–22:00/i.test(await priority.innerText()) && (await priority.boundingBox()).y < (await lanes.boundingBox()).y,
      "the morning priority with next free time above the lanes");
    expect(await nextUp.getByRole("button", { name: /^Start / }).count() === 1, "one visible suggested Start");
    await nextUp.locator("summary").focus();
    await page.keyboard.press("Enter");
    const nextText = await nextUp.innerText();
    expect(
      (await nextUp.count()) === 1 && /Renew the passport/.test(nextText) && /Due tomorrow/.test(nextText)
        && /1h estimated, fits/.test(nextText) && /Or\s+Call the dentist back/.test(nextText) && !/Rewrite the whole spec/.test(nextText)
        && (await nextUp.getByRole("button", { name: "Start Renew the passport", exact: true }).count()) === 1,
      "one next action for 17:00–22:00: Renew the passport, due tomorrow, 1h estimated and fits, with Start, and the flagged call as the other choice",
      nextText,
    );
    expect((await lanes.locator("[data-free-slot]").count()) === 0, "no second free-slot chip under the lanes");
    const main = await page.locator("main").textContent();
    expect(!/Calendar confirmed|time accounted for/i.test(main) && /Too much\? Reset visibility/.test(main), "the footer without a percentage, with Reset visibility", main.slice(-200));
    expect(!/starving|behind on its hours|under target/i.test(main), "no goal called starving, behind or under target on Today", main.slice(0, 400));
    expect(!/Compare the two quotes|Find a physio near work|Work queue/.test(main) && !(await page.locator("[data-today-assistant], [data-work-id]").count()),
      "delegated work and assistant queues stay off Today");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Calendar" }).click();
    const agenda = page.getByRole("list", { name: "Schedule" });
    await agenda.waitFor();
    const schedule = await agenda.innerText();
    expect(/Dentist/.test(schedule) && /17:00–22:00/.test(schedule) && /5h open/.test(schedule), "Calendar includes overlapping events and the gap after both", schedule);
    expect(/1h gap/.test(schedule) && !/1h open/.test(schedule), "past gaps are distinct from the next opening", schedule);
    await shot("calendar-today");
    await page.getByRole("link", { name: "Next day" }).click();
    await agenda.getByText("14h open").waitFor();
    expect(await agenda.getByText("Dentist").count() === 0, "tomorrow has a separate agenda");
    await page.getByRole("main").getByRole("link", { name: "Today", exact: true }).click();
    await agenda.getByText("Dentist").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /^More/ }).click();
    for (const path of ["/review", "/people", "/assistant", "/status"]) {
      expect(await page.locator(`#secondary a[href^="${path}"]`).isVisible(), `mobile More includes ${path}`);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Calendar fits a narrow window");
    await shot("calendar-phone");
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today", exact: true }).click();
    await briefToggle.waitFor();
    // The brief: one line, closed, until opened.
    expect(!(await briefOpen()), "the brief closed on load", await briefToggle.getAttribute("aria-expanded"));
    const lead = page.locator("#brief-lead");
    const leadBox = await lead.evaluate((el) => ({ text: el.textContent, h: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(leadBox.text === "Finish the spec before the design review at 14:00." && leadBox.h <= leadBox.line * 1.5, "the brief's first sentence on one line", leadBox);
    await briefToggle.click();
    expect(await briefOpen(), "the brief open by mouse");
    expect(/Lena is waiting on the icon sizes/.test(await page.locator("#brief-rest").innerText()), "the rest of the brief shown when open");
    await shot("today-1b-brief-open");
    await briefToggle.click();
    expect(!(await briefOpen()), "the brief closed by mouse");
    await briefToggle.focus();
    await page.keyboard.press("Enter");
    expect(await briefOpen(), "the brief open by keyboard (Enter)");
    await page.keyboard.press("Space");
    expect(!(await briefOpen()), "the brief closed by keyboard (Space)");
    // Start: the picker over the page, a title, and the goal picked by search.
    await headStart.click();
    await picker.waitFor();
    expect((await picker.getAttribute("role")) === "dialog" && /Start the timer/i.test(await picker.innerText()), "Start timer to open the picker as a dialog", await picker.innerText());
    const search = picker.locator('input[placeholder="Search goals, projects, habits, tasks…"]');
    await search.waitFor();
    const categories = await picker.locator("[data-category]").allInnerTexts();
    expect(JSON.stringify(categories.map((c) => c.trim().toLowerCase())) === JSON.stringify(["work", "sleep", "leisure", "admin"]), "the picker to offer Work, Sleep, Leisure and Admin as what is not a goal", categories);
    expect(await search.evaluate((el) => el === document.activeElement), "the picker's search focused when it opens");
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 320 });
    const lastChoice = picker.getByRole("button", { name: "No label yet", exact: true });
    await lastChoice.scrollIntoViewIfNeeded();
    expect(await onTop(lastChoice) === "on top", "the last timer choice reachable on a short screen");
    await page.setViewportSize(desktop);
    await titleBox.fill("Writing the spec");
    await search.fill("ship");
    const pickShip = picker.locator("button", { hasText: "Ship Life on Rails" });
    expect((await pickShip.count()) === 1, "the picker to offer Ship Life on Rails for \"ship\"");
    const shipTop = await onTop(pickShip);
    expect(shipTop === "on top", "the picker's Ship Life on Rails button not covered at 1500x950", shipTop);
    await shot("today-1d-picker");
    await pickShip.click();
    await stop.waitFor();
    await settle();
    expect((await picker.count()) === 0, "the picker closed once the timer started");
    expect(/Ship Life on Rails.*Writing the spec/s.test(await card.innerText()), "the timer control to show Ship Life on Rails — Writing the spec", await card.innerText());
    expect((await card.getByRole("button", { name: "Switch", exact: true }).count()) === 1 && (await card.getByRole("button", { name: /Pause|Resume/ }).count()) === 0, "the running timer to offer Switch and Stop, and no Pause", await card.innerText());
    await shot("today-2-running");
    // The same control on every page: once on Today, once on Goals, its label a link to the block on Today.
    const controls = page.locator("[data-timer]");
    expect((await controls.count()) === 1, "the running timer once on Today", await controls.count());
    await page.goto(`${BASE}/goals?at=${day}T15:45`);
    await settle();
    const label = card.locator("a");
    const labelHref = new URL(await label.getAttribute("href"), BASE);
    expect((await controls.count()) === 1 && labelHref.pathname === "/" && labelHref.searchParams.has("block"), "the same timer in the Goals page head, its label linking to the block on Today", labelHref.href);
    expect((await card.getByRole("button", { name: "Stop", exact: true }).count()) === 1, "Stop offered from the Goals page head too");

    // Half an hour later, switch to Work, a category that is no goal: the first block closes and counts at once.
    await page.goto(`${BASE}/?at=${day}T16:00`);
    await settle();
    expect(/\b30m\b/i.test(await card.innerText()), "the running timer to read 30m at 16:00", await card.innerText());
    // Open the brief first: the switch refreshes the page's data, and the brief stays open across it.
    await briefToggle.click();
    await card.getByRole("button", { name: "Switch", exact: true }).click();
    await picker.waitFor();
    expect(/Switch the timer/i.test(await picker.innerText()), "Switch to open the same picker, named for switching", await picker.innerText());
    await picker.locator("[data-category]", { hasText: "Work" }).click();
    await card.getByText("Work").waitFor();
    await settle();
    expect(await briefOpen(), "the brief still open after the switch refreshed the page's data");
    await briefToggle.click();
    const switched = blocks();
    expect(
      /15:30-16:00 manual Writing the spec -> Ship Life on Rails \[committed\]/.test(switched) && /16:00-open manual  -> Work(?! \[)/.test(switched),
      "the switch to close and count the Ship Life on Rails block at 16:00 and open one for Work",
      switched,
    );
    expect(/0\.5 \/ 10h/.test(await goalRow()) && /last touched/i.test(await goalRow()), "the goal to read 0.5 / 10h and when it was last touched, once the switch counted its half hour", await goalRow());
    await shot("today-3-switched");

    // Stop ten minutes later: Work has ten minutes, toward no goal.
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    expect(/\b10m\b/i.test(await card.innerText()), "the Work timer to read 10m at 16:10", await card.innerText());
    await stop.click();
    await headStart.waitFor();
    await settle();
    const stopped = blocks();
    expect(/16:00-16:10 manual  -> Work \[committed\]/.test(stopped) && !/-open /.test(stopped), "the Work block closed at 16:00-16:10 and counted, nothing left open", stopped);
    expect((await actual("Ship Life on Rails").count()) === 1, "one Ship Life on Rails block in the Actual lane", await lanes.locator("button").evaluateAll((bs) => bs.map((b) => b.title)));
    expect((await wentRows()).includes("Work 10m") && (await wentRows()).includes("Ship Life on Rails 30m"), "the breakdown to give Work 10m and Ship Life on Rails 30m", await wentRows());
    expect(/40m counted/i.test(await went.locator("header").innerText()), "the breakdown to count 40m in all", await went.locator("header").innerText());
    expect(/0\.5 \/ 10h/.test(await goalRow()), "the goal still at 0.5 / 10h: Work's ten minutes count toward no goal", await goalRow());
    await shot("today-4-stopped");

    // Stop offers Undo beside the timer: the Work timer comes back running from 16:00, as it was.
    const said = head.locator("[data-timer-said]");
    const notice = page.locator('main p[role="status"]');
    const undo = page.locator('main [role="status"]').getByRole("button", { name: "Undo", exact: true });
    expect(/Stopped\. Time saved\./.test(await said.innerText()) && (await undo.count()) === 1, "the timer to say Stopped. and offer Undo", await said.innerText());
    await undo.click();
    await stop.waitFor();
    await settle();
    expect(blocks() === switched, "Undo puts the timer back as it was before the stop", blocks());
    expect((await undo.count()) === 0 && /Put back\./.test(await said.innerText()), "no Undo once it has been used", await said.innerText());
    await shot("today-4b-stop-undone");
    // Stop again; a navigation ends the offer.
    await stop.click();
    await undo.waitFor();
    await settle();
    expect(blocks() === stopped, "the second stop leaves the same blocks as the first", blocks());
    await page.getByRole("link", { name: "Previous day" }).click();
    await page.locator("h1", { hasText: /^Day$/ }).waitFor();
    await settle();
    await undo.waitFor({ state: "detached", timeout: 5_000 }).catch(() => {});
    expect((await undo.count()) === 0, "no Undo after a navigation", await page.locator("main").innerText().then((t) => t.slice(0, 200)));
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    // Stopping counted the half hour at once: one time_spent commitment on the block, by the owner, with nothing to confirm.
    const counted = () =>
      psql(`SELECT c.id || ' ' || c.kind || ' ' || c.via || ' ' || round(c.value::numeric, 2) FROM commitment c JOIN time_block b ON b.id = c.time_block_id WHERE b.origin = 'manual' AND b.title = 'Writing the spec' ORDER BY c.id`).trim();
    const wasCounted = counted();
    expect(/^\S+ time_spent ui 0\.50$/.test(wasCounted) && /Writing the spec -> Ship Life on Rails \[committed\]/.test(stopped), "the stopped block committed, with one time_spent commitment of half an hour", { wasCounted, stopped });
    // Exercise both replies without handing a test message to an assistant. Only
    // the question's POST is stubbed. Today's loader still refreshes normally.
    const ask = page.getByRole("textbox", { name: "Ask the agent" });
    const askSend = page.locator("form", { has: ask }).getByRole("button", { name: "Send", exact: true });
    const sent = notice.filter({ hasText: "Sent to Assistant" });
    let asks = 0;
    const inbox = (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      if (!request.postData()?.includes("ferry")) return route.abort();
      // Start serializes server-function inputs with Seroval. This dashboard
      // request has only one UUID (its submission ID); avoid depending on that envelope.
      const submissionId = request.postData().match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
      expect(submissionId && request.postData().includes("submission-submit"), "Today uses the versioned submission boundary");
      asks++;
      return asks === 2
        ? route.fulfill({ json: { result: { version: 1, submission_id: submissionId, outcome: "refused", phase: "preflight", code: "assistant-unavailable" }, context: {} } })
        : route.fulfill({ json: { result: { version: 1, submission_id: submissionId, outcome: "accepted", observation_id: "10000000-0000-8000-8000-000000000003" }, context: {} } });
    };
    await page.route("**/*", inbox);
    await ask.fill("When is the ferry?");
    await askSend.click();
    await sent.waitFor();
    await settle();
    expect(await page.getByRole("button", {name:"Start a new submission"}).count() === 0, "a cleared question needs no start-over action");
    expect(await sent.isVisible() && !await ask.inputValue(), "Sent stays after refresh and the submitted text clears");
    await shot("today-ask-sent");
    await ask.press("F");
    await sent.waitFor({ state: "detached" });
    await ask.fill("Which ferry?");
    await askSend.click();
    await notice.getByText(/^Not sent\. Assistant is unavailable/).waitFor();
    await settle();
    expect(await ask.inputValue() === "Which ferry?", "a refused question stays editable");
    await askSend.click();
    await sent.waitFor();
    await settle();
    await page.unroute("**/*", inbox);
    expect(asks === 3, "one request per click, including the explicit retry", asks);
    // Delete the stopped block from its panel, without a confirm; Undo brings it back with its commitment.
    await actual("Ship Life on Rails").click();
    await page.waitForSelector("#relabel-search");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await undo.waitFor();
    await settle();
    expect(!/Writing the spec/.test(blocks()) && /Deleted\./.test(await notice.innerText()), "the block gone at once, and a notice offering Undo", blocks());
    expect(!await sent.count(), "the next action ends the send confirmation");
    await ask.fill("A draft");
    expect(await undo.isVisible(), "typing in Ask leaves a different action's Undo alone");
    await ask.fill("");
    await shot("today-4c-deleted");
    await undo.click();
    await notice.getByText("Put back.").waitFor();
    await settle();
    expect(blocks() === stopped && counted() === wasCounted, "Undo puts the block and the fill back, its commitment with it", { blocks: blocks(), counted: counted() });
    await shot("today-4d-delete-undone");
    // Starting a timer is an action too: it ends the offer. A timer stopped in the minute it
    // started is dropped, so these leave the blocks as they were.
    const startUnlabelled = async () => {
      await headStart.click();
      await picker.getByRole("button", { name: "No label yet", exact: true }).click();
      await stop.waitFor();
    };
    await startUnlabelled();
    expect(/Uncategorized/.test(await card.innerText()), "a timer started with no label to read Uncategorized", await card.innerText());
    await stop.click();
    await undo.waitFor();
    expect(/Under a minute. No time saved/.test(await said.innerText()), "a discarded session explained beside Undo");
    await startUnlabelled();
    await settle();
    expect((await undo.count()) === 0, "no Undo once another timer has started", await said.allInnerTexts());
    // A Stop whose answer arrives after a navigation offers nothing on the page it lands on.
    const answered = Promise.withResolvers();
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (req.method() !== "POST" || !(req.postData() ?? "").includes("stop")) return route.continue();
      const response = await route.fetch();
      await answered.promise;
      await route.fulfill({ response });
    });
    await stop.click();
    await page.getByRole("link", { name: "Previous day" }).click();
    await page.locator("h1", { hasText: /^Day$/ }).waitFor();
    const landed = page.waitForResponse((r) => r.request().method() === "POST" && (r.request().postData() ?? "").includes("stop"));
    answered.resolve();
    await landed;
    await settle();
    await page.unroute("**/*");
    expect((await undo.count()) === 0, "no Undo from a Stop that answered after a navigation", await said.allInnerTexts());
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    expect(blocks() === stopped, "the dropped timers left the blocks as they were", blocks());

    // Select the Dentist block: the calendar fill made it, labelled Meetings.
    const before = blocks();
    expect(/14:00-15:00 calendar Dentist -> Meetings/.test(before), "a 14:00-15:00 calendar block for Dentist, labelled Meetings", before);
    await actual("Dentist").click();
    await page.waitForSelector("#relabel-search");
    expect((await actual("Dentist").getAttribute("class")).includes("outline-txt"), "the Dentist block drawn as selected", await actual("Dentist").getAttribute("class"));
    const panel = page.locator("section", { has: page.locator("#relabel-search") }).last();
    expect(/from the calendar/.test(await panel.innerText()), "the block panel to say it came from the calendar", await panel.innerText());
    const withPanel = await order();
    const needsAt = withPanel.indexOf("Your tasks");
    expect(needsAt >= 1 && withPanel.slice(needsAt, needsAt + 3).join() === "Your tasks,Habits,Flagged for you", "the open block panel between the lanes and tasks", withPanel);
    // Any block can go to a category that is no goal: the panel's picker finds Leisure.
    await page.fill("#relabel-search", "leis");
    expect((await panel.locator("button", { hasText: "Leisure" }).count()) === 1, "the block panel's picker to offer Leisure", await panel.innerText());
    await shot("today-5-panel");
    // Relabel it to Health admin and remember the title.
    await page.getByLabel("Label every “Dentist” this way from now on").check();
    await page.fill("#relabel-search", "health");
    await panel.locator("button", { hasText: "Health admin" }).click();
    await page.waitForSelector("#relabel-search", { state: "detached" });
    await settle();
    const after = blocks();
    expect(/14:00-15:00 calendar Dentist -> Health admin/.test(after), "the Dentist block relabelled to Health admin", after);
    const rules = psql("SELECT match_title || ' -> ' || i.title FROM attribution_rule r JOIN intent i ON i.id = r.intent_id").trim();
    expect(rules === "^Dentist$ -> Health admin", "one rule for the exact title Dentist (^Dentist$) -> Health admin", rules);
    expect(/Health admin/.test(await actual("Dentist").getAttribute("title")), "the lane's Dentist block to read Health admin", await actual("Dentist").getAttribute("title"));
    await shot("today-6-relabelled");
    console.log("blocks:\n" + after);
    // Every block today labelled: the hint goes.
    psql(`UPDATE time_block SET intent_id = (SELECT id FROM intent WHERE title = 'Health admin')
          WHERE intent_id IS NULL AND t_start < ${at(day, 24)} AND coalesce(t_end, 'infinity') > ${at(day, 0)}`);
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    expect((await lanes.getByText("Click a block to label it.").count()) === 0, "no label hint once every block today has a label");

    await page.getByRole("link", { name: "Previous day" }).click();
    await page.waitForURL(/date=/);
    await page.locator("h1", { hasText: /^Day$/ }).waitFor({ timeout: 10_000 }).catch(() => {});
    await settle();
    expect((await page.locator("h1").first().textContent()).trim() === "Day", "the previous day headed Day", await page.locator("h1").first().textContent());
    // A day with nothing counted says so. Unlabelled time is never a big "recorded" number.
    const total = await page.locator('section[aria-label="The waking day"]').innerText();
    expect(/No data yet/i.test(total) && !/\brecorded\b/i.test(total), "a day with nothing counted to read No data yet, with no recorded total", total);
    expect((await page.locator("h2", { hasText: /^Habits$/ }).count()) === 0 && (await page.locator("h2", { hasText: "Where the day went" }).count()) === 1, "a past day to show where it went, and no habits panel");
    await shot("today-7-yesterday");

    // The day's measure is on /status, with what it measures.
    await page.goto(`${BASE}/status?at=${day}T16:10`);
    await settle();
    const status = await page.locator("main").textContent();
    expect(!/Calendar confirmed/.test(status) && /Time accounted for/.test(status) && /has a counted block/.test(status), "Time accounted for on /status with its sentence, and no confirm rate", status.slice(0, 600));
    await shot("today-8-status");

    // The whole priority stays in view at phone width without another tap.
    // 60 characters, the longest the agent may write (a longer first sentence is refused, lor-i6wd).
    const sentence = "Finish the spec before the 14:00 review; send Lena sizes.";
    psql(`DELETE FROM page WHERE slug = 'briefs/${day}'`);
    lor(["page", "create", `briefs/${day}`, "--title", `Brief ${day}`], `${sentence}\n`);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    const leadEl = page.locator("#brief-lead");
    const whole = await leadEl.evaluate((el) => ({ text: el.textContent, fits: el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight }));
    expect((await briefToggle.count()) === 0 && whole.fits && whole.text === sentence, "the whole one-sentence priority visible at 412px", whole);
    await shot("today-9-brief-one-sentence-412");
    // At phone width the picker's buttons take clicks, and Enter in the search still picks the first match.
    await headStart.click();
    await search.fill("health");
    const pickHealth = picker.locator("button", { hasText: "Health admin" });
    const healthTop = await onTop(pickHealth);
    expect(healthTop === "on top", "the picker's Health admin button not covered at 412px", healthTop);
    const fitsPhone = await picker.evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth);
    expect(fitsPhone, "the picker inside the 412px window, with no sideways scroll");
    await shot("today-10-picker-412");
    await search.press("Enter");
    await stop.waitFor();
    await settle();
    expect(/Health admin/.test(await card.innerText()), "Enter in the picker's search to start the timer on the first match, Health admin", await card.innerText());
    // Started and stopped at the same fixed instant, the timer leaves no block (MIN_BLOCK_MS).
    await stop.click();
    await headStart.waitFor();
    await settle();
    // Escape closes the picker without starting anything.
    await headStart.click();
    await picker.waitFor();
    await page.keyboard.press("Escape");
    expect((await picker.count()) === 0 && (await stop.count()) === 0, "Escape to close the picker and start nothing");
    // A recent intent in the picker starts with the title typed above it.
    await page.setViewportSize({ width: 1100, height: 950 });
    await headStart.click();
    await titleBox.fill("Booking the dentist");
    await picker.locator("button", { hasText: "Health admin" }).click();
    await stop.waitFor();
    await settle();
    expect(/Health admin.*Booking the dentist/s.test(await card.innerText()), "a recent intent in the picker to start with the title typed there", await card.innerText());
    await shot("today-11-running-1100");
    await stop.click();
    await headStart.waitFor();
    await settle();
    expect((await picker.count()) === 0, "no picker left open after stopping");
    await page.getByRole("button", { name: "Start Ship Life on Rails", exact: true }).click();
    await stop.waitFor();
    expect(/Ship Life on Rails/.test(await card.innerText()) && await picker.count() === 0, "the goal starts without a second search");
    // The goal is no project, so nothing is kept beside it; a task is, with its notes, open work and time (lor-4s3y).
    expect((await page.locator("[data-on-project]").count()) === 0 && (await page.locator("[data-next-up]").count()) === 0, "a running goal shows no project context and no next action");
    await page.getByRole("button", { name: "Switch to Renew the passport", exact: true }).click();
    await card.getByText("Renew the passport").waitFor();
    const onTask = page.locator("[data-on-project]");
    await onTask.locator("summary").click();
    const onText = await onTask.innerText();
    expect(/ON THIS TASK/i.test(onText) && /Renew the passport/.test(onText) && /OPEN WORK · 1/i.test(onText) && /running/.test(onText) && /Last change/.test(onText) && /in the last 7 days/.test(onText),
      "the running task's context: its open work with it marked running, the last change and its time", onText);
    await shot("today-13-on-task");
    await stop.click();
    await headStart.waitFor();
    await page.locator("[data-next-up]").waitFor();
    const complete = page.locator("[data-next-up]").getByRole("button", { name: "Done", exact: true });
    await complete.click();
    const doneTask = page.getByRole("checkbox", { name: "Renew the passport" });
    await doneTask.waitFor();
    expect(await doneTask.isChecked(), "the suggested task is done and can be taken back");
    await doneTask.uncheck();
    await page.locator("[data-next-up]").getByText("Renew the passport").waitFor();
    const pt = page.locator('[data-habit="PT exercises"]');
    await pt.getByRole("button", { name: "Did it" }).click();
    await pt.getByRole("button", { name: "Log again" }).waitFor();
    expect(/1 of 5 logged in the last 7 days/.test(await pt.innerText()), "a habit can be logged on Today");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Time", exact: true }).click();
    await page.getByRole("heading", { name: "Sessions" }).waitFor();
    const selectedNav = await page.locator('nav[aria-label="Main"] a[aria-current="page"]').allTextContents();
    expect(selectedNav.join() === "Time", "only Time is selected while reviewing sessions", selectedNav);
    const sessions = panelOf("Sessions");
    await sessions.getByRole("button", { name: /Writing the spec/ }).first().click();
    await page.locator("#block-editor #relabel-search").waitFor();
    await shot("today-12-time-editor");
    await sessions.getByRole("button", { name: "Restart Ship Life on Rails", exact: true }).first().click();
    await stop.waitFor();
    expect(/Writing the spec/.test(await card.innerText()), "restarting a session keeps its title");
    await stop.click();
    await headStart.waitFor();
    await page.setViewportSize({ width: 1500, height: 950 });
  },

  // Goals holds the tasks too (lor-rn0a): project cards under each goal, One-offs / Admin, Flagged for you,
  // With the agent, Reset visibility, a task open beside the list, and quick add from any screen.
  async goals() {
    psql(`DELETE FROM intent_link; UPDATE time_block SET commitment_id = NULL; DELETE FROM commitment; DELETE FROM time_block_observation; DELETE FROM time_block; DELETE FROM attribution_rule; DELETE FROM page WHERE slug = 'projects/wedding-vendors'; DELETE FROM intent WHERE NOT system;`);
    const id = (s) => JSON.parse(s).id;
    const days = (n) => new Date(Date.now() + n * 86400000).toISOString();
    const wedding = id(lor(["intent", "create", "--type", "goal", "--title", "Neha and the wedding", "--hours", "6"]));
    const vendors = id(lor(["intent", "create", "--type", "project", "--title", "Wedding vendors", "--parent", wedding]));
    const venues = id(lor(["intent", "create", "--type", "task", "--title", "Shortlist venues", "--parent", vendors, "--due", days(3)]));
    lor(["intent", "create", "--type", "task", "--title", "Call the florist", "--parent", vendors]);
    lor(["intent", "create", "--type", "task", "--title", "Reply to the caterer", "--parent", vendors, "--flag", "They hold the date until Friday."]);
    lor(["intent", "create", "--type", "task", "--title", "Book flights", "--parent", wedding]);
    const callNeha = id(lor(["intent", "create", "--type", "habit", "--title", "Call Neha", "--parent", wedding, "--frequency", "1"]));
    lor(["intent", "create", "--type", "task", "--title", "Buy Neha a card", "--parent", callNeha]);
    lor(["intent", "create", "--type", "project", "--title", "Health admin"]);
    lor(["intent", "create", "--type", "task", "--title", "Renew the passport", "--due", days(-2)]);
    lor(["intent", "create", "--type", "task", "--title", "Find a physio near work", "--assign", "agent"]);
    lor(["page", "create", "projects/wedding-vendors", "--title", "Wedding vendors", "--intent", vendors], "# Wedding vendors\n\nEvery vendor booked and paid a deposit by March, so the summer is free.\n\n## Shortlist\n- Florist: [[people/the-florist]]\n");
    // An hour and a half yesterday on a task of the project, committed: hours on the card, on the goal, and the card's last change.
    psql(`WITH b AS (INSERT INTO time_block (id, t_start, t_end, origin, intent_id, committed)
            VALUES (gen_random_uuid(), now() - interval '26 hours', now() - interval '24.5 hours', 'manual', '${venues}', true) RETURNING id, t_start, t_end, intent_id),
          c AS (INSERT INTO commitment (id, kind, intent_id, t, t_end, value, time_block_id, via)
            SELECT gen_random_uuid(), 'time_spent', intent_id, t_start, t_end, 1.5, id, 'ui' FROM b RETURNING id, time_block_id)
          UPDATE time_block SET commitment_id = c.id FROM c WHERE time_block.id = c.time_block_id`);

    const text = async (loc) => (await loc.innerText()).replace(/\s+/g, " ").trim();
    const card = (title) => page.locator(`section[data-project][aria-label="${title}"]`);
    const panel = (title) => page.locator("section.panel", { has: page.getByRole("heading", { name: title, exact: true }) });
    const intent = (title, cols) => psql(`SELECT ${cols} FROM intent WHERE title = '${title}' AND status <> 'archived'`).trim();

    // An old link: /tasks lands on Goals, and /tasks?id= opens that task there.
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.goto(`${BASE}/tasks`);
    await settle();
    expect(new URL(page.url()).pathname === "/goals", "/tasks to land on /goals", page.url());
    await page.goto(`${BASE}/tasks?id=${encodeURIComponent("Renew the passport")}&view=open`);
    await settle();
    expect(new URL(page.url()).pathname === "/goals" && (await page.getByRole("textbox", { name: "Title" }).inputValue()) === "Renew the passport", "/tasks?id= to open that task beside Goals", page.url());
    const nav = await page.locator('nav[aria-label="Main"] a').allInnerTexts();
    expect(JSON.stringify(nav.map((n) => n.trim().toLowerCase())) === JSON.stringify(["today", "calendar", "time", "goals", "notebook"]), "the rail to read Today, Calendar, Time, Goals, Notebook", nav);

    await page.goto(`${BASE}/goals`);
    await settle();
    await shot("goals-1");

    // The screen at rest: no filter bar, no add field, no tabs, and no column waiting for a selection.
    const chrome = {
      selects: await page.locator("main select").count(),
      textFields: await page.locator('main input:not([type="checkbox"]):not([aria-label="Search everything"])').count(),
      tabs: await page.locator('nav[aria-label="Which tasks"]').count(),
      aside: await page.locator("main aside").count(),
    };
    expect(Object.values(chrome).every((n) => n === 0), "no selects, text fields, task tabs or side panel on Goals at rest", chrome);

    // The goal: its hours as a fact. The card: outcome, last change, one next action, hours. No completion ratio or chart.
    const goalHead = await text(page.locator('section[aria-label="Neha and the wedding"] > header'));
    expect(/1\.5 \/ 6h in the last 7 days/.test(goalHead), "the wedding goal at 1.5 / 6h in the last 7 days", goalHead);
    const vendorsCard = await text(card("Wedding vendors"));
    console.log("project card:", vendorsCard);
    expect(/Every vendor booked and paid a deposit by March, so the summer is free\./.test(vendorsCard) && !/Shortlist Florist/i.test(vendorsCard), "the card's outcome: the page's first paragraph and no more", vendorsCard);
    expect(/1\.5h in the last 7 days/.test(vendorsCard), "the card's hours: 1.5h in the last 7 days", vendorsCard);
    expect(/Last Worked 1h 30m on Shortlist venues/i.test(vendorsCard), "the last change read from the committed time", vendorsCard);
    expect(/Next Reply to the caterer/i.test(vendorsCard) && /2 more open/.test(vendorsCard), "one next action, the flagged task, and a count of the 2 others", vendorsCard);
    const charts = await card("Wedding vendors").locator("svg circle, progress, meter, [role=progressbar]").count();
    expect(charts === 0 && !/\d+\s*\/\s*\d+\s*(tasks|done)|\d+\s*%/i.test(vendorsCard), "no completion pie, bar, ratio or percentage on the card", vendorsCard);
    const empty = await text(card("Health admin"));
    expect(/No data yet/.test(empty) && /Last Nothing yet/i.test(empty) && /Next No next action yet/i.test(empty), "a project with nothing: No data yet, Nothing yet, No next action yet", empty);
    const dailyHabit = page.locator('section[aria-label="Neha and the wedding"] [data-habit="Call Neha"]');
    expect(await dailyHabit.getByRole("button", { name: "Call Neha" }).isVisible() &&
      await dailyHabit.getByText("0 of 1 logged today", { exact: true }).isVisible() &&
      await dailyHabit.getByRole("button", { name: "Did it" }).isVisible(), "the habit title, daily log count and action in one row", await text(dailyHabit));

    // Every open task has one home: a project's card, or One-offs / Admin; the agent's are with the agent.
    const loose = (await panel("One-offs / Admin").locator("li[data-task]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    console.log("one-offs:", loose.join(" | "));
    expect(
      loose.length === 3 && /^Renew the passport/.test(loose[0]) && loose.some((t) => /^Book flights Neha and the wedding/.test(t)) && loose.some((t) => /^Buy Neha a card Call Neha/.test(t)),
      "One-offs / Admin: the three tasks under no project, the dated one first, each naming what it counts toward",
      loose,
    );
    const needs = await text(panel("Flagged for you"));
    expect(/Reply to the caterer They hold the date until Friday\. Done Seen/.test(needs), "Flagged for you: the flagged task, why, Done and Seen", needs);
    const agent = await text(panel("With the agent"));
    expect(/agent Find a physio near work Take back/.test(agent), "With the agent: the task given to the agent, with Take back", agent);

    // Quick-complete the next action: the card moves on to the next one, and says what changed.
    await card("Wedding vendors").getByRole("checkbox", { name: "Reply to the caterer" }).check();
    await card("Wedding vendors").getByText("Done: Reply to the caterer").waitFor();
    const moved = await text(card("Wedding vendors"));
    expect(intent("Reply to the caterer", "status") === "done" && /Next Shortlist venues/i.test(moved) && /1 more open/.test(moved), "ticking the next action marks it done; the card's last change says so and Shortlist venues is next", moved);
    expect((await panel("Flagged for you").count()) === 0, "Flagged for you gone once nothing is flagged");

    // + Next action, on the card.
    await card("Wedding vendors").getByRole("button", { name: "+ Next action" }).click();
    await card("Wedding vendors").getByLabel("Next action", { exact: true }).fill("Taste the cake");
    await page.keyboard.press("Enter");
    await page.getByText("Added “Taste the cake”.").waitFor();
    await settle();
    const linked = psql(`SELECT p.title FROM intent_link l JOIN intent p ON p.id = l.to_id JOIN intent t ON t.id = l.from_id WHERE t.title = 'Taste the cake'`).trim();
    expect(linked === "Wedding vendors" && /2 more open/.test(await text(card("Wedding vendors"))), "+ Next action adds a task under the project", linked);
    await page.keyboard.press("Escape");

    // The agent writes the two sentences (lor intent set): they win over the tasks and the time.
    lor(["intent", "set", vendors, "--last-change", "Florist booked for the 14th.", "--next-step", "Send the florist's deposit"]);
    await page.reload();
    await settle();
    const written = await text(card("Wedding vendors"));
    expect(/Last Florist booked for the 14th\./i.test(written) && /Next Send the florist's deposit/i.test(written) && /3 open tasks/.test(written), "the written last change and next step on the card, the 3 tasks counted beside them", written);
    await shot("goals-2-written");
    // The written step ticked off becomes the last change, and the next action falls back to the first task.
    await card("Wedding vendors").getByRole("checkbox", { name: "Done: Send the florist's deposit" }).check();
    await page.getByText("It is now Wedding vendors's last change.").waitFor();
    await settle();
    const stepped = intent("Wedding vendors", "last_change_summary || '|' || coalesce(next_step_summary, 'none')");
    expect(stepped === "Send the florist's deposit|none" && /Next Shortlist venues/i.test(await text(card("Wedding vendors"))), "the written step done: it is the last change, and Shortlist venues is next again", stepped);
    // Edit on the card.
    await card("Wedding vendors").getByRole("button", { name: /^Edit Wedding vendors/ }).click();
    await card("Wedding vendors").getByLabel("Next step").fill("Confirm the venue visit");
    await card("Wedding vendors").getByRole("button", { name: "Save" }).click();
    await page.getByText("Saved.").waitFor();
    await settle();
    expect(intent("Wedding vendors", "next_step_summary") === "Confirm the venue visit" && /Next Confirm the venue visit/i.test(await text(card("Wedding vendors"))), "Edit on the card saves the next step", await text(card("Wedding vendors")));
    lor(["intent", "set", vendors, "--next-step", "off"]);

    // A new goal, from the foot of the page.
    await page.click('button:has-text("New goal, project or habit")');
    await page.selectOption('select[aria-label="Kind"]', "goal");
    await page.fill('input[aria-label="Title"]', "Ship Life on Rails");
    await page.fill('input[aria-label="Hours a week"]', "10");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.waitForSelector('button:has-text("Ship Life on Rails")');
    expect(intent("Ship Life on Rails", "weekly_hour_target") === "10", "a goal Ship Life on Rails at 10 h a week");
    const fresh = await text(page.locator('section[aria-label="Ship Life on Rails"] > header'));
    expect(/No data yet · 10h a week/.test(fresh) && !/0 \/ 10/.test(fresh), "a goal with no hours reads No data yet, not 0 / 10h", fresh);

    // Did it: the notice, and one habit completion in the table.
    await page.locator("li", { hasText: "Call Neha" }).getByRole("button", { name: "Did it" }).first().click();
    await page.waitForSelector("text=Logged “Call Neha”.");
    const logged = psql("SELECT count(*) FROM commitment c JOIN intent i ON i.id = c.intent_id WHERE c.kind = 'habit_completion' AND i.title = 'Call Neha'").trim();
    expect(logged === "1", "one habit_completion for Call Neha", logged);

    await dailyHabit.getByText("1 of 1 logged today").waitFor();

    // Select the project: the link names it, the card is marked, and it opens beside the list with its tasks.
    await card("Wedding vendors").getByRole("button", { name: "Wedding vendors", exact: true }).click();
    await page.waitForURL(new RegExp(`id=${vendors}`));
    await settle();
    const aside = page.locator("main aside");
    const facts = await text(aside);
    // innerText carries the CSS uppercase of titles and labels, so these match without case.
    expect(/^Wedding vendors/i.test(facts) && /Kind Project/i.test(facts) && /Counts toward Neha and the wedding/i.test(facts), "the side panel on Wedding vendors: Project, under the wedding", facts);
    const listed = await aside.locator("li[data-task]").allInnerTexts();
    expect(listed.length === 3 && /^Shortlist venues/.test(listed[0]), "the panel lists the project's 3 open tasks, the next one first", listed);
    expect((await card("Wedding vendors").getAttribute("class")).includes("ring-or"), "the selected card marked", await card("Wedding vendors").getAttribute("class"));
    await shot("goals-3-selected");
    await aside.getByRole("button", { name: "Edit", exact: true }).click();
    await aside.getByRole("button", { name: "Stop editing" }).waitFor();
    const title = await aside.getByLabel("Title", { exact: true }).inputValue();
    expect(title === "Wedding vendors" && (await aside.getByLabel("Hours a week").count()) === 1, "the editor open on Wedding vendors with an Hours a week field", title);
    expect((await aside.getByLabel(/^Weight/).count()) === 0, "no Weight field, which only the removed scorer read", "a Weight field");
    await shot("goals-4-editor");

    // A task opens in the same place, and Escape closes it.
    await aside.locator("li[data-task]", { hasText: "Call the florist" }).getByRole("button", { name: "Call the florist", exact: true }).click();
    // The task panel's title is a textarea; the project's editor, still drawn until the new selection loads, has an input.
    const taskTitle = aside.locator('textarea[aria-label="Title"]');
    await taskTitle.waitFor();
    expect((await taskTitle.inputValue()) === "Call the florist" && (await aside.count()) === 1, "a task opens beside the list, in place of the project");
    await shot("goals-5-task");
    await page.locator("main h1").click();
    await page.keyboard.press("Escape");
    await aside.waitFor({ state: "detached" });
    expect(!/[?&]id=/.test(page.url()), "Escape closes it and clears the link", page.url());

    // Reset visibility: the past-due task goes to Later, out of sight, and comes back from there.
    await page.getByRole("button", { name: "Reset visibility" }).click();
    await page.getByText("Moved 1 past due to Later. Nothing was deleted.").waitFor();
    await settle();
    expect(intent("Renew the passport", "status") === "later" && (await panel("One-offs / Admin").getByText("Renew the passport").count()) === 0, "Reset visibility moves the past-due task to Later and off the list");
    expect((await panel("Later").count()) === 0, "no Later list until asked for");
    await page.getByLabel("Show later, paused and done").check();
    await panel("Later").getByText("Renew the passport").waitFor();
    expect(/Reply to the caterer/.test(await text(panel("Done lately"))), "Done lately lists the task ticked off earlier");
    await shot("goals-6-later");
    await panel("Later").getByRole("button", { name: "Bring back" }).click();
    await page.getByText("Brought back “Renew the passport”.").waitFor();
    expect(intent("Renew the passport", "status") === "active", "Bring back makes it active again");
    await page.getByLabel("Show later, paused and done").uncheck();

    // Take back from the agent.
    await panel("With the agent").getByRole("button", { name: "Take back" }).click();
    await page.getByText("“Find a physio near work” is yours again.").waitFor();
    await settle();
    expect(intent("Find a physio near work", "assignee") === "owner" && (await panel("One-offs / Admin").getByText("Find a physio near work").count()) === 1, "Take back makes it the owner's, under One-offs / Admin");

    // Quick add from anywhere: q on People, then on Goals, with a project and a date typed.
    await page.goto(`${BASE}/people`);
    await settle();
    await page.keyboard.press("q");
    const qa = page.getByRole("dialog").getByRole("combobox", { name: "Add a task" });
    await qa.waitFor();
    await qa.pressSequentially("Pay the water bill");
    await qa.press("Enter");
    await page.getByText("Added “Pay the water bill”.").waitFor();
    await page.keyboard.press("Escape");
    await page.goto(`${BASE}/goals`);
    await settle();
    expect((await panel("One-offs / Admin").getByText("Pay the water bill").count()) === 1, "q on People added a one-off, listed on Goals");
    await page.keyboard.press("q");
    await qa.waitFor();
    await qa.pressSequentially("Ask the florist about peonies #wedd");
    await page.waitForSelector("#quick-add-choices");
    await qa.press("Enter");
    await qa.pressSequentially("next fri");
    const chips = await page.locator(".chip").allInnerTexts();
    expect(chips.some((c) => /For\s+Wedding vendors/.test(c)) && chips.some((c) => /Due/.test(c)), "quick add's chips for the project and the date", chips.join(" | "));
    await shot("goals-7-quick-add");
    await qa.press("Enter");
    await page.getByText("Added “Ask the florist about peonies”.").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await settle();
    const peonies = psql(`SELECT p.title FROM intent_link l JOIN intent p ON p.id = l.to_id JOIN intent t ON t.id = l.from_id WHERE t.title LIKE 'Ask the florist%'`).trim();
    expect(peonies === "Wedding vendors", "the quick-added task under Wedding vendors", peonies);

    // Keep a long due task and full parent metadata readable even beside the inspector.
    const longTitle = "Shortlist venues with wheelchair access and a quiet room for the ceremony";
    const parent = "Wedding planning and travel arrangements for the extended family";
    lor(["intent", "create", "--type", "task", "--title", "Compare train routes", "--assign", "agent"]);
    psql(`UPDATE intent SET title = '${longTitle}', due_at = now() WHERE id = '${venues}';
          UPDATE intent SET title = '${parent}', weekly_hour_target = 1 WHERE id = '${wedding}';
          UPDATE intent SET status = 'waiting', due_at = now() WHERE title = 'Book flights'`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/goals`);
    await settle();
    const weddingHeader = page.locator(`section[aria-label="${parent}"] > header`);
    expect(/1\.5 \/ 1h in the last 7 days · Target met/.test(await text(weddingHeader)), "an over-target goal says Target met", await text(weddingHeader));
    const fill = await weddingHeader.locator("[data-meter]").evaluate((bar) => bar.firstElementChild.offsetWidth / bar.offsetWidth);
    expect(fill === 1, "the entire bar filled above target", fill);
    const titleButton = card("Wedding vendors").getByRole("button", { name: longTitle, exact: true });
    const admin = panel("One-offs / Admin").locator("li[data-task]", { hasText: "Book flights" });
    const checkRows = async (where) => {
      const titleWidth = await titleButton.evaluate((el) => el.clientWidth);
      expect(titleWidth >= 140, `space for words in the next task ${where}`, titleWidth);
      // Compare the actual lines against their column and row. Fractional line heights
      // can make scrollHeight differ from clientHeight even on a fully visible wrap.
      const info = await admin.getByText(parent, { exact: true }).evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()];
        const row = el.closest("li").getBoundingClientRect();
        const column = el.parentElement.getBoundingClientRect();
        return {
          visible: el.checkVisibility() && getComputedStyle(el).overflow === "visible",
          fits: lines.length > 0 && lines.every((r) => r.left >= column.left - 1 && r.right <= column.right + 1 &&
            r.right <= row.right + 1 && r.top >= row.top && r.bottom <= row.bottom),
          dimensions: [el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight],
        };
      });
      expect(info.visible && info.fits && /waiting on someone/.test(await text(admin)), `full parent and waiting facts ${where}`, info);
    };
    await checkRows("at 1280px");
    await admin.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: path.join(out, "goals-1280-admin.png"), scale: "css" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await card("Wedding vendors").getByRole("button", { name: "Wedding vendors", exact: true }).press("Enter");
    await aside.getByRole("heading", { name: "Wedding vendors", exact: true }).waitFor();
    await aside.locator("button:focus").waitFor();
    const top = await page.evaluate(() => window.scrollY);
    expect(top === 0, "opening the visible desktop inspector keeps the page header in view", top);
    await checkRows("with the inspector");
    await titleButton.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: path.join(out, "goals-1280-inspector.png"), scale: "css" });
    await titleButton.press("Enter");
    await taskTitle.waitFor();
    expect((await taskTitle.inputValue()) === longTitle, "Enter opens the next task");
    await page.keyboard.press("Escape");
    await aside.waitFor({ state: "detached" });
    expect(await titleButton.evaluate((el) => document.activeElement === el), "Escape restores focus to the next task");

    // Narrower lists must preserve the task metadata too.
    for (const width of [1100, 412]) {
      await page.setViewportSize({ width, height: 950 });
      await settle();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `nothing wider than the page at ${width}px`, over);
      await checkRows(`at ${width}px`);
      await shot(`goals-8-${width}`);
    }
    const phone = await newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await phone.goto(`${BASE}/goals`, { waitUntil: "networkidle" });
    const next = phone.locator("[data-project]").getByRole("button", { name: longTitle, exact: true });
    await next.tap();
    const editor = phone.locator('main aside textarea[aria-label="Title"]');
    await phone.locator("main aside button:focus").waitFor();
    await phone.screenshot({ path: path.join(out, "goals-phone-task.png") });
    const bounds = await editor.evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return { top, bottom, height: innerHeight, scrollY };
    });
    expect((await editor.inputValue()) === longTitle && bounds.top >= 0 && bounds.bottom <= bounds.height,
      "a tap on the phone brings the task inspector into view", bounds);
    await phone.locator("main aside").getByRole("button", { name: "Close", exact: true }).tap();
    await editor.waitFor({ state: "detached" });
    await next.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await phone.screenshot({ path: path.join(out, "goals-phone.png") });
    await phone.close();
    await page.goto(`${BASE}/review`);
    await page.getByText(/Calendar week · Mon–Sun/).waitFor();
    await page.screenshot({ path: path.join(out, "review-week.png"), scale: "css" });
  },
};

const name = single ? new URL(BASE + flow).pathname.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "today" : flow;
try {
  if (single) {
    await page.goto(BASE + flow);
    await settle();
    await shot(name);
  } else {
    if (!flows[flow]) throw new Error(`unknown flow ${flow}; have: ${Object.keys(flows).join(", ")}`);
    await flows[flow]();
  }
} catch (err) {
  await shot(`${name}-FAILED`).catch(() => {});
  console.error(`FLOW FAILED: ${diagnostic(err.message)}`);
  process.exitCode = 1;
} finally {
  if (errors.length) console.log("browser errors:\n" + errors.join("\n"));
  for (const [asset, reason] of assetErrors) console.error(`ASSET FAILED: ${asset} (${reason})`);
  if (assetErrors.size) process.exitCode = 1;
  await browser.close();
}
