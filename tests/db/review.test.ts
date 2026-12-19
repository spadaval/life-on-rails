import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { addCheckin, removeCheckin, updateCheckin } from "../../src/server/checkins.js";
import { withClock } from "../../src/server/clock.js";
import { commitHabit, completeNextStep, completeTask, createIntent, updateIntent } from "../../src/server/intents.js";
import { readPage } from "../../src/server/memory/pages.js";
import { recordObservation } from "../../src/server/observations.js";
import { saveWeekNote, weeklyReview } from "../../src/server/review.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const agent = { via: "agent" as const };
// Local hours in LA in December 2026 (PST = UTC-8). "Now" is noon on Thursday 10 December, day 4 of the week of 7 December.
const at = (hour: number, minute = 0, day = 10, month = 12) => new Date(Date.UTC(2026, month - 1, day, hour + 8, minute));
const NOW = at(12);
const LONG_AGO = new Date(Date.UTC(2026, 10, 1, 18)); // 1 Nov
const r1 = (n: number) => Math.round(n * 100) / 100;

const timed = async (intentId: string, from: Date, to: Date) => {
  await startManualBlock(sql, { intentId }, ui, from);
  await stopRunningBlock(sql, ui, to);
};
/** A block the nightly reconstruction wrote: inferred, committed by the agent. */
const inferred = async (intentId: string, from: Date, to: Date) => {
  const block = uuidv7();
  const c = uuidv7();
  await sql`INSERT INTO time_block (id, t_start, t_end, origin, intent_id, committed) VALUES (${block}, ${from}, ${to}, 'inferred', ${intentId}, true)`;
  await sql`INSERT INTO commitment (id, kind, intent_id, t, t_end, time_block_id, via) VALUES (${c}, 'time_spent', ${intentId}, ${from}, ${to}, ${block}, 'agent')`;
  await sql`UPDATE time_block SET commitment_id = ${c} WHERE id = ${block}`;
};
/** Phone activity nobody gave to anything: a fill block, not counted. */
const sensed = (from: Date, to: Date) =>
  sql`INSERT INTO time_block (id, t_start, t_end, origin, title) VALUES (${uuidv7()}, ${from}, ${to}, 'auto_activity', 'Chrome')`;
const phone = (t: Date) => recordObservation(sql, { tStart: t, tEnd: t, device: "fold", source: "android", title: "Maps", payload: { kind: "app" } });

