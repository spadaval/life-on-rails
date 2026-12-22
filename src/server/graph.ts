// Read side of the world model: every intent with its committed hours this
// week, its parents, and the flags Today and the agent care about.
import { pageOmitted, pageOmissionGroups, withSubjectRead } from "./memory/client.js";
import type { Tx } from "../db/client.js";
import { type Ymd, localDayBounds, localYmd } from "../shared/localTime.js";
import { env } from "./env.js";
import { NotFound, Refused } from "./errors.js";
import { type IntentView, type LinkView, getIntent, listIntents, listLinks, taskOutcome } from "./intents.js";
import { descendantSet, weekHours } from "./hours.js";
import { clockNow } from "./clock.js";

export interface GraphNode extends IntentView {
  /** Hours committed to it, and to everything that counts toward it, in the last 7 local days. */
  week_hours: number;
  overdue: boolean;
  /** The due date as a local calendar date, for display and editing. */
  due_local: string | null;
  /** The local day it last changed (created, edited, done), for Manage tasks' "Last 7 days". */
  changed_local: string;
  /** Projects: how many of their tasks are done. */
  tasks_done: number;
  tasks_total: number;
  parents: { link_id: string; id: string; title: string; kind: string; via: string }[];
  children: number;
}

export interface Graph {
  nodes: GraphNode[];
  links: LinkView[];
}

export async function getGraph(db: Tx, now = clockNow()): Promise<Graph> {
  const [intents, links, hours] = await Promise.all([listIntents(db), listLinks(db), weekHours(db, now)]);
  const byId = new Map(intents.map((i) => [i.id, i]));
  const nodes = intents
    .filter((i) => !i.system)
    .map((i): GraphNode => {
      // A project's tasks: the tasks that count toward it and are not archived.
      const tasks = i.type === "project"
        ? links.filter((l) => l.to_id === i.id && l.kind === "measures" && byId.get(l.from_id)?.type === "task").map((l) => byId.get(l.from_id)!)
        : [];
      return {
        ...i,
        week_hours: hours.get(i.id) ?? 0,
        overdue: i.due_at !== null && new Date(i.due_at).getTime() < now.getTime() && i.status !== "done",
        due_local: i.due_at ? localYmd(env.LOR_TZ, new Date(i.due_at)) : null,
        changed_local: localYmd(env.LOR_TZ, new Date(i.updated_at)),
        tasks_done: tasks.filter((t) => t.status === "done").length,
        tasks_total: tasks.length,
        parents: links
          .filter((l) => l.from_id === i.id && byId.has(l.to_id))
          .map((l) => ({ link_id: l.id, id: l.to_id, title: byId.get(l.to_id)!.title, kind: l.kind, via: l.via })),
        children: links.filter((l) => l.to_id === i.id && l.kind === "measures" && byId.has(l.from_id)).length,
      };
    });
  return { nodes, links };
}

/**
 * When each of the given intents was last touched: the latest commitment (committed time, finished task,
 * logged habit, or metric entry) on it or on anything that counts toward it. An intent nothing was recorded
 * for is left out.
 */
export async function lastTouched(db: Tx, graph: Graph, ids: string[], now = clockNow()): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await db<{ intent_id: string; t: Date }[]>`
    SELECT intent_id, max(coalesce(t_end, t)) AS t FROM commitment
    WHERE kind IN ('time_spent', 'task_done', 'habit_completion', 'metric_value') AND coalesce(t_end, t) <= ${now} GROUP BY intent_id`;
  const at = new Map(rows.map((r) => [r.intent_id, r.t.toISOString()]));
  const edges = graph.links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind }));
  for (const id of ids) {
    let last: string | null = null;
    for (const d of descendantSet(id, edges)) {
      const t = at.get(d);
      if (t && (!last || t > last)) last = t;
    }
    if (last) out.set(id, last);
  }
  return out;
}

// ---- project cards ----

/**
 * What a project's card on Goals says, besides its hours: the outcome, the last concrete change and the
 * one next step. The two sentences on the intent (`last_change_summary`, `next_step_summary`) win when
 * someone wrote them; otherwise they are read from the tasks and the committed time. There is no
 * completion ratio: a project that grows a task has not gone backwards.
 */
export interface ProjectCard {
  /** Slug of the page about the project, and its first paragraph: the outcome. */
  page: string | null;
  outcome: string | null;
  /** `summary`: written on the intent. `task`: the task finished last. `time`: the last committed time. */
  last_change: { text: string; at: string; from: "summary" | "task" | "time" } | null;
  /** `summary`: written on the intent. `task`: the first of `tasks`. */
  next_step: { text: string; from: "summary" | "task"; task_id: string | null } | null;
  /** Ids of the open tasks under it at any depth, the one to do next first. */
  tasks: string[];
}

