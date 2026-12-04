import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { systemIntentId } from "../../src/db/seed.js";
import {
  applyAutoRules, deleteBlock, editBlock, pauseRunningBlock, recategorizeBlock,
  resumeRunningBlock, splitBlock, startManualBlock, stopRunningBlock, uncommitBlock,
} from "../../src/server/attribution/blocks.js";
import { lockBlocks, syncCalendarFill } from "../../src/server/attribution/fill.js";
import { BadInput, NotFound, Refused } from "../../src/server/errors.js";
import { createIntent } from "../../src/server/intents.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
// Wed 2026-10-14, local (PDT = UTC-7). Hours below are local.
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 9, 14, Math.floor(hour) + 7, minute + Math.round((hour % 1) * 60)));
const WINDOW = { from: at(0), to: at(24) };

async function event(id: string, startHour: number, endHour: number, extra: Record<string, unknown> = {}) {
  await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING`;
  const row = { calendar_id: "cal", event_id: id, title: id, t_start: at(startHour), t_end: at(endHour), ...extra };
  await sql`INSERT INTO google_event ${sql(row)}
    ON CONFLICT (calendar_id, event_id) DO UPDATE SET t_start = EXCLUDED.t_start, t_end = EXCLUDED.t_end, status = EXCLUDED.status`;
}

const fill = () => sql.begin(async (tx) => { await lockBlocks(tx); return syncCalendarFill(tx, WINDOW.from, WINDOW.to); });

const hm = (d: Date | null) => (d ? `${String((d.getUTCHours() + 17) % 24).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` : "open");

async function blocks() {
  const rows = await sql<{ id: string; origin: string; t_start: Date; t_end: Date | null; committed: boolean; intent: string | null; event: string | null; ruled: boolean }[]>`
    SELECT b.id, b.origin, b.t_start, b.t_end, b.committed, i.title AS intent, b.calendar_event_id AS event,
           b.rule_id IS NOT NULL AS ruled
    FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id ORDER BY b.t_start`;
  return rows.map((r) => ({ ...r, span: `${hm(r.t_start)}-${hm(r.t_end)}` }));
}
const commitments = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM commitment`)[0]!.n;
const spans = async () => (await blocks()).map((b) => `${b.origin}:${b.event ?? b.intent} ${b.span}${b.committed ? " ✓" : ""}`);

dbDescribe("calendar fill in the database", () => {
  it("creates one uncommitted block per event, guessed as Meetings, and commits nothing", async () => {
    await event("standup", 9, 9.5);
    expect(await fill()).toMatchObject({ inserted: 1, kept: 0, deleted: 0 });
    const [b] = await blocks();
    expect(b).toMatchObject({ origin: "calendar", intent: "Meetings", committed: false, ruled: false, span: "09:00-09:30" });
    expect(await commitments()).toBe(0);
  });

  it("a second sync with nothing changed touches nothing: same ids", async () => {
    await event("standup", 9, 9.5);
    await event("dentist", 14, 15);
    await fill();
    const before = await blocks();
    expect(await fill()).toMatchObject({ inserted: 0, kept: 2, deleted: 0 });
    expect((await blocks()).map((b) => b.id)).toEqual(before.map((b) => b.id));
  });

  it("skips declined, free, focus-time, all-day, and cancelled events", async () => {
    await event("declined", 9, 10, { self_response: "declined" });
    await event("free", 10, 11, { transparency: "transparent" });
    await event("focus", 11, 12, { event_type: "focusTime" });
    await event("allday", 0, 24, { all_day: true });
    await event("cancelled", 13, 14, { status: "cancelled" });
    await event("real", 15, 16);
    await fill();
    expect(await spans()).toEqual(["calendar:real 15:00-16:00"]);
  });

  it("two events at once: the shorter one gets the overlap", async () => {
    await event("hold", 13, 17);
    await event("dentist", 14, 15);
    await fill();
    expect(await spans()).toEqual(["calendar:hold 13:00-14:00", "calendar:dentist 14:00-15:00", "calendar:hold 15:00-17:00"]);
  });

  it("a moved event moves its uncommitted block; a cancelled one loses it", async () => {
    await event("dentist", 14, 15);
    await event("standup", 9, 9.5);
    await fill();
    await event("dentist", 16, 17);
    await sql`UPDATE google_event SET status = 'cancelled' WHERE event_id = 'standup'`;
    expect(await fill()).toMatchObject({ inserted: 1, deleted: 2 });
    expect(await spans()).toEqual(["calendar:dentist 16:00-17:00"]);
  });

  it("a committed calendar block is never rewritten and is not filled over again", async () => {
    await event("dentist", 14, 15);
    await fill();
    const [dentist] = await blocks();
    await recategorizeBlock(sql, dentist!.id, await systemIntentId(sql, "Meetings"), ui, {}, at(20));
    expect(await spans()).toEqual(["calendar:dentist 14:00-15:00 ✓"]);
    expect(await fill()).toMatchObject({ inserted: 0, deleted: 0 });
    // The event moves afterwards: the committed block stays where it was, and the new time is filled.
    await event("dentist", 16, 17);
    await fill();
    expect(await spans()).toEqual(["calendar:dentist 14:00-15:00 ✓", "calendar:dentist 16:00-17:00"]);
  });

  it("labels events from a matching rule, and auto-apply rules commit once the event is over", async () => {
    const gym = await createIntent(sql, { type: "habit", title: "Gym", frequency: 3, frequencyHorizon: "week" }, ui);
    await sql`INSERT INTO attribution_rule (id, match_title, intent_id, auto_apply) VALUES (${uuidv7()}, '^gym', ${gym.id}, true)`;
    await event("Gym session", 7, 8);
    await event("Gym tomorrow-ish", 22, 23);
    await fill();
    expect((await blocks()).map((b) => [b.intent, b.ruled, b.committed])).toEqual([["Gym", true, false], ["Gym", true, false]]);
    const n = await sql.begin((tx) => applyAutoRules(tx, WINDOW.from, WINDOW.to, at(12)));
    expect(n).toBe(1); // the 22:00 one has not happened yet
    expect(await spans()).toEqual(["calendar:Gym session 07:00-08:00 ✓", "calendar:Gym tomorrow-ish 22:00-23:00"]);
    const [c] = await sql<{ via: string }[]>`SELECT via FROM commitment`;
    expect(c!.via).toBe("rule");
  });

  it("a rule that is not auto-apply only guesses: its blocks stay uncommitted", async () => {
    const gym = await createIntent(sql, { type: "habit", title: "Gym", frequency: 3, frequencyHorizon: "week" }, ui);
    await sql`INSERT INTO attribution_rule (id, match_title, intent_id) VALUES (${uuidv7()}, '^gym', ${gym.id})`;
    await event("Gym session", 7, 8);
    await fill();
    expect(await sql.begin((tx) => applyAutoRules(tx, WINDOW.from, WINDOW.to, at(12)))).toBe(0);
    expect(await spans()).toEqual(["calendar:Gym session 07:00-08:00"]);
    expect(await commitments()).toBe(0);
  });

  it("a block the owner uncommitted is not committed back by its auto-apply rule", async () => {
    const gym = await createIntent(sql, { type: "habit", title: "Gym", frequency: 3, frequencyHorizon: "week" }, ui);
    await sql`INSERT INTO attribution_rule (id, match_title, intent_id, auto_apply) VALUES (${uuidv7()}, '^gym', ${gym.id}, true)`;
    await event("Gym session", 7, 8);
    await fill();
    await sql.begin((tx) => applyAutoRules(tx, WINDOW.from, WINDOW.to, at(12)));
    const [b] = await blocks();
    await uncommitBlock(sql, b!.id, at(13));
    expect(await sql.begin((tx) => applyAutoRules(tx, WINDOW.from, WINDOW.to, at(14)))).toBe(0);
    expect(await blocks()).toMatchObject([{ id: b!.id, intent: "Gym", committed: false, ruled: false }]);
    expect(await commitments()).toBe(0);
  });
});

dbDescribe("the timer", () => {
  it("two rapid taps leave one open block", async () => {
    const results = await Promise.allSettled([
      startManualBlock(sql, { title: "a" }, ui, at(10)),
      startManualBlock(sql, { title: "b" }, ui, at(10, 0)),
      startManualBlock(sql, { title: "c" }, ui, at(10, 0)),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const [n] = await sql<{ open: number; total: number }[]>`
      SELECT count(*) FILTER (WHERE t_end IS NULL)::int AS open, count(*)::int AS total FROM time_block`;
    expect(n).toEqual({ open: 1, total: 1 }); // the superseded ones were under a minute and dropped
  });

  it("start inside a meeting removes the fill ahead of it; stop brings the rest of the meeting back", async () => {
    await event("review", 9, 11);
    await event("later", 15, 16);
    await fill();
    const deep = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    await startManualBlock(sql, { intentId: deep.id }, ui, at(10));
    expect(await spans()).toEqual(["calendar:review 09:00-10:00", "manual:Deep work 10:00-open"]);
    await stopRunningBlock(sql, ui, at(10, 30));
    expect(await spans()).toEqual([
      "calendar:review 09:00-10:00", "manual:Deep work 10:00-10:30 ✓", "calendar:review 10:30-11:00", "calendar:later 15:00-16:00",
    ]);
  });

  it("stopping a timer commits its time at once, to its label, with nothing left to confirm", async () => {
    const deep = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    const { id } = await startManualBlock(sql, { intentId: deep.id }, { via: "agent", sourceRef: "t-1" }, at(10));
    await stopRunningBlock(sql, { via: "agent", sourceRef: "t-1" }, at(10, 30));
    const rows = await sql<{ kind: string; intent_id: string; value: number; via: string; source_ref: string | null; linked: boolean; t: Date; t_end: Date }[]>`
      SELECT c.kind, c.intent_id, c.value, c.via, c.source_ref, b.commitment_id = c.id AND b.committed AS linked, c.t, c.t_end
      FROM commitment c JOIN time_block b ON b.id = c.time_block_id WHERE b.id = ${id}`;
    expect(rows).toMatchObject([{ kind: "time_spent", intent_id: deep.id, value: 0.5, via: "agent", source_ref: "t-1", linked: true }]);
    expect([rows[0]!.t.toISOString(), rows[0]!.t_end.toISOString()]).toEqual([at(10).toISOString(), at(10, 30).toISOString()]);
  });

  it("a timer with no label counts as Uncategorized, and one under a minute counts as nothing", async () => {
    await startManualBlock(sql, {}, ui, at(9));
    await stopRunningBlock(sql, ui, at(9, 20));
    await startManualBlock(sql, {}, ui, at(10));
    await stopRunningBlock(sql, ui, new Date(at(10).getTime() + 59_000));
    const rows = await sql<{ intent_id: string }[]>`SELECT intent_id FROM commitment`;
    expect(rows).toEqual([{ intent_id: await systemIntentId(sql, "Uncategorized") }]);
    expect(await spans()).toEqual(["manual:Uncategorized 09:00-09:20 ✓"]);
  });

  it("a timer still stops and counts when its intent was archived while it ran", async () => {
    const deep = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    await startManualBlock(sql, { intentId: deep.id }, ui, at(9));
    await sql`UPDATE intent SET status = 'archived' WHERE id = ${deep.id}`;
    await stopRunningBlock(sql, ui, at(10));
    expect(await spans()).toEqual(["manual:Deep work 09:00-10:00 ✓"]);
  });

  it("starting a new timer closes the running one; a mis-tap under a minute is dropped", async () => {
    await startManualBlock(sql, { title: "first" }, ui, at(9));
    await startManualBlock(sql, { title: "second" }, ui, at(9, 40));
    await stopRunningBlock(sql, ui, at(9, 40)); // stopped within the same minute
    expect(await spans()).toEqual(["manual:Uncategorized 09:00-09:40 ✓"]);
    expect((await stopRunningBlock(sql, ui, at(10))).id).toBeNull();
  });

  it("a pause is not time spent: resume starts a new block with the same label", async () => {
    const deep = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    await startManualBlock(sql, { intentId: deep.id, title: "spec" }, ui, at(9));
    await pauseRunningBlock(sql, at(9, 30));
    const [paused] = await sql<{ open: boolean; paused: boolean }[]>`SELECT t_end IS NULL AS open, paused_at IS NOT NULL AS paused FROM time_block`;
    expect(paused).toEqual({ open: true, paused: true });
    await resumeRunningBlock(sql, ui, at(10));
    await pauseRunningBlock(sql, at(10, 20));
    await stopRunningBlock(sql, ui, at(11));
    expect(await spans()).toEqual(["manual:Deep work 09:00-09:30 ✓", "manual:Deep work 10:00-10:20 ✓"]);
    const hours = await sql<{ value: number }[]>`SELECT value FROM commitment ORDER BY t`;
    expect(hours.map((h) => Number(h.value.toFixed(2)))).toEqual([0.5, 0.33]);
  });
});

dbDescribe("labelling and fixing blocks", () => {
  async function stoppedBlock(startHour: number, endHour: number, intentId?: string) {
    const { id } = await startManualBlock(sql, { intentId }, ui, at(startHour));
    await stopRunningBlock(sql, ui, at(endHour));
    return id;
  }

  it("recategorize commits the block and replaces an earlier commitment", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const b = await createIntent(sql, { type: "project", title: "B" }, ui);
    const id = await stoppedBlock(9, 10);
    await recategorizeBlock(sql, id, a.id, ui, {}, at(12));
    await recategorizeBlock(sql, id, b.id, ui, {}, at(12));
    const rows = await sql<{ intent: string; value: number; committed: boolean; linked: boolean }[]>`
      SELECT i.title AS intent, c.value, b.committed, b.commitment_id = c.id AS linked
      FROM commitment c JOIN intent i ON i.id = c.intent_id JOIN time_block b ON b.id = c.time_block_id`;
    expect(rows).toEqual([{ intent: "B", value: 1, committed: true, linked: true }]);
  });

  it("recategorizing the running block closes it first", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const { id } = await startManualBlock(sql, {}, ui, at(9));
    await recategorizeBlock(sql, id, a.id, ui, {}, at(10));
    expect(await spans()).toEqual(["manual:A 09:00-10:00 ✓"]);
  });

  it("remembering a calendar title makes the next event with that title arrive labelled", async () => {
    const one = await createIntent(sql, { type: "project", title: "1:1s" }, ui);
    await event("Priya 1:1 (weekly)", 9, 10);
    await fill();
    const [b] = await blocks();
    await recategorizeBlock(sql, b!.id, one.id, ui, { rememberTitle: true }, at(12));
    await sql`UPDATE google_event SET event_id = 'next-week', title = 'Priya 1:1 (weekly)', t_start = ${at(13)}, t_end = ${at(14)} WHERE event_id = 'Priya 1:1 (weekly)'`;
    await fill();
    const next = (await blocks()).find((x) => x.event === "next-week")!;
    expect(next).toMatchObject({ intent: "1:1s", committed: false, ruled: true });
  });

  it("the agent labels a block the same way the owner does, and it counts at once", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    await event("review", 9, 10);
    await fill();
    const [b] = await blocks();
    await recategorizeBlock(sql, b!.id, a.id, { via: "agent", sourceRef: "t-1" }, {}, at(12));
    expect(await spans()).toEqual(["calendar:review 09:00-10:00 ✓"]);
    const [c] = await sql<{ intent_id: string; via: string; source_ref: string }[]>`SELECT intent_id, via, source_ref FROM commitment`;
    expect(c).toEqual({ intent_id: a.id, via: "agent", source_ref: "t-1" });
  });

  it("uncommitting keeps the block and its label and removes the commitment", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const id = await stoppedBlock(9, 10, a.id);
    await uncommitBlock(sql, id, at(21));
    expect(await blocks()).toMatchObject([{ committed: false, intent: "A" }]);
    expect(await commitments()).toBe(0);
  });

  it("refuses to label a block with an archived intent", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const id = await stoppedBlock(9, 10);
    await sql`UPDATE intent SET status = 'archived' WHERE id = ${a.id}`;
    await expect(recategorizeBlock(sql, id, a.id, ui, {}, at(12))).rejects.toBeInstanceOf(NotFound);
  });

  it("edit moves a block and its commitment, refuses overlap and the future, and lets fill back in", async () => {
    await event("review", 9, 11);
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const id = await stoppedBlock(9, 11, a.id); // a timer left running over the whole meeting
    await recategorizeBlock(sql, id, a.id, ui, {}, at(12));
    expect(await spans()).toEqual(["manual:A 09:00-11:00 ✓"]);
    await editBlock(sql, id, { tEnd: at(10) }, at(12));
    expect(await spans()).toEqual(["manual:A 09:00-10:00 ✓", "calendar:review 10:00-11:00"]);
    const [c] = await sql<{ value: number; t_end: Date }[]>`SELECT value, t_end FROM commitment`;
    expect(c).toMatchObject({ value: 1 });
    expect(c!.t_end.toISOString()).toBe(at(10).toISOString());

    const other = await stoppedBlock(11, 12);
    await expect(editBlock(sql, other, { tStart: at(9, 30) }, at(13))).rejects.toBeInstanceOf(Refused);
    await expect(editBlock(sql, other, { tEnd: at(23) }, at(13))).rejects.toBeInstanceOf(BadInput);
  });

  it("delete removes a block and its commitment, and the calendar fills back in", async () => {
    await event("review", 9, 11);
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const id = await stoppedBlock(9, 11, a.id);
    await recategorizeBlock(sql, id, a.id, ui, {}, at(12));
    await deleteBlock(sql, id, at(12));
    expect(await spans()).toEqual(["calendar:review 09:00-11:00"]);
    const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM commitment`;
    expect(n!.n).toBe(0);
  });

  it("split divides a block and its commitment", async () => {
    const a = await createIntent(sql, { type: "project", title: "A" }, ui);
    const id = await stoppedBlock(9, 11, a.id);
    await recategorizeBlock(sql, id, a.id, ui, {}, at(12));
    const { rightId } = await splitBlock(sql, id, at(10, 30), at(12));
    expect(await spans()).toEqual(["manual:A 09:00-10:30 ✓", "manual:A 10:30-11:00 ✓"]);
    const values = await sql<{ value: number }[]>`SELECT value FROM commitment ORDER BY t`;
    expect(values.map((v) => v.value)).toEqual([1.5, 0.5]);
    expect(rightId).not.toBe(id);
    await expect(splitBlock(sql, id, at(12), at(13))).rejects.toBeInstanceOf(BadInput);
  });
});
