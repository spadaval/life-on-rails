// Four weeks of history for a goal, a project or a habit: what moved it and how often it happened.
//
// A "week" here is the same rolling window as the headline hours (`weekWindow`): today and the six local
// days before it. The three before it are the seven local days ending where the next one starts, so the four
// are comparable; only the current one is still running. Hours are merged intervals over the intent and
// everything that counts toward it, so two descendants holding the same minutes count once.
//
// A habit's history counts the owner's and the agent's logs (`habit_completion`) and nothing else. What a
// sensor saw is carried beside each day as words, and never logs a day, adds to a count or moves a target.
import type { Tx } from "../db/client.js";
import { type Ymd, addDays, localDayStart, localYmd } from "../shared/localTime.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";
import { BadInput } from "./errors.js";
import { type Graph, type GraphNode, type ProjectCard, getGraph, getProjectCards } from "./graph.js";
import { type EvidenceKind, evidenceKind, sensedByDay } from "./habitEvidence.js";
import { type Edge, type Span, descendantSet, mergedHours } from "./hours.js";
import type { EvidenceSource } from "./intents.js";

/** How many weeks of history. */
export const WEEKS = 4;

export interface Week {
  /** First and last local day, inclusive. */
  from: Ymd;
  to: Ymd;
  start: Date;
  /** Exclusive; now for the current week. */
  end: Date;
  current: boolean;
}

/** The four rolling weeks, oldest first: the last is `weekWindow`'s, up to now. */
export function historyWeeks(now: Date, tz = env.LOR_TZ, n = WEEKS): Week[] {
  const today = localYmd(tz, now);
  const out: Week[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const to = addDays(today, -7 * i);
    const from = addDays(to, -6);
    out.push({ from, to, start: localDayStart(tz, from), end: i === 0 ? now : localDayStart(tz, addDays(to, 1)), current: i === 0 });
  }
  return out;
}

/** Hours of the merged spans inside [start, end). */
export function hoursIn(spans: Span[], start: number, end: number): number {
  return mergedHours(spans.map((s) => ({ t: Math.max(s.t, start), tEnd: Math.min(s.tEnd, end) })));
}

export interface GoalWeek {
  from: Ymd;
  to: Ymd;
  current: boolean;
  hours: number;
}

export interface Contributor {
  id: string;
  title: string;
  type: GraphNode["type"];
  /** Over the four weeks, and in the current one. */
  hours: number;
  week_hours: number;
}

export interface Session {
  /** The time block, when the time has one. */
  block_id: string | null;
  intent_id: string;
  intent: string;
  /** What the block says it was, when it says more than the intent. */
  note: string | null;
  start: string;
  end: string;
  /** Local day it started, for the link to Time. */
  date: Ymd;
  /** The path that opens it in Time. */
  href: string;
  /** "12 Dec 10:40–10:58", in the owner's zone, so every screen draws the same words. */
  when: string;
}

export interface GoalHistory {
  kind: "goal";
  id: string;
  type: GraphNode["type"];
  title: string;
  target: number | null;
  weeks: GoalWeek[];
  /** Over the four weeks. */
  total_hours: number;
  /** The latest thing recorded on it or under it: time ended, a task done, a habit or metric logged. */
  last_progress: { what: string; on: string; on_id: string; at: string } | null;
  /** Tasks under it marked done in the four weeks, newest first. */
  completed: { id: string; title: string; at: string }[];
  /** The projects under it, at any depth, that got time in the four weeks, most first. */
  contributors: Contributor[];
  /** Time in the four weeks under none of those projects: on the intent itself, or on tasks and habits straight under it. */
  other_hours: number;
  /** Committed time under it in the four weeks, newest first. */
  sessions: Session[];
  /** The one thing to do next under it. */
  next_action: { text: string; task_id: string | null; project_id: string | null; project: string | null } | null;
}

export interface HabitDay {
  date: Ymd;
  /** Logs on this local day. Sensors never add to it. */
  logged: number;
  /** What the habit's sensor saw that day, or null. Shown beside the log; it is not one. */
  sensed: string | null;
}

