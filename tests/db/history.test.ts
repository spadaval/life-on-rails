import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { withClock } from "../../src/server/clock.js";
import { deviceHabit, deviceHome } from "../../src/server/device.js";
import { habitRows } from "../../src/server/habitEvidence.js";
import { type GoalHistory, type HabitHistory, intentHistory } from "../../src/server/history.js";
import { commitHabit, completeTask, createIntent, linkIntents, removeHabitLog, updateIntent } from "../../src/server/intents.js";
import { recordObservation } from "../../src/server/observations.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
// Local hours in LA (PDT = UTC-7) on a day of October 2026; "now" is noon on Wed 14 October.
const at = (hour: number, minute = 0, day = 14) => new Date(Date.UTC(2026, 9, day, hour + 7, minute));
const NOW = at(12);
const obs = (tStart: Date, payload: Record<string, unknown>, title: string | null = null, tEnd: Date | null = tStart) =>
  recordObservation(sql, { tStart, tEnd, device: "fold", source: "android", title, payload });
const timed = async (intentId: string, from: Date, to: Date, title?: string) => {
  const b = await startManualBlock(sql, { intentId, title }, ui, from);
  await stopRunningBlock(sql, ui, to);
  return b.id;
};
const goalOf = (x: unknown) => x as GoalHistory;
const habitOf = (x: unknown) => x as HabitHistory;

dbDescribe("goal history", () => {
  it("shows four comparable weeks, where the hours came from, sessions, done work and a next action; shared minutes count once", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship LoR", weeklyHourTarget: 6 }, ui);
    const web = await createIntent(sql, { type: "project", title: "Dashboard", parentId: goal.id }, ui);
    const app = await createIntent(sql, { type: "project", title: "Phone app", parentId: goal.id }, ui);
    const loose = await createIntent(sql, { type: "task", title: "Renew the domain", parentId: goal.id }, ui);
    const next = await createIntent(sql, { type: "task", title: "Draw the week bars", parentId: web.id }, ui);
    await createIntent(sql, { type: "task", title: "Fix the tile", parentId: app.id }, ui);
    // A task under both projects: its time is in each project and once in the goal.
    const shared = await createIntent(sql, { type: "task", title: "Share the history query", parentId: web.id }, ui);
    await linkIntents(sql, { fromId: shared.id, toId: app.id, kind: "measures" }, ui);

    // This week: 2h on the dashboard, 1h on the shared task overlapping 30 minutes of it, 30m on the loose task.
    const s1 = await timed(web.id, at(9), at(11), "bars");
    await timed(shared.id, at(10, 30), at(11, 30));
    await timed(loose.id, at(8, 0, 13), at(8, 30, 13));
    // Last week: 1h on the phone app. Three weeks ago: 2h on the dashboard. Five weeks ago is out of range.
    await timed(app.id, at(14, 0, 6), at(15, 0, 6));
    const old = new Date(Date.UTC(2026, 8, 18, 16)); // 18 Sep, 09:00 PDT: the oldest week
    await timed(web.id, old, new Date(old.getTime() + 2 * 3600_000));
    const gone = new Date(Date.UTC(2026, 8, 9, 16)); // 9 Sep: before the four weeks
    await timed(web.id, gone, new Date(gone.getTime() + 3600_000));
    await withClock(at(11, 45), () => completeTask(sql, loose.id, ui));

    const h = goalOf(await intentHistory(sql, goal.id, NOW));
    expect(h.weeks.map((w) => [w.from, w.to, Math.round(w.hours * 100) / 100, w.current])).toEqual([
      ["2026-09-17", "2026-09-23", 2, false],
      ["2026-09-24", "2026-09-30", 0, false],
      ["2026-10-01", "2026-10-07", 1, false],
      ["2026-10-08", "2026-10-14", 3, true],
    ]);
    // The current week matches the goal's headline hours on Goals.
    const { getGraph } = await import("../../src/server/graph.js");
    expect((await getGraph(sql, NOW)).nodes.find((n) => n.id === goal.id)!.week_hours).toBeCloseTo(h.weeks[3]!.hours);
    expect(h.total_hours).toBeCloseTo(6);
    // Projects: the dashboard 4.5h (its 2h + the shared task's extra 30m + the old 2h); the app 2h (1h + the shared 1h).
    expect(h.contributors.map((c) => [c.title, Math.round(c.hours * 100) / 100, Math.round(c.week_hours * 100) / 100])).toEqual([
      ["Dashboard", 4.5, 2.5],
      ["Phone app", 2, 1],
    ]);
    expect(h.other_hours).toBeCloseTo(0.5);
    expect(h.sessions[0]).toMatchObject({ intent: "Share the history query", date: "2026-10-14" });
    const bars = h.sessions.find((s) => s.block_id === s1)!;
    expect(bars).toMatchObject({ intent: "Dashboard", note: "bars", href: `/?view=time&date=2026-10-14&block=${s1}`, when: "14 Oct 09:00–11:00" });
    expect(h.sessions.every((s) => s.start >= "2026-09-17")).toBe(true);
    expect(h.completed).toEqual([{ id: loose.id, title: "Renew the domain", at: at(11, 45).toISOString() }]);
    expect(h.last_progress).toMatchObject({ what: "Done", on: "Renew the domain", at: at(11, 45).toISOString() });
    // The project that moved last has a next step: its first open task.
    expect(h.next_action).toMatchObject({ project: "Dashboard", project_id: web.id });
    expect([next.id, shared.id]).toContain(h.next_action!.task_id);
    await updateIntent(sql, app.id, { nextStepSummary: "Ship the tile" });
    await timed(app.id, at(11, 40), at(11, 50));
    expect(goalOf(await intentHistory(sql, goal.id, NOW)).next_action).toEqual({ text: "Ship the tile", task_id: null, project_id: app.id, project: "Phone app" });

    // A project's own history is its own next step and time.
    const p = goalOf(await intentHistory(sql, app.id, NOW));
    expect(p.next_action!.text).toBe("Ship the tile");
    expect(p.weeks[3]!.hours).toBeCloseTo(1 + 1 / 6);

    // The agent reads it through the API.
    const res = await withClock(NOW, () => handleApi(new Request(`http://x/api/v1/intents/${goal.id}/history`, { headers: { authorization: "Bearer test-agent-token-000" } })));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { markdown: string }).markdown).toContain("- Dashboard: ");
  });

  it("a goal with nothing recorded has four empty weeks and no next action", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Quiet" }, ui);
    const h = goalOf(await intentHistory(sql, goal.id, NOW));
    expect(h.weeks.map((w) => w.hours)).toEqual([0, 0, 0, 0]);
    expect(h).toMatchObject({ total_hours: 0, last_progress: null, contributors: [], sessions: [], completed: [], next_action: null });
  });
});

