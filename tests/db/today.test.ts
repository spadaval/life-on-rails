import { calendarDay } from "../../src/server/calendarDay.js";
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { editBlock, recategorizeBlock, startManualBlock, stopRunningBlock, uncommitBlock } from "../../src/server/attribution/blocks.js";
import { lockBlocks, syncCalendarFill } from "../../src/server/attribution/fill.js";
import { systemIntentId } from "../../src/db/seed.js";
import { createIntent } from "../../src/server/intents.js";
import { getToday, renderToday } from "../../src/server/today.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
// Local hours on Wed 2026-10-14 (PDT = UTC-7).
const at = (hour: number, minute = 0, day = 14) => new Date(Date.UTC(2026, 9, day, hour + 7, minute));

async function event(id: string, startHour: number, endHour: number, extra: Record<string, unknown> = {}, day = 14) {
  await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING`;
  await sql`INSERT INTO google_event ${sql({ calendar_id: "cal", event_id: id, title: id, t_start: at(startHour, 0, day), t_end: at(endHour, 0, day), ...extra })}`;
}
const fill = (day = 14) => sql.begin(async (tx) => { await lockBlocks(tx); return syncCalendarFill(tx, at(0, 0, day), at(24, 0, day)); });

const api = (method: string, path: string, body?: unknown) =>
  handleApi(new Request(`http://127.0.0.1:3847/api/v1${path}`, {
    method,
    headers: { authorization: "Bearer test-agent-token-000", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));

dbDescribe("the Today view", () => {
  it("shows planned and actual, what is left of the day and free stretches, and counts a block once it is labelled", async () => {
    await event("standup", 9, 10);
    await event("review", 14, 15);
    await event("focus", 10, 12, { event_type: "focusTime" });
    await event("declined", 16, 17, { self_response: "declined" });
    await fill();
    const noon = at(12);
    let t = await getToday(sql, "2026-10-14", noon);
    expect(t.is_today).toBe(true);
    expect(t.planned.map((e) => [e.title, e.fills])).toEqual([["standup", true], ["focus", false], ["review", true]]);
    expect(t.actual.map((b) => [b.title, b.intent, b.committed])).toEqual([["standup", "Meetings", false], ["review", "Meetings", false]]);
    expect(renderToday(t)).toContain("[calendar] Meetings — standup (not counted; block ");
    expect(t.remaining_s).toBe(10 * 3600);
    expect(t.gaps.map((g) => g.minutes)).toEqual([120, 420]); // 12–14, then 15–22

    await recategorizeBlock(sql, t.actual[0]!.id, await systemIntentId(sql, "Meetings"), ui, {}, noon);
    t = await getToday(sql, "2026-10-14", noon);
    expect(t.actual[0]).toMatchObject({ committed: true, committed_via: "ui", intent: "Meetings" });
    expect(renderToday(t)).toContain("[calendar] Meetings — standup (counted; block ");
  });

  it("uses the same clock for screen time as the counted breakdown", async () => {
    await sql`INSERT INTO observation (id, t_start, t_end, source, device, payload) VALUES
      (gen_random_uuid(), ${at(8, 45)}, ${at(9, 10)}, 'android', 'phone', ${sql.json({ kind: "app", app: "Maps" })}),
      (gen_random_uuid(), ${at(10)}, ${at(11)}, 'android', 'phone', ${sql.json({ kind: "app", app: "Reader" })})`;
    expect((await getToday(sql, "2026-10-14", at(8))).phone).toBeNull();
    expect((await getToday(sql, "2026-10-14", at(9))).phone).toMatchObject({ screen_s: 900, pickups: 1 });
    expect((await getToday(sql, "2026-10-14", at(12))).phone).toMatchObject({ screen_s: 5100, pickups: 2 });
  });

  it("keeps an edited running timer in the header but out of yesterday’s lane", async () => {
    const { id } = await startManualBlock(sql, {}, ui, at(9));
    await editBlock(sql, id, { title: "Read", tStart: at(8) }, at(10));
    const yesterday = await getToday(sql, "2026-10-13", at(10));
    expect(yesterday.running).toMatchObject({ id, title: "Read", t_start: at(8).toISOString() });
    expect(yesterday.actual).toEqual([]);
    expect((await getToday(sql, "2026-10-14", at(10))).actual).toMatchObject([{ id }]);
  });

  it("a stopped timer is counted and drawn on both days it touches; uncommitted, it says so", async () => {
    const { id } = await startManualBlock(sql, {}, ui, at(23, 30));
    await stopRunningBlock(sql, ui, at(0, 30, 15));
    const first = await getToday(sql, "2026-10-14", at(12, 0, 15));
    expect(first.actual).toMatchObject([{ id, committed: true, committed_via: "ui", intent: "Uncategorized" }]);
    expect((await getToday(sql, "2026-10-15", at(12, 0, 15))).actual).toHaveLength(1);
    await uncommitBlock(sql, id, at(12, 0, 15));
    const after = await getToday(sql, "2026-10-14", at(12, 0, 15));
    expect(after.actual).toMatchObject([{ id, committed: false, committed_via: null, intent: "Uncategorized" }]);
    expect(renderToday(after)).toContain("(not counted; block ");
  });

  it("a committed block whose event later moved carries a mismatch", async () => {
    await event("review", 9, 10);
    await fill();
    const [b] = (await getToday(sql, "2026-10-14", at(12))).actual;
    await recategorizeBlock(sql, b!.id, await systemIntentId(sql, "Meetings"), ui, {}, at(12));
    await sql`UPDATE google_event SET t_start = ${at(15)}, t_end = ${at(16)} WHERE event_id = 'review'`;
    const t = await getToday(sql, "2026-10-14", at(13));
    expect(t.actual.find((b) => b.committed)!.mismatch).toBe("the event moved");
  });

});