export interface HabitWeek {
  from: Ymd;
  to: Ymd;
  current: boolean;
  /** Logs in the week. */
  logged: number;
  /** Toward the target: days that met the daily count for a daily habit, logs for a weekly one. */
  done: number;
  /** The target: 7 days for a daily habit, the count for a weekly one. */
  of: number;
}

export interface HabitHistory {
  kind: "habit";
  id: string;
  title: string;
  /** How often: `frequency` times per `horizon`. One a day when unset. */
  frequency: number;
  horizon: "day" | "week";
  /** The chosen sensor, null for "by its title", and the one that applies. */
  evidence_source: EvidenceSource | null;
  evidence: EvidenceKind | null;
  /** Toward the target now: today's logs for a daily habit, this week's for a weekly one. */
  progress: { done: number; of: number; label: string };
  /** The 28 local days, oldest first. */
  days: HabitDay[];
  weeks: HabitWeek[];
  /** Every log in the four weeks, newest first. */
  logs: { id: string; date: Ymd; at: string; memo: string | null; via: string }[];
}

export type IntentHistory = GoalHistory | HabitHistory;

const hm = (at: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
const dm = (at: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(at);
const timeHref = (date: Ymd, blockId: string | null, start: Date, tz: string) =>
  `/?view=time&date=${date}&block=${blockId ?? hm(start, tz)}`;

interface Loaded {
  graph: Graph;
  edges: Edge[];
  byId: Map<string, GraphNode>;
  cards: Record<string, ProjectCard>;
  spans: { intent_id: string; t: Date; t_end: Date; block_id: string | null; note: string | null }[];
  done: { intent_id: string; t: Date }[];
  last: { intent_id: string; kind: string; at: Date }[];
}

async function load(db: Tx, from: Date, now: Date, graph?: Graph): Promise<Loaded> {
  const g = graph ?? (await getGraph(db, now));
  const [cards, spans, done, last] = await Promise.all([
    getProjectCards(db, g, now),
    db<Loaded["spans"]>`
      SELECT c.intent_id, c.t, c.t_end, c.time_block_id AS block_id, b.title AS note
      FROM commitment c LEFT JOIN time_block b ON b.id = c.time_block_id
      WHERE c.kind = 'time_spent' AND c.t_end IS NOT NULL AND c.t < ${now} AND c.t_end > ${from}`,
    db<Loaded["done"]>`SELECT intent_id, t FROM commitment WHERE kind = 'task_done' AND t >= ${from} AND t <= ${now}`,
    db<Loaded["last"]>`
      SELECT DISTINCT ON (intent_id) intent_id, kind::text AS kind, coalesce(t_end, t) AS at FROM commitment
      WHERE kind IN ('time_spent', 'task_done', 'habit_completion', 'metric_value') AND coalesce(t_end, t) <= ${now}
      ORDER BY intent_id, coalesce(t_end, t) DESC`,
  ]);
  return {
    graph: g,
    edges: g.links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind })),
    byId: new Map(g.nodes.map((n) => [n.id, n])),
    cards,
    spans,
    done,
    last,
  };
}

const LAST_WORDS: Record<string, string> = { time_spent: "Time", task_done: "Done", habit_completion: "Logged", metric_value: "Measured" };
const SESSIONS = 12;
const COMPLETED = 10;