dbDescribe("habit history", () => {
  it("counts logs only: a day with sensed activity and no log stays unlogged, and the target does not move", async () => {
    const walk = await createIntent(sql, { type: "habit", title: "Walk or work out", frequency: 3, frequencyHorizon: "week" }, ui);
    // Monday: steps and a workout, no log. Tuesday: logged. Today: steps only.
    await obs(at(0, 0, 12), { kind: "steps", count: 9100, date: "2026-10-12" }, "9100 steps", at(24, 0, 12));
    await obs(at(18, 0, 12), { kind: "exercise", exercise_type: 79 }, null, at(19, 0, 12));
    await obs(at(0), { kind: "steps", count: 3000, date: "2026-10-14" }, "3000 steps", at(12));
    await withClock(NOW, () => commitHabit(sql, walk.id, { ...ui, date: "2026-10-13" }));

    const h = habitOf(await intentHistory(sql, walk.id, NOW));
    const day = (d: string) => h.days.find((x) => x.date === d)!;
    expect(h.days).toHaveLength(28);
    expect(day("2026-10-12")).toEqual({ date: "2026-10-12", logged: 0, sensed: "9,100 steps · 1 workout" });
    expect(day("2026-10-13")).toEqual({ date: "2026-10-13", logged: 1, sensed: null });
    expect(day("2026-10-14")).toEqual({ date: "2026-10-14", logged: 0, sensed: "3,000 steps" });
    expect(h.weeks[3]).toMatchObject({ logged: 1, done: 1, of: 3 });
    expect(h.progress).toEqual({ done: 1, of: 3, label: "1 of 3 in the last 7 days" });
    expect(h.evidence).toBe("movement");
    // Nothing the sensors saw wrote a log, here or on Today.
    expect((await sql`SELECT 1 FROM commitment WHERE kind = 'habit_completion'`).length).toBe(1);
    expect((await habitRows(sql, NOW)).find((r) => r.id === walk.id)).toMatchObject({ logged: 1, logged_today: 0 });

    // The owner turns the evidence off: the days lose their sensed words, the logs stay.
    await updateIntent(sql, walk.id, { evidenceSource: "none" });
    const off = habitOf(await intentHistory(sql, walk.id, NOW));
    expect(off.evidence).toBeNull();
    expect(off.days.every((d) => d.sensed === null)).toBe(true);
    expect(off.weeks[3]!.logged).toBe(1);
    expect((await habitRows(sql, NOW)).find((r) => r.id === walk.id)!.evidence).toBeNull();
  });

  it("an evidence source can be chosen for a habit its title says nothing about", async () => {
    const family = await createIntent(sql, { type: "habit", title: "Stay close to family", evidenceSource: "calls" }, ui);
    await obs(at(19, 0, 13), { kind: "call", direction: "out", phone: "+14155550100", name: "Amma", duration_s: 600 }, "Amma");
    await obs(at(20, 0, 13), { kind: "call", direction: "missed", phone: "+14155550101", name: "X", duration_s: 0 }, "X");
    const h = habitOf(await intentHistory(sql, family.id, NOW));
    expect(h.days.find((d) => d.date === "2026-10-13")).toEqual({ date: "2026-10-13", logged: 0, sensed: "1 call" });
    await expect(updateIntent(sql, family.id, { evidenceSource: "steps" as never })).rejects.toThrow(/evidence must be one of/);
  });

  it("corrects a missed day and a wrong log, yesterday included, and refuses a day that has not come", async () => {
    const read = await createIntent(sql, { type: "habit", title: "Read", frequency: 1, frequencyHorizon: "day" }, ui);
    await withClock(NOW, async () => {
      await commitHabit(sql, read.id, ui); // today
      await commitHabit(sql, read.id, ui); // today, by mistake
      await commitHabit(sql, read.id, { ...ui, date: "2026-10-13" }); // yesterday, missed at the time
      await expect(commitHabit(sql, read.id, { ...ui, date: "2026-10-15" })).rejects.toThrow(/has not happened yet/);
    });
    let h = habitOf(await intentHistory(sql, read.id, NOW));
    expect(h.progress).toEqual({ done: 2, of: 1, label: "2 of 1 today" });
    expect(h.weeks[3]).toMatchObject({ logged: 3, done: 2, of: 7 });
    expect(h.logs.map((l) => l.date)).toEqual(["2026-10-14", "2026-10-14", "2026-10-13"]);

    // The wrong one, by id; then yesterday's, by date.
    await removeHabitLog(sql, read.id, { commitmentId: h.logs[0]!.id });
    expect(await removeHabitLog(sql, read.id, { date: "2026-10-13" })).toMatchObject({ date: "2026-10-13" });
    await expect(removeHabitLog(sql, read.id, { date: "2026-10-13" })).rejects.toThrow(/has no log on 2026-10-13/);
    h = habitOf(await intentHistory(sql, read.id, NOW));
    expect(h.days.slice(-2).map((d) => d.logged)).toEqual([0, 1]);
    // Another habit's log cannot be removed through this one.
    const other = await createIntent(sql, { type: "habit", title: "Stretch" }, ui);
    const c = await withClock(NOW, () => commitHabit(sql, other.id, ui));
    await expect(removeHabitLog(sql, read.id, { commitmentId: c.id })).rejects.toThrow(/no log/);
  });

  it("concurrent removals each take back a different log, and only a row actually removed is reported", async () => {
    const read = await createIntent(sql, { type: "habit", title: "Read" }, ui);
    const logged = () => sql<{ id: string }[]>`SELECT id FROM commitment WHERE intent_id = ${read.id} AND kind = 'habit_completion'`;
    for (let round = 0; round < 5; round++) {
      await sql`DELETE FROM commitment WHERE intent_id = ${read.id}`;
      await withClock(NOW, async () => {
        await commitHabit(sql, read.id, { ...ui, date: "2026-10-13" });
        await commitHabit(sql, read.id, { ...ui, date: "2026-10-13" });
      });
      // Two removals of yesterday at once: both succeed, on two different logs, and none is left.
      const both = await Promise.all([removeHabitLog(sql, read.id, { date: "2026-10-13" }), removeHabitLog(sql, read.id, { date: "2026-10-13" })]);
      expect(new Set(both.map((r) => r.id)).size).toBe(2);
      expect(await logged()).toHaveLength(0);

      // Two removals of the same log at once: one succeeds, the other is told it is gone.
      const c = await withClock(NOW, () => commitHabit(sql, read.id, ui));
      const results = await Promise.allSettled([removeHabitLog(sql, read.id, { commitmentId: c.id }), removeHabitLog(sql, read.id, { commitmentId: c.id })]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ message: expect.stringMatching(/no log/) }) });
      expect(await logged()).toHaveLength(0);
    }
  });

  it("files a log on the owner's local day at the edges of midnight", async () => {
    const walk = await createIntent(sql, { type: "habit", title: "Walk" }, ui);
    // 23:30 PDT on the 12th is 06:30 UTC on the 13th; 00:15 PDT on the 13th is 07:15 UTC on the 13th.
    await sql`INSERT INTO commitment (id, kind, intent_id, t, via) VALUES (gen_random_uuid(), 'habit_completion', ${walk.id}, ${at(23, 30, 12)}, 'ui')`;
    await sql`INSERT INTO commitment (id, kind, intent_id, t, via) VALUES (gen_random_uuid(), 'habit_completion', ${walk.id}, ${at(0, 15, 13)}, 'ui')`;
    // A workout that started at 23:50 PDT on the 11th belongs to the 11th.
    await obs(at(23, 50, 11), { kind: "exercise", exercise_type: 79 }, null, at(0, 30, 12));
    const h = habitOf(await intentHistory(sql, walk.id, NOW));
    const day = (d: string) => h.days.find((x) => x.date === d)!;
    expect([day("2026-10-11"), day("2026-10-12"), day("2026-10-13")]).toEqual([
      { date: "2026-10-11", logged: 0, sensed: "1 workout" },
      { date: "2026-10-12", logged: 1, sensed: null },
      { date: "2026-10-13", logged: 1, sensed: null },
    ]);
    // A log filed for a past day lands at local noon on that day, whatever the UTC date.
    await withClock(NOW, () => commitHabit(sql, walk.id, { ...ui, date: "2026-10-10" }));
    expect((await sql<{ t: Date }[]>`SELECT t FROM commitment WHERE intent_id = ${walk.id} ORDER BY t LIMIT 1`)[0]!.t.toISOString()).toBe("2026-10-10T19:00:00.000Z");
  });
});

