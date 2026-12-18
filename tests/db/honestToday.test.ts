import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { NON_GOAL_CATEGORIES, systemIntentId } from "../../src/db/seed.js";
import { handleApi } from "../../src/server/api/v1.js";
import { recategorizeBlock, startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { getGraph, lastTouched } from "../../src/server/graph.js";
import { habitLogRows, habitRows } from "../../src/server/habitEvidence.js";
import { commitHabit, createIntent, linkIntents, pickableIntents, recentIntents } from "../../src/server/intents.js";
import { recordObservation } from "../../src/server/observations.js";
import { getToday, renderToday } from "../../src/server/today.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
// Local hours on Wed 2026-10-14 (PDT = UTC-7).
const at = (hour: number, minute = 0, day = 14) => new Date(Date.UTC(2026, 9, day, hour + 7, minute));
const obs = (tStart: Date, payload: Record<string, unknown>, title: string | null = null, tEnd: Date | null = tStart) =>
  recordObservation(sql, { tStart, tEnd, device: "fold", source: "android", title, payload });

dbDescribe("non-goal categories", () => {
  it("are offered wherever time is labelled, and are no part of the goal graph", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship Life on Rails" }, ui);
    await createIntent(sql, { type: "metric", title: "Weight" }, ui);
    const offered = await pickableIntents(sql);
    expect(offered.filter((i) => i.type === "system").map((i) => i.title).sort()).toEqual(["Admin", "Leisure", "Meetings", "Sleep", "Uncategorized", "Work"]);
    expect(offered.map((i) => i.title)).toContain("Ship Life on Rails");
    expect(offered.map((i) => i.title)).not.toContain("Weight");

    // Goals and its One-offs read the graph, which holds no system intent.
    const graph = await getGraph(sql, at(12));
    expect(graph.nodes.map((n) => n.title).sort()).toEqual(["Ship Life on Rails", "Weight"]);
    expect(goal.id).toBe(graph.nodes.find((n) => n.type === "goal")!.id);
  });

  it("a timer on Work counts as Work on the day, toward no goal, and Work is offered again as a recent", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship Life on Rails", weeklyHourTarget: 10 }, ui);
    const work = await systemIntentId(sql, "Work");
    await startManualBlock(sql, { intentId: work }, ui, at(9));
    // Switch: a start while Work runs closes it, counted, and opens the next in its place.
    await startManualBlock(sql, { intentId: goal.id, title: "spec" }, ui, at(11));
    await stopRunningBlock(sql, ui, at(11, 30));
    // A block the nightly run labels Sleep.
    const sleep = "6f1c2c1e-0000-4000-8000-0000000000aa";
    await sql`INSERT INTO time_block (id, t_start, t_end, origin, title) VALUES (${sleep}, ${at(0)}, ${at(7)}, 'place', 'At Home')`;
    await recategorizeBlock(sql, sleep, await systemIntentId(sql, "Sleep"), { via: "agent", sourceRef: "t-1" }, {}, at(12));
    // Place time nobody labelled.
    await sql`INSERT INTO time_block (id, t_start, t_end, origin, title) VALUES ('6f1c2c1e-0000-4000-8000-0000000000ab', ${at(7)}, ${at(9)}, 'place', 'At Home')`;

    const t = await getToday(sql, "2026-10-14", at(12));
    expect(t.breakdown).toEqual({
      counted_s: 9.5 * 3600,
      uncounted_s: 2 * 3600,
      categories: [{ title: "Work", seconds: 7200 }, { title: "Sleep", seconds: 7 * 3600 }, { title: "Leisure", seconds: 0 }, { title: "Admin", seconds: 0 }],
      intents: [{ id: goal.id, title: "Ship Life on Rails", seconds: 1800 }],
    });
    const text = renderToday(t);
    expect(text).toContain("- Work (not a goal): 2h 0m");
    expect(text).toContain("- Sleep (not a goal): 7h 0m");
    expect(text).toContain("- Not counted (unlabelled, or a guess nobody confirmed): 2h 0m");

    // The goal got its half hour and nothing of Work's two.
    const graph = await getGraph(sql, at(12));
    expect(graph.nodes.find((n) => n.id === goal.id)!.week_hours).toBe(0.5);
    expect((await lastTouched(sql, graph, [goal.id], at(12))).get(goal.id)).toBe(at(11, 30).toISOString());
    // Sleep too: the nightly label is the latest time on any category.
    expect((await recentIntents(sql)).map((r) => r.title)).toEqual(["Ship Life on Rails", "Work", "Sleep"]);
  });

  it("lor graph lists them with their ids, so a run can label time with one", async () => {
    const res = await handleApi(new Request("http://127.0.0.1:3847/api/v1/graph", { headers: { authorization: "Bearer test-agent-token-000" } }));
    const body = (await res.json()) as { markdown: string; categories: { id: string; title: string }[] };
    expect(body.markdown).toContain("## Not goals");
    for (const c of NON_GOAL_CATEGORIES) expect(body.markdown).toMatch(new RegExp(`- ${c.title} \\(id [0-9a-f-]{36}\\)`));
    expect(body.categories).toHaveLength(6);
  });

  it("a goal nothing was recorded for has no last-touched time; a finished task under it gives it one", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Friends" }, ui);
    const task = await createIntent(sql, { type: "task", title: "Book the table" }, ui);
    await linkIntents(sql, { fromId: task.id, toId: goal.id, kind: "measures" }, ui);
    let graph = await getGraph(sql, at(12));
    expect((await lastTouched(sql, graph, [goal.id], at(12))).has(goal.id)).toBe(false);
    await sql`INSERT INTO commitment (id, kind, intent_id, t, via) VALUES (gen_random_uuid(), 'task_done', ${task.id}, ${at(10)}, 'ui')`;
    graph = await getGraph(sql, at(12));
    expect((await lastTouched(sql, graph, [goal.id], at(12))).get(goal.id)).toBe(at(10).toISOString());
  });

  it("a linked habit completion or metric entry updates last touched without changing weekly hours", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Health" }, ui);
    const habit = await createIntent(sql, { type: "habit", title: "Walk or work out" }, ui);
    const metric = await createIntent(sql, { type: "metric", title: "Weight" }, ui);
    await linkIntents(sql, { fromId: habit.id, toId: goal.id, kind: "measures" }, ui);
    await linkIntents(sql, { fromId: metric.id, toId: goal.id, kind: "measures" }, ui);

    await startManualBlock(sql, { intentId: goal.id }, ui, at(9));
    await stopRunningBlock(sql, ui, at(9, 30));
    let graph = await getGraph(sql, at(12));
    expect(graph.nodes.find((n) => n.id === goal.id)!.week_hours).toBe(0.5);
    expect((await lastTouched(sql, graph, [goal.id], at(12))).get(goal.id)).toBe(at(9, 30).toISOString());

    await sql`INSERT INTO commitment (id, kind, intent_id, t, via) VALUES (gen_random_uuid(), 'habit_completion', ${habit.id}, ${at(11)}, 'ui')`;
    graph = await getGraph(sql, at(12));
    expect(graph.nodes.find((n) => n.id === goal.id)!.week_hours).toBe(0.5);
    expect((await lastTouched(sql, graph, [goal.id], at(12))).get(goal.id)).toBe(at(11).toISOString());

    await sql`INSERT INTO commitment (id, kind, intent_id, t, value, via) VALUES (gen_random_uuid(), 'metric_value', ${metric.id}, ${at(11, 45)}, 72, 'ui')`;
    graph = await getGraph(sql, at(12));
    expect(graph.nodes.find((n) => n.id === goal.id)!.week_hours).toBe(0.5);
    expect((await lastTouched(sql, graph, [goal.id], at(12))).get(goal.id)).toBe(at(11, 45).toISOString());
  });

  it("a 60-second timer and a ten-second slice crossing the week boundary both stay positive while an empty week is zero", async () => {
    const shortGoal = await createIntent(sql, { type: "goal", title: "Short" }, ui);
    const edgeGoal = await createIntent(sql, { type: "goal", title: "Edge" }, ui);
    const emptyGoal = await createIntent(sql, { type: "goal", title: "Empty" }, ui);

    await startManualBlock(sql, { intentId: shortGoal.id }, ui, at(10, 0));
    await stopRunningBlock(sql, ui, at(10, 1));
    // Window for Wed 2026-10-14 opens at 00:00 Thu 2026-10-08 PDT (07:00 UTC).
    const winStart = at(0, 0, 8);
    await sql`INSERT INTO commitment (id, kind, intent_id, t, t_end, via)
      VALUES (gen_random_uuid(), 'time_spent', ${edgeGoal.id}, ${new Date(winStart.getTime() - 50_000)}, ${new Date(winStart.getTime() + 10_000)}, 'ui')`;

    const graph = await getGraph(sql, at(12));
    expect(graph.nodes.find((n) => n.id === shortGoal.id)!.week_hours).toBeGreaterThan(0);
    expect(graph.nodes.find((n) => n.id === edgeGoal.id)!.week_hours).toBeGreaterThan(0);
    expect(graph.nodes.find((n) => n.id === emptyGoal.id)!.week_hours).toBe(0);
  });
});

