// Runs only in the isolated release trial with the fictional command.
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";

import { site, start, stop, shutdown, readyCount } from "./server.mjs";
const sql = (q) =>
  execFileSync("psql", ["-XqAtw", "-v", "ON_ERROR_STOP=1", "-d", "life_on_rails_test", "-c", q], {
    encoding: "utf8",
  }).trim();
const counts = () => ({
  calls: fs.readdirSync("/trial").filter((x) => /^request\.[0-9]+$/.test(x)).length,
  messages: Number(sql("SELECT count(*) FROM observation WHERE payload->>'submission_version' = '1'")),
  receipts: Number(sql("SELECT count(*) FROM sync_cursor WHERE name LIKE 'assistant_submission:v1:%'")),
});
const delta = (before, calls, messages = calls, receipts = calls) =>
  assert.deepEqual(counts(), {
    calls: before.calls + calls,
    messages: before.messages + messages,
    receipts: before.receipts + receipts,
  });
const shot = (page, name) => page.screenshot({ path: "/trial/evidence/" + name + ".png" });
const messages = async () =>
  (await (await fetch(site + "/device/assistant", { redirect: "error" })).json()).messages;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const idSet = new Set();
const faults = [],
  blocked = [];
let posts = 0;

// Today uses a server function. Read its encoded object without invoking
// a deserializer or calling any application implementation.
function fields(value) {
  if (value.p?.k) return Object.fromEntries(value.p.k.map((k, i) => [k, fields(value.p.v[i])]));
  return value.s;
}
function payload(req) {
  const raw = req.postDataJSON();
  if (req.url() === site + "/device/assistant") return raw;
  return fields(raw.t).data;
}