/** A page's first paragraph as one plain line: headings skipped, list marks and wiki or markdown link syntax dropped. */
export function firstParagraph(body: string, max = 320): string | null {
  for (const block of body.replace(/\r/g, "").split(/\n\s*\n/)) {
    const text = block
      .split("\n")
      .filter((l) => l.trim() && !/^\s*(#{1,6}\s|---+\s*$|```)/.test(l))
      .map((l) => l.trim().replace(/^([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, ""))
      .join(" ")
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]]+)\]\]/g, (_, slug: string) => slug.split("/").pop()!.replace(/-/g, " "))
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|`)/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }
  return null;
}

/**
 * Open tasks in the order to do them: something to act on before something waiting, the owner's before
 * the agent's, flagged first, then by due date with undated last, then the oldest.
 */
export function nextActionOrder(a: GraphNode, b: GraphNode): number {
  const rank = (n: GraphNode) => (n.status === "waiting" ? 4 : 0) + (n.assignee === "agent" ? 2 : 0) + (n.flagged_at ? 0 : 1);
  return rank(a) - rank(b) || (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") || a.created_at.localeCompare(b.created_at);
}

const spent = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
};

/** A card for every project in the graph, by id. */
export async function getProjectCards(db: Tx, graph: Graph, now = clockNow()): Promise<Record<string, ProjectCard>> {
  return withSubjectRead(db, tx => projectCards(tx, graph, now));
}

async function projectCards(db: Tx, graph: Graph, now: Date) {
  const projects = graph.nodes.filter((n) => n.type === "project");
  if (projects.length === 0) return {};
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = graph.links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind }));
  const [pages, done, time] = await Promise.all([
    db<{ intent_id: string; slug: string; body: string }[]>`SELECT intent_id, slug, body FROM page WHERE intent_id = ANY(${projects.map((p) => p.id)}::uuid[])`,
    db<{ intent_id: string; t: Date }[]>`SELECT intent_id, max(t) AS t FROM commitment WHERE kind = 'task_done' AND t <= ${now} GROUP BY intent_id`,
    db<{ intent_id: string; t: Date; t_end: Date; title: string | null }[]>`
      SELECT DISTINCT ON (c.intent_id) c.intent_id, c.t, c.t_end, b.title
      FROM commitment c LEFT JOIN time_block b ON b.id = c.time_block_id
      WHERE c.kind = 'time_spent' AND c.t_end IS NOT NULL AND c.t_end <= ${now}
      ORDER BY c.intent_id, c.t_end DESC`,
  ]);
  const pageOf = new Map(pages.filter(p => !pageOmitted(db, p.slug)).map(p => [p.intent_id, p]));
  const doneAt = new Map(done.map((d) => [d.intent_id, d.t]));
  const timeOf = new Map(time.map((t) => [t.intent_id, t]));

  const out: Record<string, ProjectCard> = {};
  for (const p of projects) {
    const under = [...descendantSet(p.id, edges)].map((id) => byId.get(id)).filter((n): n is GraphNode => n !== undefined);
    const tasks = under.filter((n) => n.type === "task" && (n.status === "active" || n.status === "waiting")).sort(nextActionOrder);

    let last: ProjectCard["last_change"] = null;
    if (p.last_change_summary) {
      last = { text: p.last_change_summary, at: p.last_change_at ?? p.updated_at, from: "summary" };
    } else {
      for (const n of under) {
        const at = n.type === "task" && n.status === "done" ? doneAt.get(n.id) : undefined;
        if (at && (!last || at.toISOString() > last.at)) last = { text: `Done: ${n.title}`, at: at.toISOString(), from: "task" };
      }
      for (const n of under) {
        const t = timeOf.get(n.id);
        if (!t || (last && t.t_end.toISOString() <= last.at)) continue;
        const on = t.title?.trim() || (n.id === p.id ? null : n.title);
        last = { text: `Worked ${spent(t.t_end.getTime() - t.t.getTime())}${on ? ` on ${on}` : ""}`, at: t.t_end.toISOString(), from: "time" };
      }
    }

    const page = pageOf.get(p.id);
    const firstActive = tasks.find((t) => t.status === "active") ?? null;
    out[p.id] = {
      page: page?.slug ?? null,
      outcome: page ? firstParagraph(page.body) : null,
      last_change: last,
      next_step: p.next_step_summary
        ? { text: p.next_step_summary, from: "summary", task_id: null }
        : firstActive
          ? { text: firstActive.title, from: "task", task_id: firstActive.id }
          : null,
      tasks: tasks.map((t) => t.id),
    };
  }
  return out;
}

/** A task as the dashboard's Today and the phone's Tasks list it. */
export interface TaskRow {
  id: string;
  title: string;
  /** Local calendar date. */
  due: string | null;
  overdue: boolean;
  /** Who a waiting task waits on ("someone" when nobody is named); null when not waiting. */
  waiting_on: string | null;
  /** The first project or goal it serves. */
  parent: string | null;
  flagged: boolean;
  /** Currently assigned to the agent, regardless of who created it. */
  agent: boolean;
}

export function taskRow(n: GraphNode): TaskRow {
  return {
    id: n.id, title: n.title, due: n.due_local, overdue: n.overdue, waiting_on: n.status === "waiting" ? (n.waiting_on ?? "someone") : null,
    parent: n.parents[0]?.title ?? null, flagged: n.flagged_at !== null, agent: n.assignee === "agent",
  };
}

/** Use the same order on My Day and the dashboard. */
export function activeGoals(nodes: GraphNode[]): GraphNode[] {
  return nodes.filter((n) => n.type === "goal" && n.status === "active")
    .sort((a, b) => (b.weekly_hour_target ?? 0) - (a.weekly_hour_target ?? 0) || a.title.localeCompare(b.title));
}

/** The open tasks (active or waiting), by due date with undated ones last, then by title: Today's Due soon and the phone's Tasks. */
export function openTasks(nodes: GraphNode[]): TaskRow[] {
  return nodes
    .filter((n) => n.type === "task" && (n.status === "active" || n.status === "waiting"))
    .sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") || a.title.localeCompare(b.title))
    .map(taskRow);
}

/** The tasks marked done on a local day (done, with a `task_done` commitment that day): Today's Due soon draws them struck through. */
export async function doneTodayTasks(db: Tx, nodes: GraphNode[], date: Ymd): Promise<TaskRow[]> {
  const { start, end } = localDayBounds(env.LOR_TZ, date);
  const done = new Set(
    (await db<{ intent_id: string }[]>`SELECT intent_id FROM commitment WHERE kind = 'task_done' AND t >= ${start} AND t < ${end}`).map((r) => r.intent_id),
  );
  return nodes.filter((n) => n.type === "task" && n.status === "done" && done.has(n.id)).map(taskRow);
}

/** Hours this week as a fact, against the target when there is one. Nothing says how the owner should feel about it. */
export function weekLine(n: GraphNode): string {
  const rounded = Math.round(n.week_hours * 100) / 100;
  const h = n.week_hours > 0 ? (rounded > 0 ? String(rounded) : "<0.01") : "0";
  return n.weekly_hour_target ? `${h}/${n.weekly_hour_target}h this week` : `${h}h this week`;
}

export function taskLine(n: GraphNode): string {
  const bits = [n.title];
  if (n.due_local) bits.push(`due ${n.due_local}`);
  if (n.status === "waiting") bits.push(`waiting on ${n.waiting_on ?? "someone"} since ${n.waiting_since?.slice(0, 10) ?? "?"}`);
  if (n.parents.length) bits.push(`for ${n.parents.map((p) => p.title).join(", ")}`);
  if (n.assignee === "agent") bits.push("with the agent");
  return `${bits.join(" · ")} (id ${n.id})`;
}

/** `categories`: the system intents time can be labelled with that are not goals (Work, Sleep, Leisure, Admin and the two defaults). */
export function renderGraph(nodes: GraphNode[], cards: Record<string, ProjectCard> = {}, categories: { id: string; title: string }[] = []): string {
  const out: string[] = [];
  const section = (title: string, type: string, line: (n: GraphNode) => string) => {
    const rows = nodes.filter((n) => n.type === type && n.status !== "done");
    if (rows.length === 0) return;
    out.push(`## ${title}`, "");
    for (const n of rows) out.push(`- ${line(n)}`);
    out.push("");
  };
  section("Goals", "goal", (n) => `${n.title} — ${weekLine(n)} (id ${n.id})`);
  // Under each project, its card's two lines, saying when they are read from tasks or time, not written.
  const cardLines = (n: GraphNode) => {
    const c = cards[n.id];
    const from = { summary: "", task: " (from a finished task)", time: " (from tracked time)" };
    return [
      c?.last_change ? `\n  - last change: ${c.last_change.text}${from[c.last_change.from]}, ${c.last_change.at.slice(0, 10)}` : "",
      c?.next_step ? `\n  - next step: ${c.next_step.text}${c.next_step.from === "task" ? " (its first open task)" : ""}` : "",
    ].join("");
  };
  section("Projects", "project", (n) =>
    `${n.title} — ${weekLine(n)}${n.tasks_total ? `, ${n.tasks_done}/${n.tasks_total} tasks done` : ""}${n.parents.length ? ` · for ${n.parents.map((p) => p.title).join(", ")}` : ""} (id ${n.id})${cardLines(n)}`);
  section("Habits", "habit", (n) => `${n.title} (id ${n.id})`);
  section("Metrics", "metric", (n) => `${n.title} (id ${n.id})`);
  section("Tasks", "task", taskLine);
  if (categories.length > 0) {
    out.push("## Not goals (label time with these when it served no goal)", "");
    for (const c of categories) out.push(`- ${c.title} (id ${c.id})`);
    out.push("");
  }
  return out.join("\n") || "Nothing in the graph yet.\n";
}