dbDescribe("time over the API", () => {
  it("timer and recategorize, the day as markdown, and no confirm or propose endpoints", async () => {
    const deep = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    expect((await api("POST", "/timer/start", { intent_id: deep.id, title: "spec", thread: "t-1" })).status).toBe(200);
    // Backdate the start so the block is long enough to keep.
    await sql`UPDATE time_block SET t_start = now() - interval '30 minutes' WHERE t_end IS NULL`;
    const stopped = (await (await api("POST", "/timer/stop", { thread: "t-1" })).json()) as { id: string };
    const counted = async () => sql<{ via: string; source_ref: string; intent: string }[]>`
      SELECT c.via, c.source_ref, i.title AS intent FROM commitment c JOIN intent i ON i.id = c.intent_id`;
    // The stop counted the time, as the agent's write in that thread.
    expect(await counted()).toEqual([{ via: "agent", source_ref: "t-1", intent: "Deep work" }]);

    // The block belongs to the local day it started on, which near midnight is not today.
    const started = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(Date.now() - 30 * 60_000));
    const day = (await (await api("GET", `/day?date=${started}`)).json()) as { markdown: string };
    expect(day.markdown).toContain("Deep work — spec (counted, by agent; block ");

    const other = await createIntent(sql, { type: "project", title: "Admin" }, ui);
    expect((await api("POST", `/blocks/${stopped.id}/recategorize`, { intent_id: other.id, thread: "t-2" })).status).toBe(200);
    expect(await counted()).toEqual([{ via: "agent", source_ref: "t-2", intent: "Admin" }]);

    expect((await api("POST", "/timer/start", { thread: "" })).status).toBe(400);
    expect((await api("POST", "/confirm", { date: started, all: true, thread: "t-1" })).status).toBe(404);
    expect((await api("POST", "/proposals", { block_id: stopped.id, intent_id: deep.id, thread: "t-1" })).status).toBe(404);
  });

  it("free stretches go to open tasks that fit by estimate; a goal short of its hours is never put in one", async () => {
    await event("review", 14, 15);
    const passport = await createIntent(sql, { type: "task", title: "Renew the passport" }, ui);
    await sql`UPDATE intent SET estimate_hours = 1 WHERE id = ${passport.id}`;
    // No estimate: nothing says it fits a stretch, so no stretch names it.
    await createIntent(sql, { type: "task", title: "Sort the receipts" }, ui);
    await createIntent(sql, { type: "goal", title: "Ship Life on Rails", weight: 3, weeklyHourTarget: 10 }, ui);
    await fill();
    const t = await getToday(sql, "2026-10-14", at(12));
    expect(t.gaps.map((g) => [g.minutes, g.fits])).toEqual([[120, "Renew the passport"], [420, null]]);
  });

  it("a free stretch finds a task that fits even behind many that do not", async () => {
    for (let i = 0; i < 60; i++) {
      await createIntent(sql, { type: "task", title: `Long ${i}` }, ui);
    }
    // Sixty tasks due first, each longer than the day; the one that fits is due last.
    await sql`UPDATE intent SET estimate_hours = 20, due_at = ${at(9, 0, 15)} WHERE title LIKE 'Long %'`;
    const short = await createIntent(sql, { type: "task", title: "Quick call" }, ui);
    await sql`UPDATE intent SET estimate_hours = 0.25 WHERE id = ${short.id}`;
    const t = await getToday(sql, "2026-10-14", at(12));
    expect(t.gaps.map((g) => [g.minutes, g.fits])).toEqual([[600, "Quick call"]]);
  });
});