function goalFrom(L: Loaded, node: GraphNode, weeks: Week[], now: Date): GoalHistory {
  const tz = env.LOR_TZ;
  const set = descendantSet(node.id, L.edges);
  const from = weeks[0]!.start.getTime();
  const to = now.getTime();
  const mine = L.spans.filter((s) => set.has(s.intent_id));
  const spans = (rows: typeof mine): Span[] => rows.map((s) => ({ t: s.t.getTime(), tEnd: s.t_end.getTime() }));
  const all = spans(mine);
  const current = weeks[weeks.length - 1]!;

  // The projects under it that got time, each with everything under it; and the time under none of them.
  const projects = [...set].filter((id) => id !== node.id).map((id) => L.byId.get(id)).filter((n): n is GraphNode => n?.type === "project");
  const underProjects = new Set<string>();
  const contributors: Contributor[] = [];
  for (const p of projects) {
    const under = descendantSet(p.id, L.edges);
    for (const id of under) underProjects.add(id);
    const ps = spans(mine.filter((s) => under.has(s.intent_id)));
    const hours = hoursIn(ps, from, to);
    if (hours > 0) contributors.push({ id: p.id, title: p.title, type: p.type, hours, week_hours: hoursIn(ps, current.start.getTime(), to) });
  }
  contributors.sort((a, b) => b.hours - a.hours || a.title.localeCompare(b.title));
  const total = hoursIn(all, from, to);
  const other = Math.max(0, total - hoursIn(spans(mine.filter((s) => underProjects.has(s.intent_id))), from, to));

  let last: GoalHistory["last_progress"] = null;
  for (const r of L.last) {
    if (!set.has(r.intent_id) || (last && r.at.toISOString() <= last.at)) continue;
    const on = L.byId.get(r.intent_id)?.title ?? "something archived";
    last = { what: LAST_WORDS[r.kind] ?? r.kind, on, on_id: r.intent_id, at: r.at.toISOString() };
  }

  const completed = L.done
    .filter((d) => set.has(d.intent_id) && d.intent_id !== node.id)
    .sort((a, b) => b.t.getTime() - a.t.getTime())
    .slice(0, COMPLETED)
    .map((d) => ({ id: d.intent_id, title: L.byId.get(d.intent_id)?.title ?? "an archived task", at: d.t.toISOString() }));

  const sessions = mine
    .filter((s) => s.t_end.getTime() > from)
    .sort((a, b) => b.t_end.getTime() - a.t_end.getTime())
    .slice(0, SESSIONS)
    .map((s): Session => {
      const date = localYmd(tz, s.t);
      const intent = L.byId.get(s.intent_id)?.title ?? "something archived";
      const note = s.note?.trim() && s.note.trim() !== intent ? s.note.trim() : null;
      return { block_id: s.block_id, intent_id: s.intent_id, intent, note, start: s.t.toISOString(), end: s.t_end.toISOString(), date, href: timeHref(date, s.block_id, s.t, tz),
        when: `${dm(s.t, tz)} ${hm(s.t, tz)}–${hm(s.t_end, tz)}` };
    });

  return {
    kind: "goal",
    id: node.id,
    type: node.type,
    title: node.title,
    target: node.weekly_hour_target,
    weeks: weeks.map((w) => ({ from: w.from, to: w.to, current: w.current, hours: hoursIn(all, w.start.getTime(), w.end.getTime()) })),
    total_hours: total,
    last_progress: last,
    completed,
    contributors,
    other_hours: other,
    sessions,
    next_action: nextAction(L, node, set, contributors),
  };
}

/**
 * A project's own next step. For a goal: the next step of the open project under it that moved last (the one
 * already in motion), else of any open project under it, else its first open task straight under it.
 */
function nextAction(L: Loaded, node: GraphNode, set: Set<string>, contributors: Contributor[]): GoalHistory["next_action"] {
  const step = (p: GraphNode) => {
    const s = L.cards[p.id]?.next_step;
    return s ? { text: s.text, task_id: s.task_id, project_id: p.id, project: p.title } : null;
  };
  if (node.type === "project") return step(node);
  const open = (n: GraphNode | undefined): n is GraphNode => !!n && (n.status === "active" || n.status === "waiting");
  const lastAt = new Map<string, number>();
  for (const r of L.last) lastAt.set(r.intent_id, r.at.getTime());
  const moved = (p: GraphNode) => Math.max(0, ...[...descendantSet(p.id, L.edges)].map((id) => lastAt.get(id) ?? 0));
  const projects = [...set].map((id) => L.byId.get(id)).filter((n): n is GraphNode => open(n) && n.type === "project");
  const hours = new Map(contributors.map((c) => [c.id, c.hours]));
  projects.sort((a, b) => moved(b) - moved(a) || (hours.get(b.id) ?? 0) - (hours.get(a.id) ?? 0) || a.title.localeCompare(b.title));
  for (const p of projects) {
    const s = step(p);
    if (s) return s;
  }
  const task = L.graph.nodes
    .filter((t) => t.type === "task" && t.status === "active" && t.parents.some((p) => p.id === node.id))
    .sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") || a.created_at.localeCompare(b.created_at))[0];
  return task ? { text: task.title, task_id: task.id, project_id: null, project: null } : null;
}