export interface IntentDetail {
  intent: IntentView;
  parents: { id: string; title: string; type: string; kind: string }[];
  children: { id: string; title: string; type: string; kind: string; status: string }[];
  /** Slug of the page about this intent, if one exists. */
  page: string | null;
  /** For a finished task: what was recorded when it was closed. */
  outcome: { memo: string | null; at: string; via: string; source_ref: string | null } | null;
}

export async function getIntentDetail(db: Tx, id: string): Promise<IntentDetail> {
  return withSubjectRead(db, tx => intentDetail(tx, id));
}

async function intentDetail(db: Tx, id: string): Promise<IntentDetail> {
  const intent = await getIntent(db, id);
  const parents = await db<{ id: string; title: string; type: string; kind: string }[]>`
    SELECT i.id, i.title, i.type, l.kind FROM intent_link l JOIN intent i ON i.id = l.to_id WHERE l.from_id = ${id}`;
  const children = await db<{ id: string; title: string; type: string; kind: string; status: string }[]>`
    SELECT i.id, i.title, i.type, l.kind, i.status FROM intent_link l JOIN intent i ON i.id = l.from_id
    WHERE l.to_id = ${id} AND i.status <> 'archived' ORDER BY i.type, lower(i.title)`;
  const page = await db<{ slug: string }[]>`SELECT slug FROM page WHERE intent_id = ${id}`;
  return {
    intent,
    parents: parents.map((p) => ({ ...p })),
    children: children.map((c) => ({ ...c })),
    page: page.length === 1 && !pageOmitted(db, page[0]!.slug) ? page[0]!.slug : null,
    outcome: intent.type === "task" ? await taskOutcome(db, id) : null,
  };
}

