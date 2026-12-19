// Repeatable real-UI regression for lor-rrnt. Run through ui-check's
// assistant-ordering flow on a throwaway test server (Vite works too).
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export async function checkAssistantOrdering({ page, base, lor, shot, expect }) {
  const source = `screen-ordering-${Date.now()}`;
  const capture = (key, title) => JSON.parse(lor(["work", "capture", "--source", source,
    "--key", key, "--state", "needs_you", "--title", title, "--why", "Which test colour should I use?"]));
  const question = capture("display", "Check the fictional dusk display");
  const other = capture("radio", "Check the fictional bench radio");
  const list = () => JSON.parse(lor(["work", "list"])).work;
  const row = (id, state) => page.locator(`[data-work-id="${id}"][data-work-state="${state}"]`);
  const answer = "Use amber on the test bench.";
  await page.setViewportSize({ width: 1500, height: 950 });
  // Install before the hooks create their intervals, so their real 60 s poll
  // can be advanced deterministically without waiting a minute in the test.
  await page.clock.install();
  await page.goto(`${base}/assistant?tab=queue`);
  await row(question.id, "needs_you").waitFor();
  await page.waitForLoadState("networkidle");
  const initial = await page.evaluate(async () => (await fetch("/device/assistant")).json());
  const before = list();
  const waitingBefore = before.filter(w => w.state === "needs_you").length;
  const badgeCount = waiting => String(initial.unread || waiting);
  const badge = page.locator("[data-assistant-nav-badge]");
  await badge.getByText(badgeCount(waitingBefore), { exact: true }).waitFor();

  // Resolve the real GET on the server before delaying its delivery. A focus
  // starts one read in the page and one in the still-mounted navigation shell.
  let held = null;
  const posts = [];
  await page.route("**/device/assistant", async route => {
    if (route.request().method() === "POST") {
      posts.push(route.request().postDataJSON());
      return route.continue();
    }
    const batch = held;
    if (!batch) return route.continue();
    const response = await route.fetch();
    batch.reads.push({ route, response });
    if (batch.reads.length === 2) batch.ready.resolve();
  });
  const focusReads = async () => {
    const batch = { reads: [], ready: Promise.withResolvers() };
    held = batch;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    // A missing mounted consumer must fail this check instead of hanging it.
    const timeout = new AbortController();
    try {
      await Promise.race([batch.ready.promise, delay(10_000, null, { signal: timeout.signal }).then(() => {
        throw new Error(`focus expected two mounted consumers; got ${batch.reads.length}`);
      })]);
    } finally {
      timeout.abort();
      held = null;
    }
    return batch.reads;
  };
  const paint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const deliver = async (reads, fail = false) => {
    for (const { route, response, json } of reads) {
      const arrived = page.waitForResponse(r => r.request() === route.request());
      await route.fulfill(fail
        ? { status: 503, json: { error: { message: "Fictional refresh unavailable." } } }
        : json ? { json } : { response });
      await (await arrived).finished();
    }
    await paint();
  };
  const noAlert = async () => expect(await page.getByRole("alert").count() === 0, "no superseded refresh error");
  const currentBadge = async () => await badge.textContent() === badgeCount(waitingBefore - 1)
    && (await badge.getAttribute("title")).includes(`${waitingBefore - 1} waiting on you`);
  const ready = async () => {
    expect(await row(question.id, "ready").count() === 1, "answered row stays ready");
    expect(await row(question.id, "needs_you").count() === 0, "answered question stays closed");
    expect(await row(other.id, "needs_you").count() === 1, "the other question stays open");
    expect(await currentBadge(), "navigation keeps the newer waiting count");
  };

  await row(question.id, "needs_you").getByRole("button", { name: "Answer", exact: true }).click();
  await row(question.id, "needs_you").getByRole("textbox").fill(answer);
  const old = await focusReads();
  for (const { response } of old) {
    assert.equal((await response.json()).work.find(w => w.id === question.id).state, "needs_you");
  }
  await row(question.id, "needs_you").getByRole("button", { name: "Answer & queue", exact: true }).click();
  await row(question.id, "ready").waitFor();
  await page.waitForLoadState("networkidle");
  await shot("assistant-ordering-answered");
  const stored = list().find(w => w.id === question.id);
  expect(stored.state === "ready" && stored.history.filter(h => h.action === "answer" && h.text === answer).length === 1,
    "the worker receives exactly one recorded answer");
  expect(posts.length === 1 && posts[0].action === "answer" && posts[0].id === question.id,
    "answering sends exactly one POST");
  await deliver(old);
  await ready();
  await shot("assistant-ordering-late-success");

  // A newer successful read must also win over an older failed one.
  const staleFailure = await focusReads();
  await deliver(await focusReads());
  await deliver(staleFailure, true);
  await ready();
  await noAlert();
  await shot("assistant-ordering-late-error");

  // Conversely, an old success cannot clear the latest failure. Retry still
  // reports the failure honestly and recovers without remounting the page.
  const staleSuccess = await focusReads();
  await deliver(await focusReads(), true);
  await page.getByRole("alert").waitFor();
  await deliver(staleSuccess);
  expect(await page.getByRole("alert").count() === 1, "an older success cannot clear the latest error");
  await shot("assistant-ordering-latest-error");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByRole("alert").waitFor({ state: "detached" });
  await ready();

  // Polling must supersede a focus read too, with the existing 60 s cadence.
  const beforePoll = await focusReads();
  const polled = page.waitForResponse(r => r.url().endsWith("/device/assistant") && r.request().method() === "GET");
  await page.clock.fastForward(60_000);
  await (await polled).finished();
  await deliver(beforePoll, true);
  await noAlert();
  await ready();
  await page.clock.resume();

  // Status mounts the same hook beside the navigation consumer. Both should
  // keep the newer counts when their old successful snapshots arrive last.
  await page.goto(`${base}/status`);
  await page.waitForLoadState("networkidle");
  const status = page.locator("dt").filter({ hasText: /^Assistant$/ }).locator("+ dd");
  const statusBefore = await status.textContent();
  expect(statusBefore.includes(`(${waitingBefore - 1} waiting,`), "Status loads the accepted answer's queue counts");
  const statusOld = await focusReads();
  for (const read of statusOld) {
    const snapshot = await read.response.json();
    snapshot.work.find(w => w.id === question.id).state = "needs_you";
    read.json = snapshot;
  }
  await deliver(await focusReads());
  await deliver(statusOld);
  expect(await status.textContent() === statusBefore, "Status keeps the newer queue counts");
  expect(await currentBadge(), "Status navigation keeps the newer waiting count");
  expect(posts.length === 1, "refresh recovery never resubmits the answer");
  await shot("assistant-ordering-status");
}
