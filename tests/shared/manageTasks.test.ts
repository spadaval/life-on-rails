import { describe, expect, it } from "vitest";
import { type TaskLike, countsToward, dueMatches, filterTasks, fromMatches, inView, quickDates } from "../../src/shared/manageTasks.js";

const today = "2026-12-12"; // a Saturday
const task = (o: Partial<TaskLike> & { id: string }): TaskLike => ({
  title: o.id, description: null, status: "active", assignee: "owner", due_local: null, waiting_on: null, flagged_at: null,
  via: "ui", created_at: "2026-11-01T10:00:00.000Z", updated_at: "2026-11-01T10:00:00.000Z", changed_local: "2026-11-01", parents: [], ...o,
});

describe("Manage tasks' views", () => {
  it("counts a task toward its goal through projects, by measures links only", () => {
    const goal = task({ id: "goal" });
    const project = task({ id: "project", parents: [{ id: "goal", title: "Goal", kind: "measures" }] });
    const step = task({ id: "step", parents: [{ id: "project", title: "Project", kind: "measures" }] });
    const blocker = task({ id: "blocker", parents: [{ id: "project", title: "Project", kind: "blocks" }] });
    const byId = new Map([goal, project, step, blocker].map((n) => [n.id, n]));
    expect([...countsToward(step, byId)]).toEqual(["project", "goal"]);
    expect([...countsToward(blocker, byId)]).toEqual([]);
  });

  it("splits tasks into open, waiting, the agent's, later and done", () => {
    expect(inView("open", task({ id: "a" }))).toBe(true);
    expect(inView("open", task({ id: "a", assignee: "agent" }))).toBe(false);
    expect(inView("waiting", task({ id: "a", status: "waiting" }))).toBe(true);
    expect(inView("agent", task({ id: "a", status: "waiting", assignee: "agent" }))).toBe(true);
    expect(inView("later", task({ id: "a", status: "paused" }))).toBe(true);
    expect(inView("done", task({ id: "a", status: "done" }))).toBe(true);
  });
});

describe("Manage tasks' filters", () => {
  it("reads due as past, today, the next seven days, dated or undated", () => {
    expect(dueMatches("overdue", "2026-12-11", today)).toBe(true);
    expect(dueMatches("today", today, today)).toBe(true);
    expect(dueMatches("week", "2026-12-18", today)).toBe(true);
    expect(dueMatches("week", "2026-12-19", today)).toBe(false);
    expect(dueMatches("none", null, today)).toBe(true);
    expect(dueMatches("dated", null, today)).toBe(false);
  });

  it("reads where a task came from", () => {
    expect(fromMatches("you", task({ id: "a", via: "ui" }))).toBe(true);
    expect(fromMatches("agent", task({ id: "a", via: "agent" }))).toBe(true);
    expect(fromMatches("lor", task({ id: "a", via: "google" }))).toBe(true);
    expect(fromMatches("lor", task({ id: "a", via: "ui" }))).toBe(false);
  });

  it("combines the view with every filter, and orders by due date, undated last", () => {
    const rows = [
      task({ id: "late", due_local: "2026-12-20" }),
      task({ id: "soon", due_local: "2026-12-13", parents: [{ id: "p", title: "Garden", kind: "measures" }] }),
      task({ id: "undated", title: "Water the garden" }),
      task({ id: "gone", status: "done" }),
    ];
    const none = () => new Set<string>();
    expect(filterTasks(rows, { view: "open" }, today, none).map((r) => r.id)).toEqual(["soon", "late", "undated"]);
    expect(filterTasks(rows, { view: "open", q: "garden" }, today, none).map((r) => r.id)).toEqual(["soon", "undated"]);
    expect(filterTasks(rows, { view: "open", due: "week" }, today, none).map((r) => r.id)).toEqual(["soon"]);
    expect(filterTasks(rows, { view: "open", for: "goal" }, today, (n) => new Set(n.id === "late" ? ["goal"] : [])).map((r) => r.id)).toEqual(["late"]);
    expect(filterTasks(rows, { view: "done" }, today, none).map((r) => r.id)).toEqual(["gone"]);
  });

  it("keeps what was added or changed in the last seven days, newest change first", () => {
    const rows = [
      task({ id: "old" }),
      task({ id: "changed", updated_at: "2026-12-10T09:00:00.000Z", changed_local: "2026-12-10" }),
      task({ id: "new", created_at: "2026-12-06T09:00:00.000Z", updated_at: "2026-12-06T09:00:00.000Z", changed_local: "2026-12-06" }),
      // 23:00 on 5 December in New York is already 6 December in UTC: the local day decides.
      task({ id: "eight days", updated_at: "2026-12-06T04:00:00.000Z", changed_local: "2026-12-05" }),
    ];
    expect(filterTasks(rows, { view: "open", recent: true }, today, () => new Set()).map((r) => r.id)).toEqual(["changed", "new"]);
  });
});

it("offers today, tomorrow and the coming Monday", () => {
  expect(quickDates(today)).toEqual([
    { label: "Today", ymd: "2026-12-12" },
    { label: "Tomorrow", ymd: "2026-12-13" },
    { label: "Next week", ymd: "2026-12-14" },
  ]);
});