/**
 * The digest for a worker doing one task: the task, what it serves, and the
 * pages for the projects and people it touches. Nothing about the rest of the day.
 */
export async function taskContextMarkdown(db: Tx, id: string): Promise<string> {
  return withSubjectRead(db, tx => taskContext(tx, id));
}

async function taskContext(db: Tx, id: string) {
  const unavailable = () => new Refused("topic-writer-unavailable",
    "Task context needs verified pages. Ask the operator to restore page storage before retrying.");
  if (pageOmissionGroups(db)?.uncertainSubjects || pageOmitted(db, "agent")) throw unavailable();
  const d = await intentDetail(db, id);
  if (d.intent.type !== "task") throw new NotFound(`${id} is a ${d.intent.type}, not a task`);
  const now = clockNow();
  const out: string[] = [`# Context for one task: ${localYmd(env.LOR_TZ, now)} (${env.LOR_TZ})`, ""];
  const agent = await db<{ body: string }[]>`SELECT body FROM page WHERE slug = 'agent'`;
  if (!agent[0]?.body.trim()) throw new Refused("topic-writer-unavailable",
    "Task context needs the agent page. Ask the operator to restore the standing role before retrying.");
  out.push("## Page: agent", "", agent[0].body.trim(), "");
  out.push(`## Your task: ${d.intent.title}`, "", `- id: ${d.intent.id}`, `- status: ${d.intent.status}, assigned to: ${d.intent.assignee}`);
  if (d.intent.due_at) out.push(`- due: ${d.intent.due_at}`);
  if (d.intent.waiting_on) out.push(`- waiting on: ${d.intent.waiting_on}`);
  if (d.intent.description) out.push("", d.intent.description.trim());
  if (d.parents.length) out.push("", "It serves: " + d.parents.map((p) => `${p.title} (${p.type}, id ${p.id})`).join("; "));
  if (d.children.length) out.push("", "Parts of it: " + d.children.map((c) => `${c.title} (${c.status}, id ${c.id})`).join("; "));
  out.push("", `Finish with: lor done ${d.intent.id} --memo "<what happened>"`, "");

  const related = [d.intent.id, ...d.parents.map((p) => p.id)];
  const pages = await db<{ slug: string; title: string; body: string }[]>`
    SELECT slug, title, body FROM page
    WHERE intent_id = ANY(${related}::uuid[])
       OR (${d.intent.waiting_on_entity_id}::uuid IS NOT NULL AND entity_id = ${d.intent.waiting_on_entity_id})`;
  if (pages.some(p => pageOmitted(db, p.slug))) throw unavailable();
  for (const p of pages) out.push(`## Page: ${p.slug}`, "", p.body.trim(), "");
  return out.join("\n");
}
