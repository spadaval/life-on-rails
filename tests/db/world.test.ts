import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { Refused } from "../../src/server/errors.js";
import { getGraph, getIntentDetail, taskContextMarkdown } from "../../src/server/graph.js";
import {
  archiveIntent, assignTask, commitHabit, commitMetric, completeTask, createIntent, flagTask, linkIntents, needsOwner,
  reopenTask, resetVisibility, undoCommitment, deleteIntent, unflagTask, updateIntent, wakeSnoozed,
} from "../../src/server/intents.js";
import { getContext } from "../../src/server/memory/context.js";
import { createPage } from "../../src/server/memory/pages.js";
import "../../src/server/memory/worldSections.js";
import { recategorizeBlock, startManualBlock, stopRunningBlock } from "../../src/server/attribution/blocks.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const agent = { via: "agent" as const, sourceRef: "thread-9" };

const api = (method: string, path: string, body?: unknown) =>
  handleApi(
    new Request(`http://127.0.0.1:3847/api/v1${path}`, {
      method,
      headers: { authorization: "Bearer test-agent-token-000", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

dbDescribe("intents", () => {
  it("creates, links to a parent, edits, and archives; system intents are protected", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Ship LoR", weight: 3, weeklyHourTarget: 10 }, ui);
    const task = await createIntent(sql, { type: "task", title: "Write the fill sync", parentId: goal.id }, agent);
    expect(task).toMatchObject({ via: "agent", source_ref: "thread-9", status: "active", assignee: "owner" });
    const graph = await getGraph(sql);
    expect(graph.nodes.find((n) => n.id === task.id)!.parents.map((p) => p.title)).toEqual(["Ship LoR"]);
    expect(graph.nodes.find((n) => n.id === goal.id)!.children).toBe(1);
    expect(graph.nodes.some((n) => n.system)).toBe(false);

    const edited = await updateIntent(sql, goal.id, { title: "Ship Life on Rails", weeklyHourTarget: null });
    expect(edited).toMatchObject({ title: "Ship Life on Rails", weekly_hour_target: null, weight: 3 });

    const [meetings] = await sql<{ id: string }[]>`SELECT id FROM intent WHERE system AND title = 'Meetings'`;
    await expect(archiveIntent(sql, meetings!.id)).rejects.toBeInstanceOf(Refused);
    await archiveIntent(sql, goal.id);
    expect((await getGraph(sql)).nodes.map((n) => n.title)).toEqual(["Write the fill sync"]);
  });

  it("a waiting task records who it waits on and since when", async () => {
    const [who] = await sql<{ id: string }[]>`INSERT INTO entity (id, kind, name) VALUES (gen_random_uuid(), 'org', 'Acme') RETURNING id`;
    const task = await createIntent(sql, { type: "task", title: "Refund from Acme", waitingOnEntityId: who!.id }, agent);
    expect(task).toMatchObject({ status: "waiting", waiting_on: "Acme" });
    expect(task.waiting_since).not.toBeNull();
    const back = await updateIntent(sql, task.id, { status: "active" });
    expect(back.waiting_since).toBeNull();
  });

  it("delegated work is a task: assign, complete with a memo, read the outcome", async () => {
    const task = await createIntent(sql, { type: "task", title: "Book the dentist" }, ui);
    const assigned = await assignTask(sql, task.id, "agent", "worker-thread-1");
    expect(assigned).toMatchObject({ assignee: "agent", thread_ref: "worker-thread-1" });

    const ctx = await getContext(sql);
    expect(ctx.markdown).toContain("Tasks with the agent");
    expect(ctx.markdown).toContain("Book the dentist");

    await completeTask(sql, task.id, { memo: "Booked for 3 Nov at 2pm", via: "agent", sourceRef: "worker-thread-1" });
    const detail = await getIntentDetail(sql, task.id);
    expect(detail.intent.status).toBe("done");
    expect(detail.outcome).toMatchObject({ memo: "Booked for 3 Nov at 2pm", via: "agent", source_ref: "worker-thread-1" });
    expect((await getContext(sql)).markdown).not.toContain("Tasks with the agent");

    await reopenTask(sql, task.id);
    expect((await getIntentDetail(sql, task.id)).outcome).toBeNull();
  });

  it("a task that once came from Google Tasks is an ordinary task: it can be completed, reopened and deleted here", async () => {
    await sql`INSERT INTO intent (id, type, title, google_task_id) VALUES (gen_random_uuid(), 'task', 'From Google', 'g-1')`;
    const [row] = await sql<{ id: string }[]>`SELECT id FROM intent WHERE google_task_id = 'g-1'`;
    expect((await completeTask(sql, row!.id, ui)).status).toBe("done");
    expect((await reopenTask(sql, row!.id)).status).toBe("active");
    expect(await deleteIntent(sql, row!.id)).toEqual({ removed: "deleted" });
  });

  it("delete is the same for anyone's intents: gone, or archived with history", async () => {
    const mine = await createIntent(sql, { type: "task", title: "Mine", assignee: "agent" }, ui);
    expect(mine.assignee).toBe("agent");
    expect(await deleteIntent(sql, mine.id)).toEqual({ removed: "deleted" });
    const done = await createIntent(sql, { type: "task", title: "Done once" }, ui);
    await completeTask(sql, done.id, ui);
    expect(await deleteIntent(sql, done.id)).toEqual({ removed: "archived" });
  });

  it("Later can carry a date it comes back on, and leaving Later clears it", async () => {
    const t = await createIntent(sql, { type: "task", title: "Not now" }, ui);
    const monday = new Date(Date.now() - 60_000);
    expect((await updateIntent(sql, t.id, { status: "later", snoozedUntil: monday })).snoozed_until).toBe(monday.toISOString());
    expect((await updateIntent(sql, t.id, { title: "Not now, really" })).snoozed_until).toBe(monday.toISOString());
    expect(await wakeSnoozed(sql)).toBe(1);
    expect((await updateIntent(sql, t.id, { status: "later", snoozedUntil: monday })).status).toBe("later");
    expect((await updateIntent(sql, t.id, { status: "active" })).snoozed_until).toBeNull();
  });

  it("undo removes what the agent wrote: an intent with no history is deleted, a done mark is reversed", async () => {
    const stray = await createIntent(sql, { type: "task", title: "Agent's idea" }, agent);
    expect(await deleteIntent(sql, stray.id)).toEqual({ removed: "deleted" });

    const used = await createIntent(sql, { type: "habit", title: "Stretch", frequency: 1 }, agent);
    const { id: cid } = await commitHabit(sql, used.id, agent);
    expect(await deleteIntent(sql, used.id)).toEqual({ removed: "archived" });

    const task = await createIntent(sql, { type: "task", title: "T" }, ui);
    await completeTask(sql, task.id, agent);
    const [done] = await sql<{ id: string }[]>`SELECT id FROM commitment WHERE kind = 'task_done'`;
    await undoCommitment(sql, done!.id);
    expect((await getIntentDetail(sql, task.id)).intent.status).toBe("active");
    await undoCommitment(sql, cid);
    const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM commitment`;
    expect(n!.n).toBe(0);
  });

  it("Reset Visibility hides overdue tasks and projects only, and deletes nothing", async () => {
    const past = new Date(Date.now() - 86_400_000);
    const overdueTask = await createIntent(sql, { type: "task", title: "Overdue task", dueAt: past }, ui);
    const overdueProject = await createIntent(sql, { type: "project", title: "Overdue project", dueAt: past }, ui);
    const goal = await createIntent(sql, { type: "goal", title: "Overdue goal", dueAt: past }, ui);
    const fresh = await createIntent(sql, { type: "task", title: "Not due" }, ui);
    const picked = await createIntent(sql, { type: "task", title: "Picked by hand" }, ui);
    expect(await resetVisibility(sql, { alsoTaskIds: [picked.id] })).toEqual({ moved: 3 });
    const status = async (id: string) => (await getIntentDetail(sql, id)).intent.status;
    expect([await status(overdueTask.id), await status(overdueProject.id), await status(picked.id)]).toEqual(["later", "later", "later"]);
    expect([await status(goal.id), await status(fresh.id)]).toEqual(["active", "active"]);
  });
});

dbDescribe("hours this week", () => {
  const H = 3600_000;
  const timer = async (intentId: string, start: Date, hours: number) => {
    await startManualBlock(sql, { intentId }, ui, start);
    await stopRunningBlock(sql, ui, new Date(start.getTime() + hours * H));
  };

  it("counts committed time only, on the intent and on everything it counts toward, with no snapshot written", async () => {
    const now = new Date("2026-10-14T20:00:00Z"); // 13:00 Wed in Los Angeles
    const goal = await createIntent(sql, { type: "goal", title: "Health", weight: 2, weeklyHourTarget: 5 }, ui);
    const project = await createIntent(sql, { type: "project", title: "Half marathon", parentId: goal.id }, ui);
    const other = await createIntent(sql, { type: "goal", title: "Reading" }, ui);
    const done = await createIntent(sql, { type: "task", title: "Buy shoes", parentId: project.id }, ui);
    await createIntent(sql, { type: "task", title: "Pick a race", parentId: project.id }, ui);
    await completeTask(sql, done.id, ui);

    const hours = async () => {
      const { nodes } = await getGraph(sql, now);
      return Object.fromEntries(nodes.filter((n) => n.type !== "task").map((n) => [n.title, n.week_hours]));
    };
    expect(await hours()).toEqual({ Health: 0, "Half marathon": 0, Reading: 0 });

    await timer(project.id, new Date("2026-10-13T16:00:00Z"), 1.5); // yesterday: stopped, so counted
    await timer(goal.id, new Date("2026-10-12T16:00:00Z"), 1);
    await timer(project.id, new Date("2026-10-01T16:00:00Z"), 4); // two weeks ago: outside the week
    expect(await hours()).toEqual({ Health: 2.5, "Half marathon": 1.5, Reading: 0 });

    // An uncommitted block counts for nothing, whatever its label; labelling it counts it.
    const [block] = await sql<{ id: string }[]>`
      INSERT INTO time_block (id, t_start, t_end, origin, intent_id) VALUES (gen_random_uuid(), ${new Date("2026-10-14T15:00:00Z")}, ${new Date("2026-10-14T16:00:00Z")}, 'auto_activity', ${other.id}) RETURNING id`;
    expect((await hours()).Reading).toBe(0);
    await recategorizeBlock(sql, block!.id, other.id, ui, {}, now);
    expect((await hours()).Reading).toBe(1);

    const node = (await getGraph(sql, now)).nodes.find((n) => n.id === project.id)!;
    expect(node).toMatchObject({ tasks_done: 1, tasks_total: 2 });
    expect(node).not.toHaveProperty("score");
    expect(node).not.toHaveProperty("starving");
    const context = (await getContext(sql)).markdown;
    expect(context).not.toMatch(/Starving|Pending proposals/);
    const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM score_snapshot`;
    expect(n!.n).toBe(0);
  });
});

dbDescribe("world model over the API", () => {
  it("creates a task under a parent, assigns it, closes it with a memo, and reads the graph", async () => {
    const goal = await createIntent(sql, { type: "goal", title: "Home", weeklyHourTarget: 2 }, ui);
    const created = await api("POST", "/intents", { type: "task", title: "Fix the gate", parent_id: goal.id, assignee: "agent", thread: "main-1" });
    expect(created.status).toBe(200);
    const task = (await created.json()) as { id: string; via: string; assignee: string; thread_ref: string };
    expect(task).toMatchObject({ via: "agent", assignee: "agent", thread_ref: "main-1" });

    await createPage(sql, { slug: "goals/home", title: "Home", body: "The gate latch is a Yardlock.\n", intentId: goal.id, via: "ui" });
    const ctx = (await (await api("GET", `/context?task=${task.id}`)).json()) as { markdown: string };
    expect(ctx.markdown).toContain("Your task: Fix the gate");
    expect(ctx.markdown).toContain("The one rule");
    expect(ctx.markdown).toContain("Yardlock");
    expect(await taskContextMarkdown(sql, task.id)).toBe(ctx.markdown);

    expect((await api("POST", `/intents/${task.id}/done`, { memo: "Replaced the latch", thread: "worker-2" })).status).toBe(200);
    const detail = (await (await api("GET", `/intents/${task.id}`)).json()) as { outcome: { memo: string; source_ref: string } };
    expect(detail.outcome).toMatchObject({ memo: "Replaced the latch", source_ref: "worker-2" });

    expect((await api("GET", `/intents/${goal.id}/score`)).status).toBe(404);

    const graph = (await (await api("GET", "/graph")).json()) as { results: unknown[]; markdown: string };
    expect(graph.results).toHaveLength(2);
    expect(graph.markdown).toContain("## Goals");
    expect(graph.markdown).toContain("Home — 0/2h this week");
    expect(graph.markdown).not.toMatch(/starving|%/);
    expect((await api("GET", "/graph?waiting=1").then((r) => r.json())) as { results: unknown[] }).toMatchObject({ results: [] });
  });
});

dbDescribe("needs you", () => {
  it("a flagged task shows in the digest, and leaves the list when done or seen", async () => {
    const res = await api("POST", "/intents", { type: "task", title: "Reply to Priya about Friday", flag: "She needs a yes or no by Thursday", thread: "claude:run-1" });
    expect(res.status).toBe(200);
    const task = (await res.json()) as { id: string; flagged_at: string | null; flag_note: string };
    expect(task.flag_note).toBe("She needs a yes or no by Thursday");

    expect((await getContext(sql)).markdown).toContain("Reply to Priya about Friday: She needs a yes or no by Thursday");
    await unflagTask(sql, task.id);
    expect(await needsOwner(sql)).toEqual([]);

    const other = await createIntent(sql, { type: "task", title: "Sign the lease" }, agent);
    await flagTask(sql, other.id, "Due Monday");
    await completeTask(sql, other.id, ui);
    expect(await needsOwner(sql)).toEqual([]);

    const goal = await createIntent(sql, { type: "goal", title: "A goal" }, ui);
    expect((await api("POST", `/intents/${goal.id}/flag`, { note: "x", thread: "t" })).status).toBe(400);
  });
});