dbDescribe("habit history on the phone", () => {
  it("logs yesterday and takes a log back, and /device/home carries weeks, days and sensed words apart from logs", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Health", weeklyHourTarget: 3 }, ui);
    const walk = await createIntent(sql, { type: "habit", title: "Walk or work out", frequency: 2, frequencyHorizon: "week", parentId: goal.id }, ui);
    await obs(at(0, 0, 12), { kind: "steps", count: 8000, date: "2026-10-12" }, "8000 steps", at(24, 0, 12));
    await withClock(NOW, async () => {
      expect(await deviceHabit({ id: walk.id, date: "2026-10-13" })).toMatchObject({ id: expect.any(String) });
      await deviceHabit({ id: walk.id });
      expect(await deviceHabit({ id: walk.id, remove: true })).toMatchObject({ removed: true });
      await expect(deviceHabit({ id: walk.id, date: "2026-10-13T00:00" })).rejects.toThrow();
    });
    const focus = (await withClock(NOW, () => deviceHome(NOW))).focus;
    const h = focus.habits.find((x) => x.id === walk.id)!;
    expect(h).toMatchObject({ logged: 1, today: 0 });
    expect(h.history!.days.slice(-3)).toEqual([
      { date: "2026-10-12", logged: 0, sensed: "8,000 steps" },
      { date: "2026-10-13", logged: 1, sensed: null },
      { date: "2026-10-14", logged: 0, sensed: null },
    ]);
    expect(h.history!.progress).toEqual({ done: 1, of: 2, label: "1 of 2 in the last 7 days" });
    const g = focus.goals.find((x) => x.id === goal.id)!;
    expect(g.history!.weeks).toHaveLength(4);
    expect(g.history!.last_progress).toMatchObject({ what: "Logged", on: "Walk or work out" });
  });
});