dbDescribe("a calendar day", () => {
  it("shows timed commitments once and finds space around overlaps, focus time and day boundaries", async () => {
    await event("overnight", -1, 9);
    await event("focus", 10, 12, { event_type: "focusTime" });
    await event("overlap", 11, 13);
    await event("nested", 11, 12);
    await event("free", 14, 15, { transparency: "transparent" });
    await event("declined", 16, 17, { self_response: "declined" });
    await event("cancelled", 17, 18, { status: "cancelled" });
    await event("all day", 0, 24, { all_day: true });
    await event("late", 21, 25);
    const now = at(8);
    await sql`UPDATE google_sync_state SET last_polled_at = ${now}`;
    const day = await calendarDay(sql, "2026-10-14", now);
    expect(day.source.status).toBe("current");
    expect(day.events.map((e) => e.title)).toEqual(["all day", "overnight", "focus", "nested", "overlap", "free", "late"]);
    expect(day.gaps).toEqual([{ t: +at(9), tEnd: +at(10) }, { t: +at(13), tEnd: +at(21) }]);
    const today = await getToday(sql, day.date, now);
    expect(today.gaps.map((g) => g.minutes)).toEqual([60, 480]);
    expect(today.planned.find((e) => e.title === "focus")).toMatchObject({ busy: true, fills: false });
    expect(await sql`SELECT id FROM time_block`).toHaveLength(0);
  });

  it.each([
    ["2027-03-14", "2027-03-14T08:00Z", "2027-03-15T07:00Z"],
    ["2026-11-01", "2026-11-01T07:00Z", "2026-11-02T08:00Z"],
  ])("keeps personal deadlines on the local day %s even without calendar data", async (date, midnight, next) => {
    const start = new Date(midnight);
    const end = new Date(next);
    const before = new Date(+start - 1);
    await sql`INSERT INTO intent (id, type, title, due_at, status, assignee) VALUES
      (gen_random_uuid(), 'task', 'Yesterday', ${before}, 'active', 'owner'),
      (gen_random_uuid(), 'task', 'First', ${start}, 'active', 'owner'),
      (gen_random_uuid(), 'task', 'Last', ${new Date(+end - 1)}, 'waiting', 'owner'),
      (gen_random_uuid(), 'task', 'Tomorrow', ${end}, 'active', 'owner'),
      (gen_random_uuid(), 'task', 'Delegated', ${start}, 'active', 'agent'),
      (gen_random_uuid(), 'task', 'Finished', ${start}, 'done', 'owner'),
      (gen_random_uuid(), 'task', 'Hidden', ${start}, 'later', 'owner')`;
    const { id } = await startManualBlock(sql, { title: "Reading" }, ui, before);
    const plan = await calendarDay(sql, date, before);
    expect(plan).toMatchObject({
      today: plan.prev, start: +start, end: +end, source: { status: "unavailable" },
      tasks: [{ title: "First", waiting: false }, { title: "Last", waiting: true }],
    });
    expect((await calendarDay(sql, date, start)).today).toBe(date);
    expect((await calendarDay(sql, date, end)).tasks).toEqual([]);
    expect(await sql`SELECT id, t_start, t_end, paused_at FROM time_block`).toEqual([
      { id, t_start: before, t_end: null, paused_at: null },
    ]);
    expect(await sql`SELECT id FROM commitment`).toHaveLength(0);
  });

  it("distinguishes an empty day from missing, stale, partial and out-of-window data", async () => {
    const now = at(10);
    const read = (day = "2026-10-15", when = now) => calendarDay(sql, day, when);
    expect((await read()).source.status).toBe("unavailable");
    await sql`INSERT INTO google_sync_state (calendar_id, summary, last_polled_at) VALUES ('cal', 'cal', ${now})`;
    expect(await read()).toMatchObject({ events: [], source: { status: "current" }, gaps: [{ t: +at(8, 0, 15), tEnd: +at(22, 0, 15) }] });
    expect((await read("2026-10-17")).source.status).toBe("outside");
    expect((await read(undefined, at(11))).source.status).toBe("stale");
    await sql`UPDATE google_sync_state SET last_error = 'offline'`;
    expect((await read()).source.status).toBe("partial");
    expect((await read("2026-11-01")).end - (await read("2026-11-01")).start).toBe(25 * 3600_000);
  });
});
