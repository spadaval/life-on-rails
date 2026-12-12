// Goals' Manage tasks (lor-uh4l): which tasks a view and its filters show, and in what order. Pure,
// so the rules are tested without a browser.
import { type Ymd, addDays } from "./localTime.js";

/** What a task row needs from the graph. */
export interface TaskLike {
  id: string;
  title: string;
  description: string | null;
  status: string;
  assignee: "owner" | "agent";
  due_local: string | null;
  waiting_on: string | null;
  flagged_at: string | null;
  via: string;
  created_at: string;
  updated_at: string;
  /** The local day of `updated_at` (creating a task sets it too). */
  changed_local: string;
  parents: { id: string; title: string; kind: string }[];
}

export const VIEWS = [
  { id: "open", label: "Open" },
  { id: "waiting", label: "Waiting" },
  { id: "agent", label: "With the agent" },
  { id: "later", label: "Later" },
  { id: "done", label: "Done" },
] as const;
export type View = (typeof VIEWS)[number]["id"];

export const DUE = [
  { id: "overdue", label: "Past due" },
  { id: "today", label: "Today" },
  { id: "week", label: "Next 7 days" },
  { id: "dated", label: "Has a date" },
  { id: "none", label: "No date" },
] as const;
export type DueFilter = (typeof DUE)[number]["id"];

/** Where a task came from: the owner (the dashboard or the phone), the agent, or LoR itself (mail, a seed, a sync). */
export const FROM = [
  { id: "you", label: "Added by you" },
  { id: "agent", label: "Added by the agent" },
  { id: "lor", label: "Added by LoR" },
] as const;
export type FromFilter = (typeof FROM)[number]["id"];

export interface Filters {
  view: View;
  /** An intent id: tasks counting toward it at any depth. */
  for?: string;
  due?: DueFilter;
  from?: FromFilter;
  /** Added or changed in the last seven days. */
  recent?: boolean;
  /** Words in the title, notes, what it counts toward or who it waits on. */
  q?: string;
}

export function inView(view: View, n: TaskLike): boolean {
  if (view === "open") return n.status === "active" && n.assignee !== "agent";
  if (view === "waiting") return n.status === "waiting" && n.assignee !== "agent";
  if (view === "agent") return (n.status === "active" || n.status === "waiting") && n.assignee === "agent";
  if (view === "later") return n.status === "later" || n.status === "paused";
  return n.status === "done";
}

export function dueMatches(f: DueFilter, due: string | null, today: Ymd): boolean {
  if (f === "none") return due === null;
  if (due === null) return false;
  if (f === "overdue") return due < today;
  if (f === "today") return due === today;
  if (f === "week") return due >= today && due <= addDays(today, 6);
  return true;
}

export function fromMatches(f: FromFilter, n: TaskLike): boolean {
  if (f === "agent") return n.via === "agent";
  if (f === "you") return n.via === "ui";
  return n.via !== "agent" && n.via !== "ui";
}

/** Added or changed on one of the last seven local days, today included. */
export const isRecent = (n: TaskLike, today: Ymd) => n.changed_local >= addDays(today, -6);

/**
 * Everything [n] counts toward, all the way up, so choosing a goal finds its projects' tasks.
 * Only `measures` links count; a task that blocks a project, or was derived from it, doesn't.
 */
export function countsToward<T extends Pick<TaskLike, "parents">>(n: T, byId: ReadonlyMap<string, T>): Set<string> {
  const seen = new Set<string>();
  const walk = (x: T) => {
    for (const p of x.parents) {
      if (p.kind !== "measures" || seen.has(p.id)) continue;
      seen.add(p.id);
      const up = byId.get(p.id);
      if (up) walk(up);
    }
  };
  walk(n);
  return seen;
}

/**
 * The tasks a view and its filters show, in order: Done and Recent newest change first, else by
 * due date (undated last), then title. [ancestors] gives everything a task counts toward, at any depth.
 */
export function filterTasks<T extends TaskLike>(tasks: readonly T[], f: Filters, today: Ymd, ancestors: (n: T) => Set<string>): T[] {
  const q = f.q?.trim().toLowerCase() ?? "";
  const shown = tasks.filter(
    (n) =>
      inView(f.view, n) &&
      (!f.for || ancestors(n).has(f.for)) &&
      (!f.due || dueMatches(f.due, n.due_local, today)) &&
      (!f.from || fromMatches(f.from, n)) &&
      (!f.recent || isRecent(n, today)) &&
      (!q || `${n.title} ${n.description ?? ""} ${n.parents.map((p) => p.title).join(" ")} ${n.waiting_on ?? ""}`.toLowerCase().includes(q)),
  );
  const newest = f.view === "done" || f.recent;
  return shown.sort((a, b) =>
    newest
      ? b.updated_at.localeCompare(a.updated_at)
      : (a.due_local ?? "9999").localeCompare(b.due_local ?? "9999") || a.title.localeCompare(b.title),
  );
}

/** "Today", "Tomorrow" and the coming Monday ("Next week"), for scheduling and deferring several at once. */
export function quickDates(today: Ymd): { label: string; ymd: Ymd }[] {
  return [
    { label: "Today", ymd: today },
    { label: "Tomorrow", ymd: addDays(today, 1) },
    { label: "Next week", ymd: addDays(today, ((8 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7) || 7) },
  ];
}