dbDescribe("habits on Today", () => {
  it("show what the phone sensed this week, with no check-in written", async () => {
    await createIntent(sql, { type: "habit", title: "Walk or work out", frequency: 2, frequencyHorizon: "week" }, ui);
    await createIntent(sql, { type: "habit", title: "Call home", frequency: 1, frequencyHorizon: "week" }, ui);
    await createIntent(sql, { type: "habit", title: "Message a friend", frequency: 1, frequencyHorizon: "week" }, ui);
    const pt = await createIntent(sql, { type: "habit", title: "PT exercises", frequency: 5, frequencyHorizon: "week" }, ui);

    // Steps: one row a day, re-sent as the count grows; an older week's count is outside the window.
    await obs(at(0), { kind: "steps", count: 4210, date: "2026-10-14" }, "4210 steps", at(24));
    await obs(at(0, 0, 12), { kind: "steps", count: 6000, date: "2026-10-12" }, "6000 steps", at(24, 0, 12));
    await obs(at(0, 0, 2), { kind: "steps", count: 9999, date: "2026-10-02" }, "9999 steps", at(24, 0, 2));
    await obs(at(18, 0, 13), { kind: "exercise", exercise_type: 79 }, null, at(19, 0, 13));
    // Calls: one that connected, one missed.
    await obs(at(19, 0, 13), { kind: "call", direction: "out", phone: "+14155550100", name: "Amma", duration_s: 2520 }, "Amma");
    await obs(at(20, 0, 13), { kind: "call", direction: "missed", phone: "+14155550101", name: "Unknown", duration_s: 0 }, "Unknown");
    // Messages: two sent to one friend, one received, one sent to a group.
    await obs(at(9, 0, 13), { kind: "whatsapp", direction: "out", phone: "+14155550102", group: false, chat_name: "Neha", text: "hi" }, "Neha");
    await obs(at(9, 5, 13), { kind: "sms", direction: "out", phone: "+14155550102", text: "also" }, "+14155550102");
    await obs(at(9, 6, 13), { kind: "whatsapp", direction: "in", phone: "+14155550102", group: false, chat_name: "Neha", text: "hey" }, "Neha");
    await obs(at(9, 7, 13), { kind: "whatsapp", direction: "out", phone: "+14155550103", group: true, chat_name: "Wedding planning", text: "ok" }, "Wedding planning");

    const rows = await habitRows(sql, at(12));
    const line = (title: string) => rows.find((r) => r.title === title)!;
    expect(line("Walk or work out").evidence).toEqual({ kind: "movement", line: "4,210 steps today · 10,210 steps in 7 days (2 days reported) · 1 workout in the last 7 days", seen: true });
    expect(line("Call home").evidence).toEqual({ kind: "calls", line: "1 call in the last 7 days · Amma 42m Tue", seen: true });
    expect(line("Message a friend").evidence).toMatchObject({ kind: "messages", seen: true });
    expect(line("Message a friend").evidence!.line).toMatch(/^2 messages sent to 1 person in the last 7 days · /);
    expect(line("PT exercises")).toMatchObject({ evidence: null, logged: 0, frequency: 5 });
    // Sensing wrote nothing: a habit is logged only when someone logs it.
    expect((await sql`SELECT 1 FROM commitment WHERE kind = 'habit_completion'`).length).toBe(0);
    await commitHabit(sql, pt.id, ui);
    expect((await habitRows(sql, new Date())).find((r) => r.id === pt.id)!.logged).toBe(1);

    const today = await getToday(sql, "2026-10-14", at(12));
    expect(today.habits.map((h) => h.title)).toEqual(["Call home", "Message a friend", "PT exercises", "Walk or work out"]);
    expect(renderToday(today)).toContain("- Call home: 1 call in the last 7 days · Amma 42m Tue (id ");
    // Another day's page is about that day; the week's habits are on today's.
    expect((await getToday(sql, "2026-10-13", at(12))).habits).toEqual([]);
  });

  it("shares log counts across Goals and Today, including paused rows only on Goals", async () => {
    const h = await createIntent(sql, { type: "habit", title: "Call home", frequency: 1 }, ui);
    for (const t of [at(23, 59, 7), at(0, 0, 8), at(23, 59, 13), at(0), at(12), at(12, 1)]) {
      await sql`INSERT INTO commitment (id, kind, intent_id, t) VALUES (gen_random_uuid(), 'habit_completion', ${h.id}, ${t})`;
    }
    const counts = { id: h.id, logged_today: 2, logged: 4 };
    expect(await habitRows(sql, at(12))).toMatchObject([{ ...counts, evidence: { seen: false, line: "No calls reported" } }]);
    await sql`UPDATE intent SET status = 'paused' WHERE id = ${h.id}`;
    expect(await habitRows(sql, at(12))).toEqual([]);
    expect(await habitLogRows(sql, at(12), "unarchived")).toMatchObject([counts]);
  });

  it("a sensor that went quiet says when it last reported", async () => {
    await createIntent(sql, { type: "habit", title: "Walk or work out" }, ui);
    await createIntent(sql, { type: "habit", title: "Call home" }, ui);
    await obs(at(0, 0, 2), { kind: "steps", count: 9999, date: "2026-10-02" }, "9999 steps", at(24, 0, 2));
    const rows = await habitRows(sql, at(12));
    expect(rows.find((r) => r.title === "Walk or work out")!.evidence).toEqual({ kind: "movement", line: "No steps reported in the last 7 days. The last count came on 2 Oct.", seen: false });
    expect(rows.find((r) => r.title === "Call home")!.evidence).toEqual({ kind: "calls", line: "No calls reported", seen: false });
  });

  it("counts distinct unmapped WhatsApp @lid direct chats separately while still deduplicating known recipients", async () => {
    await createIntent(sql, { type: "habit", title: "Message a friend" }, ui);
    await obs(at(9, 0, 13), { kind: "whatsapp", direction: "out", chat: "111111@lid", group: false, chat_name: null, phone: null, text: "first" }, null);
    await obs(at(9, 5, 13), { kind: "whatsapp", direction: "out", chat: "222222@lid", group: false, chat_name: null, phone: null, text: "second" }, null);
    const onlyUnnamed = await habitRows(sql, at(12));
    expect(onlyUnnamed[0]!.evidence).toEqual({ kind: "messages", line: "2 messages sent to 2 chats in the last 7 days", seen: true });

    // Known recipient across SMS + WhatsApp still counts as one alongside the two unnamed chats.
    await obs(at(10, 0, 13), { kind: "whatsapp", direction: "out", chat: "14155550102@s.whatsapp.net", phone: "+14155550102", group: false, chat_name: "Neha", text: "hi" }, "Neha");
    await obs(at(10, 5, 13), { kind: "sms", direction: "out", phone: "+14155550102", text: "also" }, "+14155550102");
    const mixed = await habitRows(sql, at(12));
    expect(mixed[0]!.evidence).toEqual({ kind: "messages", line: "4 messages sent to 3 chats in the last 7 days · Neha and 2 unnamed", seen: true });
  });
});