// Wait for the origin to commit before dropping, delaying or returning
// its actual response. No resend on a lost connection.
async function intercept(page, click, receive) {
  const reply = Promise.withResolvers();
  const match = async (route) => {
    const r = route.request();
    if (r.method() !== "POST" || !r.postData()?.includes("submission-")) return route.fallback();
    try {
      assert.equal(new URL(r.url()).origin, site);
      assert.equal(++posts, expectedPosts);
      const req = payload(r);
      const res = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
      const raw = await res.text();
      const action = await receive(req, raw, res.status());
      if (action === "drop") await route.abort("connectionreset");
      else if (action) await route.fulfill(action);
      else await route.fulfill({ response: res });
      reply.resolve(req);
    } catch (error) {
      reply.reject(error);
      await route.abort();
    }
  };
  const expectedPosts = posts + 1;
  await page.route("**/*", match);
  let timeout;
  try {
    await Promise.race([click(), reply.promise]);
    const req = await Promise.race([
      reply.promise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("No delivery request")), 15000);
      }),
    ]);
    return req;
  } finally {
    clearTimeout(timeout);
    await page.unroute("**/*", match);
  }
}
function first(req, expected) {
  assert.equal(req.version, 1);
  assert.equal(req.action, "submission-submit");
  const { id } = req.submission;
  assert.match(id, uuid);
  assert(!idSet.has(id));
  idSet.add(id);
  assert.deepEqual(req.submission, { id, ...expected });
}
const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
const checkButton = (page) => button(page, /^check submission$/i);
async function fieldValue(field, value) {
  if (field) {
    await field
      .page()
      .waitForFunction(({ input, value }) => input.isConnected && input.value === value, {
        input: await field.elementHandle(),
        value,
      });
    assert.equal(await field.inputValue(), value);
  }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
async function open(view, phrase, width = 1280, quoted = false, override) {
  const page = await browser.newPage({ viewport: { width, height: 830 }, serviceWorkers: "block" });
  page.setDefaultTimeout(12000);
  const broken = [];
  page.on("requestfailed", (r) => {
    if (r.method() === "GET" && new URL(r.url()).origin === site) broken.push(new URL(r.url()).pathname);
  });
  page.on("pageerror", (e) => faults.push(e.message.slice(0, 120)));
  await page.route("**/*", (route) => {
    const r = route.request();
    if (
      new URL(r.url()).origin !== site ||
      (r.method() === "POST" && r.postData()?.includes("submission-"))
    ) {
      blocked.push([r.resourceType(), r.method()]);
      return route.abort();
    }
    return route.continue();
  });
  await page.clock.install();
  const today = view === "today",
    search = view === "search";
  const path = today ? "/" : search ? "/search?q=" + encodeURIComponent(phrase) : "/assistant";
  await page.goto(site + (override ?? path), { waitUntil: "networkidle" });
  const input = search
    ? null
    : page.getByRole("textbox", { name: today ? "Ask the agent" : "Message the assistant", exact: true });
  const send = search
    ? button(page, "Ask Agent")
    : button(input.locator("xpath=ancestor::form[1]"), quoted ? "Send reply" : "Send");
  if (quoted) await button(page, "Reply").first().click();
  if (input) await input.fill(phrase);
  await send.waitFor();
  await page.evaluate(() => {
    window.sameTab = true;
  });
  const intact = async () => {
    assert.equal(await page.evaluate(() => window.sameTab), true, "unexpected document reload");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  };
  const pending = async () => {
    const check = checkButton(page);
    await check.waitFor();
    assert(await check.isEnabled());
    await fieldValue(input, phrase);
    await intact();
  };
  return { page, input, send, pending, broken, intact };
}
const app = (text, reply_to = null) => ({ origin: "app", text, reply_to });
const day = (text, d) => ({ origin: "dashboard", text, about: "Today, 2026-12-" + d });
const confirmed = async (page, input) => {
  await page.locator('[data-submission-phase="accepted"]').waitFor();
  assert.equal(await checkButton(page).count(), 0);
  assert.equal(await button(page, "Sent").count(), 1);
  assert.equal(await button(page, "Start a new submission").count(), input ? 0 : 1);
  await fieldValue(input, "");
  await page.waitForLoadState("networkidle");
};
async function accepted(page, send, expected) {
  return intercept(
    page,
    () => send.click(),
    (req, raw, status) => {
      first(req, expected);
      assert.equal(status, 200);
      assert(raw.includes('"accepted"') && raw.includes("observation_id"));
    },
  );
}
async function recoverTab(view, width, reply = null) {
  const phrase = "When is the " + view + " ferry?";
  const { page, input, send, broken, pending, intact } = await open(view, phrase, width, !!reply);
  const before = counts();
  const original = await intercept(
    page,
    () => send.click(),
    async (req, raw, status) => {
      first(req, view === "today" ? day(phrase, 18) : app(phrase, reply));
      assert.equal(status, 200);
      assert(raw.includes('"accepted"') && raw.includes("observation_id"));
      delta(before, 1);
      await stop();
      return "drop";
    },
  );
  await pending();
  const failedBeforeRefresh = broken.length;
  if (view === "search") await button(page, "Search").click();
  await page.clock.fastForward(61000);
  if (view === "today") await button(page, "Retry day").waitFor();
  if (view === "search") await button(page, "Retry search").waitFor();
  await page.waitForLoadState("networkidle");
  if (view === "assistant") {
    await page.getByRole("alert").filter({ hasText: "Showing the last available messages and work." }).waitFor();
  }
  const offlineReads = broken.slice(failedBeforeRefresh);
  if (view === "assistant") {
    assert(offlineReads.includes("/device/assistant"), "Assistant must try to refresh the inbox while offline");
  }
  await pending();
  await shot(page, view + "-interrupted");
  await start("2026-12-19T00:01");
  if (view === "search") {
    await button(page, "Retry search").click();
    await button(page, "Retry search").waitFor({ state: "detached" });
  }
  await page.clock.fastForward(61000);
  await page.waitForLoadState("networkidle");
  await pending();
  if (view === "today") await button(page, "Retry day").waitFor({ state: "detached" });
  if (reply) {
    await page.getByText(/The original submission keeps its quote/).waitFor();
    const rows = await messages();
    assert.equal(rows.length, 50);
    assert(!rows.some((row) => row.id === reply));
    assert.equal(rows.at(-1).text, phrase);
  }
  await shot(page, view + "-recovered");
  delta(before, 1);
  await intercept(
    page,
    () => checkButton(page).click(),
    (req, raw, status) => {
      assert.deepEqual(req, { ...original, action: "submission-check" });
      assert.equal(status, 200);
      assert(raw.includes('"accepted"') && raw.includes("observation_id"));
    },
  );
  await confirmed(page, input);
  await intact();
  delta(before, 1);
  await shot(page, view + "-checked");
  if (input) await input.fill(phrase);
  else await button(page, "Start a new submission").click();
  delta(before, 1);
  const second = view === "assistant" ? button(input.locator("xpath=ancestor::form[1]"), "Send") : send;
  await accepted(page, second, view === "today" ? day(phrase, 19) : app(phrase));
  await confirmed(page, input);
  delta(before, 2);
  await intact();
  console.log(
    JSON.stringify({
      view,
      width,
      recovered: true,
      missingQuote: !!reply,
      checkCalls: 0,
      readsWhileDown: offlineReads.length,
      deliberateSends: 2,
    }),
  );
  await page.close();
}

async function outage() {
  await start();
  console.log("Check the production client across three service interruptions");
  delta({ calls: 0, messages: 0, receipts: 0 }, 0);
  sql(`INSERT INTO observation(id,t_start,t_end,device,source,title,payload)
    SELECT gen_random_uuid(), t, t, 'app', 'channel', 'Travel', jsonb_build_object('kind','channel',
      'direction','in','type','text','text','Original question ' || i)
    FROM (SELECT i, timestamptz '2026-12-18 19:30:00Z' - i * interval '1 minute' AS t
      FROM generate_series(1,50) AS i) rows`);
  const recent = await messages();
  assert.equal(recent.length, 50);
  assert.equal(recent[0].text, "Original question 50");
  await recoverTab("assistant", 390, recent[0].id);
  await recoverTab("search", 1280);
  await stop();
  await start();
  await recoverTab("today", 390);
  assert.equal(readyCount, 5);
  assert.equal(posts, 9);
  assert.equal(idSet.size, 6);
  delta({ calls: 0, messages: 0, receipts: 0 }, 6);
}

const phase = (page, value) => page.locator('[data-submission-phase="' + value + '"]').waitFor();
const area = (page) => page.locator("[data-today-composer],[data-search-composer],[data-inbox-composer]");
const reset = async (page, input, before) => {
  await button(page, "Start a new submission").click();
  await phase(page, "draft");
  await area(page)
    .getByText(/may duplicate/)
    .waitFor();
  await fieldValue(input, before);
};
async function pendingUndo(page, pending) {
  await button(area(page), /^dismiss$/i).click();
  await pending();
  const tile = page.locator('button[title*="The catamaran"]').first();
  await tile.click();
  await button(page, "Delete").click();
  const undo = button(page, "Undo");
  await undo.waitFor();
  assert.equal(sql("select count(*) from time_block where title='The catamaran'"), "0");
  await pending();
  await undo.click();
  await page.getByText("Put back.", { exact: true }).waitFor();
  assert.equal(sql("select count(*) from time_block where title='The catamaran'"), "1");
  await pending();
}
async function stalled(view, width) {
  const phrase = "When does the " + view + " ferry leave?";
  const { page, input, send, pending, intact } = await open(view, phrase, width);
  const expected = view === "today" ? day(phrase, 18) : app(phrase);
  const before = counts();
  sql(`CREATE FUNCTION interrupt_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'stopped after handoff'; END; $$;
    CREATE TRIGGER interrupt_delivery BEFORE INSERT ON observation
      FOR EACH ROW WHEN (NEW.payload->>'submission_version' = '1') EXECUTE FUNCTION interrupt_delivery();`);
  const original = await intercept(
    page,
    () => send.click(),
    async (req, raw, status) => {
      first(req, expected);
      assert.equal(status, view === "today" ? 200 : 202);
      assert(raw.includes('"uncertain"'));
    },
  );
  await phase(page, "uncertain");
  await pending();
  delta(before, 1, 0);
  sql("DROP TRIGGER interrupt_delivery ON observation; DROP FUNCTION interrupt_delivery()");
  if (view === "today") await pendingUndo(page, pending);
  const check = checkButton(page);
  await intercept(
    page,
    () => check.click(),
    (req, raw, status) => {
      assert.deepEqual(req, { ...original, action: "submission-check" });
      assert.equal(status, view === "today" ? 200 : 202);
      assert(raw.includes('"uncertain"'));
    },
  );
  await pending();
  delta(before, 1, 0);
  await area(page).scrollIntoViewIfNeeded();
  await shot(page, view + "-held");
  await reset(page, input, phrase);
  await area(page).scrollIntoViewIfNeeded();
  await shot(page, view + "-new");
  delta(before, 1, 0);
  await accepted(page, send, expected);
  await confirmed(page, input);
  delta(before, 2, 1);
  await intact();
  await page.close();
  console.log(JSON.stringify({ view, width, handoffs: 2, held: 1, accepted: 1, undo: view === "today" }));
}
async function refused(view, width) {
  const phrase = "Find the " + view + " ferry";
  const { page, input, send, intact } = await open(view, phrase, width);
  const before = counts();
  const expected = view === "today" ? day(phrase, 18) : app(phrase);
  await intercept(
    page,
    () => send.click(),
    (req, raw, status) => {
      first(req, expected);
      assert.equal(status, view === "today" ? 200 : 409);
      assert(raw.includes('"assistant-unavailable"'));
    },
  );
  await phase(page, "refused");
  await send.waitFor();
  assert(await send.isEnabled());
  await fieldValue(input, phrase);
  await area(page)
    .getByText(/Not sent/)
    .waitFor();
  await intact();
  delta(before, 0);
  await area(page).scrollIntoViewIfNeeded();
  await shot(page, view + "-refused");
  return async () => {
    await accepted(page, send, expected);
    delta(before, 1);
    await confirmed(page, input);
    await page.close();
  };
}

async function unavailable() {
  const views = [
    ["assistant", 390],
    ["search", 390],
    ["today", 1280],
  ];
  for (const [view, width] of views) {
    await start("2026-12-18T23:59", false);
    const retry = await refused(view, width);
    await stop();
    await start();
    await retry();
    await stop();
  }
  sql(
    "INSERT INTO time_block(id,t_start,t_end,origin,title) VALUES(gen_random_uuid(),'2026-12-18T11:00:00-05:00','2026-12-18T12:00:00-05:00','manual','The catamaran')",
  );
  await start();
  for (const [view, width] of views) await stalled(view, width);
  assert.equal(posts, 15);
  delta({ calls: 0, messages: 0, receipts: 0 }, 9, 6);
}

// The command already succeeded when these responses are edited or released.
async function edited(view) {
  const text = "Which pier for the " + view + " ferry?";
  const inbox = view === "assistant";
  const prior = inbox ? await messages() : [];
  const original = inbox ? prior[0].id : null;
  const newTarget = prior.at(-1);
  const before = counts();
  const { page, input, send, intact } = await open(view, text, 390, inbox);
  const next = "A different ferry route";
  await Promise.all([
    page.waitForEvent("requestfinished", {
      predicate: (request) => request.postData()?.includes("submission-submit") ?? false,
    }),
    intercept(
      page,
      () => send.click(),
      async (req, raw, status) => {
        first(req, view === "today" ? day(text, 18) : app(text, original));
        assert.equal(status, 200);
        assert(raw.includes('"accepted"'));
        delta(before, 1);
        await phase(page, "sending");
        if (input) {
          await input.fill("");
          await input.fill(text);
          if (inbox) {
            await button(page.locator('[data-message-id="' + newTarget.id + '"]'), "Reply").click();
            await button(page, "Remove quote").waitFor();
          }
          await area(page)
            .getByText(/may duplicate/)
            .waitFor();
        } else {
          await page.getByRole("searchbox", { name: "Search" }).fill(next);
          await button(page, "Search").click();
          await page.waitForURL((url) => url.searchParams.get("q") === next);
        }
        await page.locator('[data-submission-phase="draft"]').waitFor({ state: "attached" });
      },
    ),
  ]);
  await page.waitForLoadState("networkidle");
  await page.locator('[data-submission-phase="draft"]').waitFor({ state: "attached" });
  assert.equal(
    await area(page)
      .getByText(/^Sent to Assistant/)
      .count(),
    0,
  );
  assert.equal(await checkButton(page).count(), 0);
  if (input) {
    await fieldValue(input, text);
    await area(page)
      .getByText(/may duplicate/)
      .waitFor();
    if (inbox) {
      const target = area(page)
        .getByText(/Replying to/)
        .first();
      await target.waitFor();
      assert(!(await area(page).textContent()).includes("Original question 50"));
      assert((await area(page).textContent()).includes(newTarget.text));
      assert.equal(await page.locator('[data-message-id="' + newTarget.id + '"] .row-sel').count(), 1);
    }
  } else {
    assert.equal(await page.getByRole("searchbox", { name: "Search" }).inputValue(), next);
    assert(await button(page, "Ask Agent").isEnabled());
  }
  delta(before, 1);
  await intact();
  await area(page).scrollIntoViewIfNeeded();
  await shot(page, view + "-edited");
  await page.close();
  console.log(JSON.stringify({ view, heldResult: true, sameWords: !!input, changedQuote: inbox }));
}

async function ambiguous(view, mode) {
  const text = "Check ferry sailing " + mode;
  const { page, input, send, pending } = await open(view, text, 390);
  const before = counts();
  const original = await intercept(
    page,
    () => send.click(),
    async (req, raw, status) => {
      first(req, app(text));
      assert.equal(status, 200);
      assert(raw.includes('"accepted"'));
      const id = req.submission.id;
      if (mode === "repeated") {
        return {
          status: 409,
          contentType: "application/json",
          body:
            '{"outcome":"conflict","\\u006futcome":"refused","code":"assistant-unavailable","phase":"preflight","version":1,"submission_id":"' +
            id +
            '"}',
        };
      }
      return {
        status: 409,
        json: {
          version: 1,
          submission_id: id,
          outcome: "refused",
          code: "quote-missing",
          phase: "preflight",
        },
      };
    },
  );
  await pending();
  delta(before, 1);
  await intercept(
    page,
    () => checkButton(page).click(),
    (req, raw, status) => {
      assert.deepEqual(req, { ...original, action: "submission-check" });
      assert.equal(status, 200);
      assert(raw.includes('"accepted"'));
    },
  );
  await confirmed(page, input);
  delta(before, 1);
  await page.close();
  console.log(JSON.stringify({ view, mode, checkCalls: 0 }));
}

async function missing(explicit) {
  const text = "Change the ferry quay " + explicit;
  const original = (await messages())[0].id;
  const { page, input, send, pending, intact } = await open("assistant", text, 390, true);
  const before = counts();
  await intercept(
    page,
    () => send.click(),
    (req, raw, status) => {
      first(req, app(text, original));
      assert.equal(status, 200);
      assert(raw.includes('"accepted"'));
      return "drop";
    },
  );
  await pending();
  await page.clock.fastForward(61000);
  await page.getByText(/The original submission keeps its quote/).waitFor();
  assert(!(await messages()).some((row) => row.id === original));
  await pending();
  if (explicit) {
    await reset(page, input, text);
    assert(await send.isDisabled());
  }
  await button(page, "Remove quote").click();
  await phase(page, "draft");
  await area(page)
    .getByText(/may duplicate/)
    .waitFor();
  await fieldValue(input, text);
  assert(await button(area(page), "Send").isEnabled());
  assert.equal(await checkButton(page).count(), 0);
  delta(before, 1);
  await intact();
  await area(page).scrollIntoViewIfNeeded();
  await shot(page, "missing-" + explicit);
  await page.close();
  console.log(JSON.stringify({ missingQuote: true, explicit, extraSends: 0 }));
}

async function delayed() {
  await start();
  sql(`INSERT INTO observation(id,t_start,t_end,device,source,title,payload)
    SELECT gen_random_uuid(), t, t, 'app', 'channel', 'Travel', jsonb_build_object('kind','channel',
      'direction','in','type','text','text','Original question ' || i)
    FROM (SELECT i, timestamptz '2026-12-18 19:30:00Z' - i * interval '1 minute' AS t
      FROM generate_series(1,50) AS i) rows`);

  await edited("assistant");
  await edited("today");
  await edited("search");
  await missing(false);
  await missing(true);
  await ambiguous("assistant", "repeated");
  await ambiguous("search", "missing");
  assert.equal(posts, 9);
  assert.equal(idSet.size, 7);
  delta({ calls: 0, messages: 0, receipts: 0 }, 7);
}

async function dismiss() {
  const before = counts();
  const phrase = "Where is the lifeboat ferry?";
  const { page, input, pending, send } = await open("assistant", phrase);
  await intercept(
    page,
    () => send.click(),
    (req) => {
      first(req, app(phrase));
      return "drop";
    },
  );
  await pending();
  await reset(page, input, phrase);
  const close = button(area(page), /^dismiss$/i);
  const kind = await close.evaluate((b) => b.type);
  const traffic = blocked.length;
  await close.evaluate((b) => b.click());
  await page.waitForLoadState("networkidle");
  const actions = blocked.length - traffic;
  const phaseName = await area(page).locator("[data-submission-phase]").getAttribute("data-submission-phase");
  console.log({ kind, actions, phaseName });
  await page.close();
  delta(before, 1);
  return kind === "button" && !actions && phaseName === "draft";
}
async function linked() {
  const before = counts();
  const phrase = "Check the midnight ferry";
  const id = sql(
    "INSERT INTO time_block(id,t_start,t_end,origin,title) VALUES(gen_random_uuid(),'2026-12-18T11:00:00-05:00','2026-12-18T12:00:00-05:00','manual','The catamaran') RETURNING id",
  );
  const { page, input, pending, send } = await open("today", phrase, 1280, false, "/?block=" + id);
  const original = await intercept(
    page,
    () => send.click(),
    (req) => {
      first(req, day(phrase, 18));
      return "drop";
    },
  );
  await pending();
  await stop();
  await start("2026-12-19T00:01");
  await page.clock.fastForward(61000);
  await page.waitForURL((u) => u.searchParams.get("date") === "2026-12-18");
  await page.waitForLoadState("networkidle");
  await page.getByRole("heading", { name: "Day", exact: true }).waitFor();
  const draft = (await input.inputValue()) === phrase;
  const checks = await checkButton(page).count();
  console.log({ linkedBlock: true, draft, checks });
  if (checks === 1) {
    await intercept(
      page,
      () => checkButton(page).click(),
      (req) => assert.deepEqual(req, { ...original, action: "submission-check" }),
    );
    await confirmed(page, input);
  }
  delta(before, 1);
  await page.close();
  return draft && checks === 1;
}
async function results() {
  const phrase = "Who can run the plumwheel ferry?";
  const { page, send, input } = await open("search", phrase);
  const before = counts();
  const empty = page.getByText("Nothing found", { exact: true });
  await empty.waitFor();
  await accepted(page, send, app(phrase));
  await confirmed(page, input);
  await empty.waitFor({ state: "detached" });
  const refreshed = !(await empty.count());
  console.log({ refreshed, inResults: true });
  await page.close();
  delta(before, 1);
  return refreshed;
}

async function controls() {
  await start();
  assert(await dismiss());
  assert(await results());
  assert(await linked());
}

const empty = { calls: 0, messages: 0, receipts: 0 };
const inbound = () =>
  Number(sql("SELECT count(*) FROM observation WHERE source='channel' AND payload->>'direction'='in'"));

async function versions() {
  for (const legacyBrowser of [false, true]) {
    await start("2026-12-18T23:59", true, legacyBrowser ? "/old" : "/app");
    const clients = [];
    for (const view of ["today", "assistant", "search"]) {
      const phrase = "When is the " + view + " ferry?";
      const client = await open(view, phrase, 1280);
      clients.push({ ...client, view, phrase });
    }
    await stop();
    await start("2026-12-18T23:59", true, legacyBrowser ? "/app" : "/old");
    let n = 0;
    for (const { page, view, phrase, input, send, intact, pending } of clients) {
      if (legacyBrowser) {
        const original = page.waitForResponse(
          (r) => r.request().method() === "POST" && r.request().postData()?.includes("ferry"),
        );
        await send.click();
        const reply = await original;
        assert.equal(reply.status(), 200);
        const raw = payload(reply.request());
        assert.equal(raw.text, phrase);
        assert.equal(
          raw[view === "today" ? "about" : "action"],
          view === "today" ? "Today, 2026-12-18" : "send",
        );
        await fieldValue(input, "");
        await page.waitForLoadState("networkidle");
        n++;
        delta(empty, n, 0, 0);
        assert.equal(inbound(), n);
        console.log(view, "earlier Send accepted");
      } else {
        const statuses = [];
        const refuse = (raw, status) => {
          statuses.push(status);
          assert(!raw.includes("observation_id"));
          if (view !== "today") assert.equal(status, 400);
        };
        const req = await intercept(
          page,
          () => send.click(),
          (payload, raw, status) => {
            first(payload, view === "today" ? day(phrase, 18) : app(phrase));
            refuse(raw, status);
          },
        );
        await pending();
        await intercept(
          page,
          () => checkButton(page).click(),
          (payload, raw, status) => {
            assert.deepEqual(payload, { ...req, action: "submission-check" });
            refuse(raw, status);
          },
        );
        await pending();
        delta(empty, 0);
        assert.equal(inbound(), 0);
        assert.equal(await button(page, "Sent").count(), 0);
        console.log(view, "earlier server accepts neither action", statuses);
      }
      await intact();
      await page.close();
    }
    await stop();
  }
  assert.equal(readyCount, 4);
  assert.equal(posts, 6);
}

try {
  const cases = { outage, controls, delayed, unavailable, versions };
  const name = process.argv[2];
  assert(Object.hasOwn(cases, name));
  await cases[name]();
  assert.deepEqual(blocked, []);
  assert.deepEqual(faults, []);
  console.log(JSON.stringify({ name, posts, readyCount, ...counts() }));
} finally {
  await browser.close();
  await shutdown();
}
