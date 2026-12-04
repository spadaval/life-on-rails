#!/usr/bin/env node
// A scripted browser pass over the UI, against a server on the TEST database:
//   DATABASE_URL=postgres:///life_on_rails_test?host=/var/run/postgresql LOR_PORT=3857 LOR_OWNER_LOGIN= node scripts/serve.mjs
//   node scripts/ui-check.mjs <flow> [outDir]
// Uses the system Chrome through playwright-core. Screenshots go to outDir.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseEnv } from "node:util";
import path from "node:path";
import { chromium } from "playwright-core";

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
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, timezoneId: "America/Los_Angeles" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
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
    await shot("clock-1-0900");
    await page.waitForTimeout(21_000);
    const after = await read();
    await shot("clock-2-0900-after-tick");
    console.log("09:00 before tick:", JSON.stringify(before), "after:", JSON.stringify(after));
    if (!before.hero || JSON.stringify(before) !== JSON.stringify(after) || !/09:00/.test(before.stamp) || !/in 30m/.test(before.next ?? "")) throw new Error("the clock moved, or is not 09:00");
    await page.getByRole("link", { name: "Goals" }).first().click();
    await settle();
    console.log("after a link:", page.url(), "stamp", await stamp());
    if (!/at=09%3A00|at=09:00/.test(page.url()) || !/09:00/.test(await stamp())) throw new Error("the link dropped the tab's clock");
    await page.goto(`${BASE}/?at=00:05`);
    await settle();
    const early = { text: await page.locator("main").innerText(), stamp: await stamp() };
    await shot("clock-3-0005");
    // Before the waking day starts (08:00), all of it remains, and the next event is hours away.
    console.log("00:05:", early.stamp, early.text.match(/\d+h( \d+m)?(?=\s*remaining)/i)?.[0], early.text.match(/next [^\n]*/)?.[0]);
    if (!/00:05/.test(early.stamp) || !/14h\s*remaining/i.test(early.text)) throw new Error("00:05 did not draw the whole waking day ahead");
  },

  async people() {
    psql(`DELETE FROM page WHERE slug NOT IN ('agent', 'me', 'inbox'); UPDATE intent SET waiting_on_entity_id = NULL; DELETE FROM entity_identifier; DELETE FROM entity; DELETE FROM observation WHERE source = 'gmail';`);
    const priya = JSON.parse(lor(["entity", "upsert", "--kind", "person", "--name", "Priya Raman", "--email", "priya@example.com"]));
    lor(["entity", "upsert", "--kind", "person", "--name", "Jo Bloggs", "--email", "jo@example.com"]);
    lor(["entity", "upsert", "--kind", "org", "--name", "Acme", "--id", "domain:acme.com"]);
    const soon = new Date(Date.now() + 2 * 86400000);
    lor(["entity", "set", priya.id, "--keep-in-touch", "30", "--birthday", `${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`]);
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
    await shot("people-1-who-matters");
    await page.click('a:has-text("Due a hello")');
    await page.waitForURL(/filter=overdue/);
    await settle();
    await shot("people-2-overdue");
    await page.goto(`${BASE}/people?filter=all`);
    await settle();
    await page.selectOption('select[aria-label="Keep in touch with Acme"]', { label: "Every 3 months" });
    await page.waitForFunction(() => document.querySelector('select[aria-label="Keep in touch with Acme"]')?.value === "90");
    console.log("acme cadence:", psql("SELECT keep_in_touch_days FROM entity WHERE name = 'Acme'").trim());
    await page.click('a:has-text("Priya Raman")');
    await page.waitForSelector("text=Waiting on them");
    await settle();
    await shot("people-3-hub");
    console.log("hub waiting:", await page.locator('section:has-text("Waiting on them") li').allInnerTexts());
    console.log("hub mail:", await page.locator('section:has(h2:text("Mail")) li').allInnerTexts());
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

  // Today as src/routes/index.tsx draws it, on the test server's fixed clock (`?at=`, src/server/clock.ts)
  // so the timer has real minutes in it: the lists come right after the arc and lanes, the brief opens and closes
  // by mouse and keyboard and stays open across a data refresh, the running timer shows once; start at 15:30 from
  // the timer card, pause at 16:00, stop at 16:10, then select the Dentist block in the Planned and actual lanes
  // and relabel it, remembering the title.
  async today() {
    const day = DAY();
    psql(`
      DELETE FROM intent_link; UPDATE time_block SET commitment_id = NULL; DELETE FROM commitment;
      DELETE FROM time_block_observation; DELETE FROM time_block; DELETE FROM google_event; DELETE FROM attribution_rule; DELETE FROM intent WHERE NOT system;
      INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING;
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
      DELETE FROM page WHERE slug = 'briefs/${day}';
    `);
    lor(["intent", "create", "--type", "task", "--title", "Call the dentist back", "--flag", "They need an answer about Thursday."]);
    const agentTask = JSON.parse(lor(["intent", "create", "--type", "task", "--title", "Find a physio near work", "--assign", "agent"])).id;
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
    const briefToggle = page.locator('button[aria-controls~="brief-lead"]');
    const briefOpen = async () => (await briefToggle.getAttribute("aria-expanded")) === "true" && (await page.locator("#brief-rest").isVisible());
    const actual = (text) => lanes.locator(`button[title*="${text}"]`);
    const stop = page.getByRole("button", { name: "Stop", exact: true });
    const card = page.locator("div", { has: stop }).last();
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
      ["Needs you", "Due soon", "Goals this week", "This morning", "Ask"].every((h, i) => first[i] === h),
      "Needs you, Due soon and Goals this week right after the lanes, then the brief, then the Ask box",
      first,
    );
    const needs = page.locator("h2", { hasText: "Needs you" });
    const firstNeed = page.locator("section", { has: needs }).locator("li").first();
    const bottom = await firstNeed.evaluate((el) => (window.scrollY === 0 ? el.getBoundingClientRect().bottom : Infinity));
    expect(bottom <= 950, "the first Needs you item inside the 950px window without scrolling", `bottom at ${Math.round(bottom)}px`);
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
    const slots = lanes.locator("[data-free-slot]");
    const slotText = (await slots.allInnerTexts()).join(" | ");
    expect(
      (await slots.count()) === 1 && /free at 17:00/.test(slotText) && /fits Renew the passport/.test(slotText),
      "one free slot, at 17:00 after the afternoon hold, offering the task due soonest that fits it",
      slotText,
    );
    const main = await page.locator("main").textContent();
    expect(!/Calendar confirmed|time accounted for/i.test(main) && /Too much\? Reset visibility/.test(main), "the footer without a percentage, with Reset visibility", main.slice(-200));
    expect(!/starving|behind on its hours|under target/i.test(main), "no goal called starving, behind or under target on Today", main.slice(0, 400));
    // With the agent: one task a line, each a link that opens it on Goals.
    const withAgent = page.locator("div", { has: page.locator(".tag-agent") }).last().locator("li a");
    const agentLinks = await withAgent.evaluateAll((as) => as.map((a) => `${a.textContent} ${a.getAttribute("href")}`));
    expect(
      agentLinks.length === 2 && agentLinks.some((l) => l.startsWith("Find a physio near work ") && l.includes("/goals?") && l.includes(`id=${agentTask}`)),
      "\"with the agent\" as a list of two task links, each opening its task",
      agentLinks,
    );
    // The brief: one line, closed, until opened.
    expect(!(await briefOpen()), "the brief closed on load", await briefToggle.getAttribute("aria-expanded"));
    const lead = page.locator("section", { has: briefToggle }).locator("p").first();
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
    // Start: "Something else…", a title, and the goal picked by search.
    await page.getByRole("button", { name: "Something else…" }).click();
    await page.fill('input[placeholder="What are you doing? (optional)"]', "Writing the spec");
    const search = page.locator('input[placeholder="Search goals, projects, habits, tasks…"]');
    await search.fill("ship");
    // A mouse click on the match starts it: the picker opens under the arc, and nothing lies over its buttons.
    const pickShip = page.locator("#timer-picker button", { hasText: "Ship Life on Rails" });
    expect((await pickShip.count()) === 1, "the picker to offer Ship Life on Rails for \"ship\"");
    const shipTop = await onTop(pickShip);
    expect(shipTop === "on top", "the picker's Ship Life on Rails button not covered by another section at 1500x950", shipTop);
    const pickerBox = await page.locator("#timer-picker").boundingBox();
    const lanesBox = await lanes.boundingBox();
    expect(pickerBox.y + pickerBox.height <= lanesBox.y, "the open picker above the lanes, not over them", { picker: pickerBox, lanes: lanesBox });
    await shot("today-1d-picker");
    await pickShip.click();
    await stop.waitFor();
    await settle();
    expect(/Ship Life on Rails.*Writing the spec/s.test(await card.innerText()), "the timer card to show Ship Life on Rails — Writing the spec", await card.innerText());
    await shot("today-2-running");
    // The running timer once on Today: the card, and no chip in the page head. Other pages keep the chip, a link to Today.
    const chip = page.locator("main header a", { hasText: "Ship Life on Rails" });
    expect((await chip.count()) === 0, "no timer chip in Today's page head while the card shows the timer", await page.locator("main header").first().innerText());
    await page.goto(`${BASE}/goals?at=${day}T15:45`);
    await settle();
    expect((await chip.count()) === 1 && new URL(await chip.getAttribute("href"), BASE).pathname === "/", "the timer chip in the Goals page head, linking to Today", await page.locator("main header").first().innerText());

    // Pause half an hour later.
    await page.goto(`${BASE}/?at=${day}T16:00`);
    await settle();
    expect(/\b30m\b/i.test(await card.innerText()), "the running card to read 30m at 16:00", await card.innerText());
    // Open the brief first: Pause refreshes the page's data, and the brief stays open across it.
    await briefToggle.click();
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Resume", exact: true }).waitFor();
    await settle();
    expect(await briefOpen(), "the brief still open after Pause refreshed the page's data");
    await briefToggle.click();
    const paused = blocks();
    expect(/15:30-open manual .* -> Ship Life on Rails \[paused 16:00\]/.test(paused), "an open timer block from 15:30 for Ship Life on Rails, paused at 16:00", paused);
    await shot("today-3-paused");

    // Stop ten minutes into the pause: the block ends when it was paused.
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    expect(/\b30m\b/i.test(await card.innerText()), "the paused card to still read 30m at 16:10", await card.innerText());
    await stop.click();
    await page.getByRole("button", { name: "Something else…" }).waitFor();
    await settle();
    const stopped = blocks();
    expect(/15:30-16:00 manual Writing the spec -> Ship Life on Rails(?! \[paused)/.test(stopped) && !/-open /.test(stopped), "the timer block closed at 15:30-16:00, nothing left open", stopped);
    expect((await actual("Ship Life on Rails").count()) === 1, "one Ship Life on Rails block in the Actual lane", await lanes.locator("button").evaluateAll((bs) => bs.map((b) => b.title)));
    await shot("today-4-stopped");

    // Stop offers Undo on its notice: the timer comes back paused at 16:00, as it was, and the fill it let in goes again.
    const notice = page.locator('main p[role="status"]');
    const undo = notice.getByRole("button", { name: "Undo", exact: true });
    expect(/Stopped\./.test(await notice.innerText()) && (await undo.count()) === 1, "a notice offering Undo after Stop", await notice.innerText());
    await undo.click();
    await page.getByRole("button", { name: "Resume", exact: true }).waitFor();
    await settle();
    expect(blocks() === paused, "Undo puts the timer and the fill back as they were before the stop", blocks());
    expect((await undo.count()) === 0 && /Put back\./.test(await notice.innerText()), "no Undo once it has been used", await notice.innerText());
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
    // Delete the stopped block from its panel, without a confirm; Undo brings it back with its commitment.
    await actual("Ship Life on Rails").click();
    await page.waitForSelector("#relabel-search");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await undo.waitFor();
    await settle();
    expect(!/Writing the spec/.test(blocks()) && /Deleted\./.test(await notice.innerText()), "the block gone at once, and a notice offering Undo", blocks());
    await shot("today-4c-deleted");
    await undo.click();
    await notice.getByText("Put back.").waitFor();
    await settle();
    expect(blocks() === stopped && counted() === wasCounted, "Undo puts the block and the fill back, its commitment with it", { blocks: blocks(), counted: counted() });
    await shot("today-4d-delete-undone");
    // The page head's Start timer is an action too: it ends the offer. A timer stopped in the minute it
    // started is dropped, so these leave the blocks as they were.
    const headStart = page.locator("main header").getByRole("button", { name: "Start timer", exact: true });
    await headStart.click();
    await stop.waitFor();
    await stop.click();
    await undo.waitFor();
    await headStart.click();
    await stop.waitFor();
    await settle();
    expect((await undo.count()) === 0, "no Undo once the page head has started another timer", await notice.innerText().catch(() => "no notice"));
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
    expect((await undo.count()) === 0, "no Undo from a Stop that answered after a navigation", await notice.innerText().catch(() => "no notice"));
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
    const needsAt = withPanel.indexOf("Needs you");
    expect(needsAt >= 1 && withPanel.slice(needsAt, needsAt + 3).join() === "Needs you,Due soon,Goals this week", "the open block panel between the lanes and Needs you", withPanel);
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
    await shot("today-7-yesterday");

    // The day's measure is on /status, with what it measures.
    await page.goto(`${BASE}/status?at=${day}T16:10`);
    await settle();
    const status = await page.locator("main").textContent();
    expect(!/Calendar confirmed/.test(status) && /Time accounted for/.test(status) && /has a counted block/.test(status), "Time accounted for on /status with its sentence, and no confirm rate", status.slice(0, 600));
    await shot("today-8-status");

    // A one-sentence brief cut off at phone width still opens, by touch or keyboard, to the whole sentence.
    const sentence = "Finish the spec before the design review at 14:00 and send Lena the icon sizes.";
    psql(`DELETE FROM page WHERE slug = 'briefs/${day}'`);
    lor(["page", "create", `briefs/${day}`, "--title", `Brief ${day}`], `${sentence}\n`);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto(`${BASE}/?at=${day}T16:10`);
    await settle();
    const leadEl = page.locator("#brief-lead");
    const cut = await leadEl.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(cut && (await briefToggle.count()) === 1, "a one-sentence brief cut off at 412px, with a control to open it", { cut, buttons: await briefToggle.count() });
    await briefToggle.focus();
    await page.keyboard.press("Enter");
    const whole = await leadEl.evaluate((el) => ({ text: el.textContent, fits: el.scrollWidth <= el.clientWidth }));
    expect((await briefToggle.getAttribute("aria-expanded")) === "true" && whole.fits && whole.text === sentence, "the whole sentence readable once opened", whole);
    await shot("today-9-brief-one-sentence-412");
    await briefToggle.click();
    expect((await briefToggle.getAttribute("aria-expanded")) === "false", "the one-sentence brief closed again");
    // At phone width the picker and the lanes both take clicks, and Enter in the search still picks the first match.
    await page.getByRole("button", { name: "Something else…" }).click();
    await search.fill("health");
    const pickHealth = page.locator("#timer-picker button", { hasText: "Health admin" });
    const healthTop = await onTop(pickHealth);
    expect(healthTop === "on top", "the picker's Health admin button not covered at 412px", healthTop);
    const dentistTop = await onTop(actual("Dentist"));
    expect(dentistTop === "on top", "the Dentist block in the Actual lane not covered at 412px with the picker open", dentistTop);
    await shot("today-10-picker-412");
    await search.press("Enter");
    await stop.waitFor();
    await settle();
    expect(/Health admin/.test(await card.innerText()), "Enter in the picker's search to start the timer on the first match, Health admin", await card.innerText());
    // Started and stopped at the same fixed instant, the timer leaves no block (MIN_BLOCK_MS).
    await stop.click();
    await page.getByRole("button", { name: "Something else…" }).waitFor();
    await settle();
    // Between desktop and phone the arc's middle is taller than the picture: it must push the picker down, not lie over it.
    const titleBox = page.locator('#timer-picker input[placeholder="What are you doing? (optional)"]');
    for (const width of [1100, 800]) {
      await page.setViewportSize({ width, height: 950 });
      await page.getByRole("button", { name: "Something else…" }).click();
      await search.fill("ship");
      const covered = {};
      for (const [what, loc] of [["title box", titleBox], ["search box", search], ["Ship Life on Rails button", pickShip]]) covered[what] = await onTop(loc);
      expect(Object.values(covered).every((v) => v === "on top"), `the picker's title box, search box and result not covered at ${width}px`, covered);
      await shot(`today-11-picker-${width}`);
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
    // A recent intent in the card starts with the title typed in the picker, and the picker closes.
    await page.getByRole("button", { name: "Something else…" }).click();
    await titleBox.fill("Booking the dentist");
    // The card's chip, not the picker's own Health admin, which comes after it on the page.
    await page.locator('section[aria-label="The waking day"] button:not(#timer-picker button)', { hasText: "Health admin" }).click();
    await stop.waitFor();
    await settle();
    expect(/Health admin.*Booking the dentist/s.test(await card.innerText()), "a recent intent in the card to start with the picker's title", await card.innerText());
    await stop.click();
    await page.getByRole("button", { name: "Something else…" }).waitFor();
    await settle();
    expect((await page.locator("#timer-picker").count()) === 0, "the picker closed after starting from a recent intent and stopping");
    await page.setViewportSize({ width: 1500, height: 950 });
  },

  // Goals holds the tasks too (lor-rn0a): project cards under each goal, One-offs / Admin, Needs you,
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
    expect(JSON.stringify(nav.map((n) => n.trim().toLowerCase())) === JSON.stringify(["today", "goals", "people", "notes"]), "the rail to read Today, Goals, People, Notes, with no Tasks", nav);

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
    expect(/1\.5 \/ 6h this week/.test(goalHead), "the wedding goal at 1.5 / 6h this week", goalHead);
    const vendorsCard = await text(card("Wedding vendors"));
    console.log("project card:", vendorsCard);
    expect(/Every vendor booked and paid a deposit by March, so the summer is free\./.test(vendorsCard) && !/Shortlist Florist/i.test(vendorsCard), "the card's outcome: the page's first paragraph and no more", vendorsCard);
    expect(/1\.5h this week/.test(vendorsCard), "the card's hours: 1.5h this week", vendorsCard);
    expect(/Last Worked 1h 30m on Shortlist venues/i.test(vendorsCard), "the last change read from the committed time", vendorsCard);
    expect(/Next Reply to the caterer/i.test(vendorsCard) && /2 more open/.test(vendorsCard), "one next action, the flagged task, and a count of the 2 others", vendorsCard);
    const charts = await card("Wedding vendors").locator("svg circle, progress, meter, [role=progressbar]").count();
    expect(charts === 0 && !/\d+\s*\/\s*\d+\s*(tasks|done)|\d+\s*%/i.test(vendorsCard), "no completion pie, bar, ratio or percentage on the card", vendorsCard);
    const empty = await text(card("Health admin"));
    expect(/No data yet/.test(empty) && /Last Nothing yet/i.test(empty) && /Next No next action yet/i.test(empty), "a project with nothing: No data yet, Nothing yet, No next action yet", empty);
    expect(/Habit Call Neha 1 per day Did it/i.test(await text(page.locator('section[aria-label="Neha and the wedding"]'))), "the habit as a row under the goal, 1 per day beside Did it");

    // Every open task has one home: a project's card, or One-offs / Admin; the agent's are with the agent.
    const loose = (await panel("One-offs / Admin").locator("li[data-task]").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    console.log("one-offs:", loose.join(" | "));
    expect(
      loose.length === 3 && /^Renew the passport/.test(loose[0]) && loose.some((t) => /^Book flights Neha and the wedding/.test(t)) && loose.some((t) => /^Buy Neha a card Call Neha/.test(t)),
      "One-offs / Admin: the three tasks under no project, the dated one first, each naming what it counts toward",
      loose,
    );
    const needs = await text(panel("Needs you"));
    expect(/Reply to the caterer They hold the date until Friday\. Done Seen/.test(needs), "Needs you: the flagged task, why, Done and Seen", needs);
    const agent = await text(panel("With the agent"));
    expect(/agent Find a physio near work Take back/.test(agent), "With the agent: the task given to the agent, with Take back", agent);

    // Quick-complete the next action: the card moves on to the next one, and says what changed.
    await card("Wedding vendors").getByRole("checkbox", { name: "Reply to the caterer" }).check();
    await card("Wedding vendors").getByText("Done: Reply to the caterer").waitFor();
    const moved = await text(card("Wedding vendors"));
    expect(intent("Reply to the caterer", "status") === "done" && /Next Shortlist venues/i.test(moved) && /1 more open/.test(moved), "ticking the next action marks it done; the card's last change says so and Shortlist venues is next", moved);
    expect((await panel("Needs you").count()) === 0, "Needs you gone once nothing is flagged");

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
    await aside.locator("li[data-task]", { hasText: "Call the florist" }).getByRole("button", { name: "Call the florist" }).click();
    await page.getByRole("textbox", { name: "Title" }).waitFor();
    expect((await page.getByRole("textbox", { name: "Title" }).inputValue()) === "Call the florist" && (await aside.count()) === 1, "a task opens beside the list, in place of the project");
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

    // Narrower: two columns of cards at 1100px, one at phone width, and nothing wider than the page.
    for (const width of [1100, 412]) {
      await page.setViewportSize({ width, height: 950 });
      await settle();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `nothing wider than the page at ${width}px`, over);
      await shot(`goals-8-${width}`);
    }
    await page.setViewportSize({ width: 1500, height: 950 });
  },
};

try {
  if (!flows[flow]) throw new Error(`unknown flow ${flow}; have: ${Object.keys(flows).join(", ")}`);
  await flows[flow]();
} catch (err) {
  await shot(`${flow}-FAILED`).catch(() => {});
  console.error(`FLOW FAILED: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (errors.length) console.log("browser errors:\n" + errors.join("\n"));
  await browser.close();
}