/** Pure: a habit's weeks and progress from its logs per day. */
export function habitWeeks(days: HabitDay[], weeks: Week[], frequency: number, horizon: "day" | "week"): HabitWeek[] {
  return weeks.map((w) => {
    const inside = days.filter((d) => d.date >= w.from && d.date <= w.to);
    const logged = inside.reduce((a, d) => a + d.logged, 0);
    return horizon === "day"
      ? { from: w.from, to: w.to, current: w.current, logged, done: inside.filter((d) => d.logged >= frequency).length, of: 7 }
      : { from: w.from, to: w.to, current: w.current, logged, done: logged, of: frequency };
  });
}

/** Pure: where the habit stands now against its target. */
export function habitProgress(days: HabitDay[], frequency: number, horizon: "day" | "week"): HabitHistory["progress"] {
  if (horizon === "day") {
    const today = days[days.length - 1]?.logged ?? 0;
    return { done: today, of: frequency, label: `${today} of ${frequency} today` };
  }
  const week = days.slice(-7).reduce((a, d) => a + d.logged, 0);
  return { done: week, of: frequency, label: `${week} of ${frequency} in the last 7 days` };
}

async function habitFrom(db: Tx, node: GraphNode, weeks: Week[], now: Date): Promise<HabitHistory> {
  const tz = env.LOR_TZ;
  const first = weeks[0]!;
  const last = weeks[weeks.length - 1]!;
  const logs = await db<{ id: string; t: Date; memo: string | null; via: string }[]>`
    SELECT id, t, memo, via FROM commitment
    WHERE intent_id = ${node.id} AND kind = 'habit_completion' AND t >= ${first.start} AND t <= ${now} ORDER BY t DESC, id DESC`;
  const kind = evidenceKind(node.evidence_source, node.title);
  const sensed = kind ? await sensedByDay(db, kind, first.from, last.to, now) : new Map<Ymd, string>();
  const per = new Map<Ymd, number>();
  for (const l of logs) {
    const d = localYmd(tz, l.t);
    per.set(d, (per.get(d) ?? 0) + 1);
  }
  const days: HabitDay[] = [];
  for (let d = first.from; d <= last.to; d = addDays(d, 1)) days.push({ date: d, logged: per.get(d) ?? 0, sensed: sensed.get(d) ?? null });
  const frequency = node.frequency && node.frequency > 0 ? node.frequency : 1;
  const horizon = node.frequency_horizon ?? "day";
  return {
    kind: "habit",
    id: node.id,
    title: node.title,
    frequency,
    horizon,
    evidence_source: node.evidence_source,
    evidence: kind,
    progress: habitProgress(days, frequency, horizon),
    days,
    weeks: habitWeeks(days, weeks, frequency, horizon),
    logs: logs.map((l) => ({ id: l.id, date: localYmd(tz, l.t), at: l.t.toISOString(), memo: l.memo, via: l.via })),
  };
}