dbDescribe("weekly review", () => {
  it("compares the week with the one before, keeps the agent's part apart, explains gaps and picks next steps by rule", async () => {
    const { goal, draft, old, chapter, overdue, rent, stretch } = await withClock(LONG_AGO, async () => {
      const goal = await createIntent(sql, { type: "goal", title: "Write the book", weeklyHourTarget: 7 }, ui);
      const draft = await createIntent(sql, { type: "project", title: "First draft", parentId: goal.id }, ui);
      const old = await createIntent(sql, { type: "project", title: "Old project", parentId: goal.id }, ui);
      await updateIntent(sql, old.id, { nextStepSummary: "Write the outline" });
      const chapter = await createIntent(sql, { type: "task", title: "Draft chapter 2", parentId: draft.id }, ui);
      const overdue = await createIntent(sql, { type: "task", title: "Renew passport", dueAt: at(9, 0, 8) }, ui);
      const rent = await createIntent(sql, { type: "task", title: "Pay rent", dueAt: at(9, 0, 12) }, ui);
      const stretch = await createIntent(sql, { type: "habit", title: "Stretch", frequency: 1, frequencyHorizon: "day" }, ui);
      return { goal, draft, old, chapter, overdue, rent, stretch };
    });
    const fence = await withClock(at(9, 0, 1), () => createIntent(sql, { type: "task", title: "Fix the fence", parentId: draft.id }, ui));
    const errand = await withClock(at(9, 0, 1), () => createIntent(sql, { type: "task", title: "Book the plumber", assignee: "agent" }, ui));

    // This week: 2h of the owner's timer on Monday, 1h the agent inferred on Tuesday, 1.5h sensed and unlabelled on Wednesday.
    await timed(draft.id, at(9, 0, 7), at(11, 0, 7));
    await inferred(draft.id, at(14, 0, 8), at(15, 0, 8));
    await sensed(at(16, 0, 9), at(17, 30, 9));
    for (const d of [7, 8, 9]) await phone(at(10, 0, d));
    await withClock(at(17, 0, 8), () => completeTask(sql, fence.id, ui));
    await withClock(at(10, 0, 9), () => completeTask(sql, errand.id, agent));
    for (const d of [7, 8]) await withClock(at(8, 0, d), () => commitHabit(sql, stretch.id, ui));
    // The week before: 4h on Wednesday morning and 1h on Thursday afternoon, after this week's "now" point; five days of stretching.
    await timed(chapter.id, at(9, 0, 2), at(13, 0, 2));
    await timed(chapter.id, at(13, 0, 3), at(14, 0, 3));
    for (const d of [1, 2, 3, 4, 5]) await withClock(at(8, 0, d), () => commitHabit(sql, stretch.id, ui));

    const r = await weeklyReview(sql, undefined, NOW);
    expect([r.week.from, r.week.to, r.week.iso, r.week.days_begun, r.prev.from]).toEqual(["2026-12-07", "2026-12-13", "2026-W50", 4, "2026-11-30"]);
    expect(r1(r.totals.hours)).toBe(3);
    expect(r.totals.by_source).toEqual({ owner: 2, agent: 1, rule: 0 });
    expect(r.totals.tasks_done).toEqual({ owner: 1, agent: 1 });
    expect(r.totals.habit_logs).toBe(2);
    expect(r1(r.prev_totals.hours)).toBe(5);
    expect(r1(r.prev_same_point_hours!)).toBe(4);

    expect(r.days.map((d) => [d.label, r1(d.hours), r1(d.uncounted_hours), d.phone_records, d.future])).toEqual([
      ["Mon 7", 2, 0, 1, false], ["Tue 8", 1, 0, 1, false], ["Wed 9", 0, 1.5, 1, false], ["Thu 10", 0, 0, 0, false],
      ["Fri 11", 0, 0, 0, true], ["Sat 12", 0, 0, 0, true], ["Sun 13", 0, 0, 0, true],
    ]);
    expect(r.days[1]!.by_source.agent).toBe(1);
    expect(r.days[1]!.done).toEqual([{ id: fence.id, title: "Fix the fence", by: "owner" }]);
    expect(r.days[2]!.done).toEqual([{ id: errand.id, title: "Book the plumber", by: "agent" }]);
    expect(r.days[0]!.href).toBe("/?view=time&date=2026-12-07");
    expect(r.gaps.map((g) => [g.text.slice(0, 24), g.dates])).toEqual([
      ["Fri 11, Sat 12, Sun 13 h", []],
      ["Nothing arrived from the", ["2026-12-10"]],
      ["1.5h of sensed time on W", ["2026-12-09"]],
    ]);

    expect(r.movement.map((m) => [m.title, m.type, r1(m.hours), r1(m.prev_hours), m.done])).toEqual([
      ["Write the book", "goal", 3, 5, [{ title: "Fix the fence", by: "owner" }]],
      ["First draft", "project", 3, 5, [{ title: "Fix the fence", by: "owner" }]],
    ]);
    expect([r.movement[1]!.under, r.movement[1]!.under_id]).toEqual(["Write the book", goal.id]);
    expect(r.habits).toEqual([{ id: stretch.id, title: "Stretch", rhythm: "daily", horizon: "day", done: 2, of: 4, logged: 2, prev_done: 5, prev_of: 7, prev_logged: 5 }]);
    expect(r.neglected).toEqual([{ id: old.id, title: "Old project", type: "project", last: null }]);

    // Overdue first, then due soon, then the goal behind its target (3h of the 4h due by Thursday); the quiet project is the fourth and is cut.
    expect(r.next_steps.map((s) => [s.rule, s.text, s.task_id, s.project])).toEqual([
      ["overdue", "Renew passport", overdue.id, null],
      ["due", "Pay rent", rent.id, null],
      ["behind", "Draft chapter 2", chapter.id, "First draft"],
    ]);
    expect(r.next_steps[0]!.why).toBe("Overdue: it was due Tue 8.");
    expect(r.next_steps[2]!.why).toBe("Write the book has 3h of its 7h this week; this is the next step of First draft, the project under it that moved last.");

    // Once the passport is done and rent paid, the quiet project comes up with its stored next step.
    await withClock(NOW, () => completeTask(sql, overdue.id, ui));
    await withClock(NOW, () => completeTask(sql, rent.id, ui));
    const later = await weeklyReview(sql, undefined, at(12, 5));
    expect(later.next_steps.map((s) => [s.rule, s.text])).toEqual([["behind", "Draft chapter 2"], ["quiet", "Write the outline"]]);
    expect(later.next_steps[1]!.why).toBe("Nothing has been recorded on Old project yet; this is its next step.");

    // Last week's review is over: no same-point cut, and its next steps are still about now.
    const last = await weeklyReview(sql, "2026-12-03", NOW);
    expect([last.week.from, last.week.current, last.prev_same_point_hours, r1(last.totals.hours)]).toEqual(["2026-11-30", false, null, 5]);
    expect(last.next_steps.length).toBeGreaterThan(0);
    // Two weeks back, there are none.
    expect((await weeklyReview(sql, "2026-11-23", NOW)).next_steps).toEqual([]);
  });

  it("lists each goal that moved with its projects right under it, then projects under no goal", async () => {
    const big = await createIntent(sql, { type: "goal", title: "Big goal" }, ui);
    const small = await createIntent(sql, { type: "goal", title: "Small goal" }, ui);
    const a = await createIntent(sql, { type: "project", title: "A", parentId: small.id }, ui);
    const b = await createIntent(sql, { type: "project", title: "B", parentId: big.id }, ui);
    const loose = await createIntent(sql, { type: "project", title: "Loose" }, ui);
    await timed(b.id, at(9, 0, 7), at(12, 0, 7));
    await timed(a.id, at(9, 0, 8), at(10, 0, 8));
    await timed(loose.id, at(9, 0, 9), at(14, 0, 9));
    const r = await weeklyReview(sql, undefined, NOW);
    expect(r.movement.map((m) => m.title)).toEqual(["Big goal", "B", "Small goal", "A", "Loose"]);
  });

  it("reviewing last week, picks next steps from this week's real hours (review 1-d7r1.1)", async () => {
    const { met, part } = await withClock(LONG_AGO, async () => {
      const met = await createIntent(sql, { type: "goal", title: "Met goal", weeklyHourTarget: 7 }, ui);
      const mp = await createIntent(sql, { type: "project", title: "Met project", parentId: met.id }, ui);
      await updateIntent(sql, mp.id, { nextStepSummary: "Keep going" });
      const part = await createIntent(sql, { type: "goal", title: "Part goal", weeklyHourTarget: 14 }, ui);
      const pp = await createIntent(sql, { type: "project", title: "Part project", parentId: part.id }, ui);
      await updateIntent(sql, pp.id, { nextStepSummary: "Write more" });
      return { met: mp, part: pp };
    });
    // Monday this week: 8h on the met goal (7h target, 4h due by Thursday) and 3h on the part goal (14h, 8h due).
    await timed(met.id, at(1, 0, 7), at(9, 0, 7));
    await timed(part.id, at(10, 0, 7), at(13, 0, 7));
    for (const week of [undefined, "2026-12-01"]) {
      const r = await weeklyReview(sql, week, NOW);
      expect(r.next_steps.filter((s) => s.rule === "behind").map((s) => [s.text, s.why])).toEqual([
        ["Write more", "Part goal has 3h of its 14h this week; this is the next step of Part project, the project under it that moved last."],
      ]);
    }
    // Last week's own totals still stop at its end.
    expect((await weeklyReview(sql, "2026-12-01", NOW)).totals.hours).toBe(0);
  });

  it("counts a completed written next action as progress, not as quiet (review 1-d7r1.2)", async () => {
    const { goal, p } = await withClock(LONG_AGO, async () => {
      const goal = await createIntent(sql, { type: "goal", title: "Publish" }, ui);
      const p = await createIntent(sql, { type: "project", title: "Manuscript", parentId: goal.id }, ui);
      await updateIntent(sql, p.id, { nextStepSummary: "Send the manuscript" });
      return { goal, p };
    });
    await withClock(at(15, 0, 9), () => completeNextStep(sql, p.id));
    const r = await weeklyReview(sql, undefined, NOW);
    const noted = [{ project: "Manuscript", text: "Send the manuscript", at: at(15, 0, 9).toISOString() }];
    expect(r.movement.map((m) => [m.title, m.hours, m.noted])).toEqual([["Publish", 0, noted], ["Manuscript", 0, noted]]);
    expect(r.neglected.map((n) => n.id)).not.toContain(p.id);
    expect(r.neglected.map((n) => n.id)).not.toContain(goal.id);
    // The week after, it is last week's progress.
    const next = await weeklyReview(sql, undefined, at(12, 0, 16));
    expect(next.movement.find((m) => m.id === p.id)).toMatchObject({ noted: [], prev_noted: noted });
  });

  it("keeps a project whose only outcome was last week's task, the agent's included (review 1-d7r1.3)", async () => {
    const p = await createIntent(sql, { type: "project", title: "Taxes" }, ui);
    const mine = await createIntent(sql, { type: "task", title: "Gather receipts", parentId: p.id }, ui);
    const theirs = await createIntent(sql, { type: "task", title: "Download statements", parentId: p.id, assignee: "agent" }, ui);
    await withClock(at(10, 0, 2), () => completeTask(sql, mine.id, ui));
    await withClock(at(11, 0, 3), () => completeTask(sql, theirs.id, agent));
    const r = await weeklyReview(sql, undefined, NOW);
    expect(r.prev_totals.tasks_done).toEqual({ owner: 1, agent: 1 });
    expect(r.movement).toEqual([expect.objectContaining({
      title: "Taxes", hours: 0, prev_hours: 0, done: [],
      prev_done: [{ title: "Gather receipts", by: "owner" }, { title: "Download statements", by: "agent" }],
    })]);
  });

  it("says why an empty week is empty and suggests nothing", async () => {
    const r = await weeklyReview(sql, undefined, NOW);
    expect(r.totals.hours).toBe(0);
    expect(r.movement).toEqual([]);
    expect(r.habits).toEqual([]);
    expect(r.neglected).toEqual([]);
    expect(r.next_steps).toEqual([]);
    expect(r.patterns).toMatchObject({ lines: [], entries: 0, needed: null });
    expect(r.note).toEqual({ slug: "weeks/2026-w50", version: null, body: "", destination: null, unavailable: null });
    expect(r.gaps.map((g) => g.dates)).toEqual([[], ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"], []]);
    expect(r.gaps[2]!.text).toMatch(/Nothing was counted the week before/);
  });

  it("splits time, tasks and entries at the owner's local midnight between Sunday and Monday", async () => {
    const p = await createIntent(sql, { type: "project", title: "Night shift" }, ui);
    const t = await createIntent(sql, { type: "task", title: "Lock up", parentId: p.id }, ui);
    await timed(p.id, at(23, 30, 6), at(0, 30, 7));
    await withClock(at(0, 10, 7), () => completeTask(sql, t.id, ui));
    await withClock(NOW, async () => {
      await addCheckin(sql, { t: at(23, 50, 6), mood: 2, energy: null }, ui);
      await addCheckin(sql, { t: at(0, 5, 7), mood: null, energy: 4 }, ui);
    });
    const r = await weeklyReview(sql, undefined, NOW);
    expect(r1(r.totals.hours)).toBe(0.5);
    expect(r1(r.prev_totals.hours)).toBe(0.5);
    expect(r.days[0]!.done.map((d) => d.title)).toEqual(["Lock up"]);
    expect(r.days[0]!.checkins.map((c) => c.energy)).toEqual([4]);
    expect(r.totals.checkins).toBe(1);
    expect(r.prev_totals.checkins).toBe(1);
    expect(r.prev_totals.tasks_done.owner).toBe(0);
  });

  it("keeps mood and energy as the owner's own entries: add, correct, remove, refuse; patterns only with enough", async () => {
    await withClock(NOW, async () => {
      await expect(addCheckin(sql, { t: at(9), mood: null, energy: null }, ui)).rejects.toThrow(/mood, an energy, or both/);
      await expect(addCheckin(sql, { t: at(9), mood: 6, energy: null }, ui)).rejects.toThrow(/mood is 1 to 5/);
      await expect(addCheckin(sql, { t: at(9), mood: 2.5, energy: null }, ui)).rejects.toThrow(/mood is 1 to 5/);
      await expect(addCheckin(sql, { t: at(18), mood: 3, energy: null }, ui)).rejects.toThrow(/not happened/);
    });
    const p = await createIntent(sql, { type: "project", title: "Deep work" }, ui);
    // Two entries a day on four days, mornings high on days with work, evenings lower.
    const entries: string[] = [];
    await withClock(NOW, async () => {
      for (const [d, worked] of [[7, true], [8, false], [9, true], [10, false]] as const) {
        if (worked) await timed(p.id, at(13, 0, d), at(16, 0, d));
        entries.push((await addCheckin(sql, { t: at(9, 0, d), mood: 4, energy: worked ? 5 : 3, note: d === 7 ? " slept well " : null }, ui)).id);
        entries.push((await addCheckin(sql, { t: at(d === 10 ? 11 : 20, 0, d), mood: 3, energy: worked ? 3 : 2 }, ui)).id);
      }
    });
    let r = await weeklyReview(sql, undefined, NOW);
    expect(r.days[0]!.checkins.map((c) => [c.mood, c.energy, c.note])).toEqual([[4, 5, "slept well"], [3, 3, null]]);
    expect(r.totals.checkins).toBe(8);
    expect(r.patterns.entries).toBe(8);
    expect(r.patterns.lines.map((l) => l.text)).toEqual([
      "Energy you noted averaged 4.0 of 5 on days with 3h or more counted (4 entries), and 2.5 on days with less (4).",
      "Energy noted before noon averaged 3.6 (5 entries); from noon on, 2.7 (3).",
      "Mood you noted averaged 3.5 of 5 on days with 3h or more counted (4 entries), and 3.5 on days with less (4).",
      "Mood noted before noon averaged 3.8 (5 entries); from noon on, 3.0 (3).",
    ]);

    // A correction moves an entry to another time and value; a removal drops it, and the patterns go quiet again.
    const fixed = await withClock(NOW, () => updateCheckin(sql, entries[1]!, { t: at(21, 0, 7), mood: 2, energy: 1, note: "late" }));
    expect(fixed).toMatchObject({ mood: 2, energy: 1, note: "late", t: at(21, 0, 7).toISOString() });
    await removeCheckin(sql, entries[7]!);
    await expect(removeCheckin(sql, entries[7]!)).rejects.toThrow(/no entry/);
    r = await weeklyReview(sql, undefined, NOW);
    expect(r.days[0]!.checkins.map((c) => [c.mood, c.energy, c.note])).toEqual([[4, 5, "slept well"], [2, 1, "late"]]);
    expect(r.patterns.lines).toEqual([]);
    expect(r.patterns.needed).toMatch(/after 8 entries on 4 or more days/);
    // Nothing about an entry turns into a commitment or counted time.
    expect(r1(r.totals.hours)).toBe(6);
  });

  it("keeps the week's note as a wiki page, saved through the stale-base check", async () => {
    const a = await saveWeekNote(sql, "2026-12-09", null, "Calm week.\n", ui);
    expect(a).toEqual({ slug: "weeks/2026-w50", version: 1 });
    const page = await readPage(sql, a.slug);
    expect(page.title).toBe("Week 2026-W50, 7–13 Dec 2026");
    const b = await saveWeekNote(sql, "2026-12-07", 1, "Calm week. Shipped the review.\n", ui);
    expect(b.version).toBeGreaterThanOrEqual(1);
    await expect(saveWeekNote(sql, "2026-12-07", null, "again", ui)).rejects.toThrow();
    await expect(saveWeekNote(sql, "2026-12-07", b.version + 5, "stale", ui)).rejects.toThrow(/version/);
    const r = await weeklyReview(sql, undefined, NOW);
    expect(r.note).toEqual({ slug: "weeks/2026-w50", version: b.version, body: "Calm week. Shipped the review.\n", destination: null, unavailable: null });
  });
});