/** The history of one goal, project or habit. */
export async function intentHistory(db: Tx, id: string, now = clockNow()): Promise<IntentHistory> {
  const weeks = historyWeeks(now);
  const L = await load(db, weeks[0]!.start, now);
  const node = L.byId.get(id);
  if (!node) throw new BadInput(`no goal, project or habit ${id}`);
  if (node.type === "habit") return habitFrom(db, node, weeks, now);
  if (node.type !== "goal" && node.type !== "project") throw new BadInput(`${node.title} is a ${node.type}; history is kept for goals, projects and habits`);
  return goalFrom(L, node, weeks, now);
}

/** Every given goal's or project's history, from one read: what /device/home carries for the active goals. */
export async function goalHistories(db: Tx, ids: string[], now = clockNow(), graph?: Graph): Promise<Map<string, GoalHistory>> {
  const out = new Map<string, GoalHistory>();
  if (ids.length === 0) return out;
  const weeks = historyWeeks(now);
  const L = await load(db, weeks[0]!.start, now, graph);
  for (const id of ids) {
    const node = L.byId.get(id);
    if (node && (node.type === "goal" || node.type === "project")) out.set(id, goalFrom(L, node, weeks, now));
  }
  return out;
}

/** Every given habit's history. */
export async function habitHistories(db: Tx, nodes: GraphNode[], now = clockNow()): Promise<Map<string, HabitHistory>> {
  const weeks = historyWeeks(now);
  const out = new Map<string, HabitHistory>();
  for (const n of nodes) if (n.type === "habit") out.set(n.id, await habitFrom(db, n, weeks, now));
  return out;
}

const h1 = (h: number) => (h > 0 && h < 0.05 ? "<0.1h" : `${Math.round(h * 10) / 10}h`);

/** The history as markdown, for the agent. */
export function renderHistory(x: IntentHistory): string {
  const out: string[] = [];
  if (x.kind === "goal") {
    out.push(`# ${x.title} (${x.type}), four weeks`, "");
    out.push(`Weeks (rolling 7 local days, oldest first${x.target ? `; target ${x.target}h` : ""}):`);
    for (const w of x.weeks) out.push(`- ${w.from} to ${w.to}${w.current ? " (so far)" : ""}: ${h1(w.hours)}`);
    out.push("", `Total ${h1(x.total_hours)}.`);
    if (x.contributors.length || x.other_hours > 0) {
      out.push("", "From:");
      for (const c of x.contributors) out.push(`- ${c.title}: ${h1(c.hours)} (${h1(c.week_hours)} this week) (id ${c.id})`);
      if (x.other_hours > 0) out.push(`- Under no project: ${h1(x.other_hours)}`);
    }
    if (x.last_progress) out.push("", `Last progress: ${x.last_progress.what}, ${x.last_progress.on}, ${x.last_progress.at}`);
    if (x.next_action) out.push(`Next action: ${x.next_action.text}${x.next_action.project ? ` (${x.next_action.project})` : ""}`);
    if (x.completed.length) {
      out.push("", "Done:");
      for (const c of x.completed) out.push(`- ${c.title}, ${c.at}`);
    }
    if (x.sessions.length) {
      out.push("", "Sessions:");
      for (const s of x.sessions) out.push(`- ${s.start} to ${s.end}: ${s.intent}${s.note ? ` (${s.note})` : ""}`);
    }
  } else {
    out.push(`# ${x.title} (habit, ${x.frequency} per ${x.horizon}), four weeks`, "", `Now: ${x.progress.label}.`, "");
    for (const w of x.weeks) out.push(`- ${w.from} to ${w.to}${w.current ? " (so far)" : ""}: ${w.logged} logged; ${w.done} of ${w.of}${x.horizon === "day" ? " days" : ""}`);
    out.push("", `Logged days: ${x.days.filter((d) => d.logged > 0).map((d) => (d.logged > 1 ? `${d.date} ×${d.logged}` : d.date)).join(", ") || "none"}.`);
    const sensed = x.days.filter((d) => d.sensed);
    if (x.evidence) out.push(`Sensed (${x.evidence}; shown, never counted): ${sensed.map((d) => `${d.date} ${d.sensed}`).join("; ") || "nothing"}.`);
  }
  return out.join("\n") + "\n";
}
