// What Today and My Day offer for the next free stretch (one startable thing, why, and an alternative or a
// break), and what they keep close while a timer runs on a project or one of its tasks (lor-4s3y).
//
// The ranking is pure (`rankCandidates`) and every point it gives comes with the sentence that explains it.
// A length is said only as known: a task's estimate, or a guess from past sessions marked as one. Only an
// estimate is ever said to fit the stretch; a task with no estimate, or only a guess, is never said to fit.
import type { Tx } from "../db/client.js";
import { type Ymd, addDays, localYmd } from "../shared/localTime.js";
import { placeOf } from "./attribution/activity.js";
import { loadFixes, loadPlaces } from "./attribution/fill.js";
import { env } from "./env.js";
import { type Graph, type GraphNode, type ProjectCard, getProjectCards } from "./graph.js";
import { descendantSet } from "./hours.js";
import type { TodayView } from "./today.js";

/** A thing a free stretch could go to, with the facts the ranking reads. */
export interface Candidate {
  /** What the timer starts on: the task, or the project whose written next step this is. */
  intent_id: string;
  task_id: string | null;
  title: string;
  kind: "task" | "project";
  project: { id: string; title: string } | null;
  /** The goals it counts toward, with their hours over the last seven days. */
  goals: { id: string; title: string; hours: number; target: number | null }[];
  due: Ymd | null;
  overdue: boolean;
  flagged: boolean;
  /** The owner's or the agent's estimate, in minutes. */
  estimate_min: number | null;
  /** The middle length of its past sessions, when there are three or more: a guess. */
  guess_min: number | null;
  /** When committed time last ended on it or its project, in ms; null when not in the last three days. */
  last_worked: number | null;
  /** Where the phone is now names a place whose rule gives its time to this or something it counts toward. */
  at_place: boolean;
  created_at: string;
}

export interface RankContext {
  now: number;
  today: Ymd;
  /** The free stretch's length. */
  stretch_min: number;
  /** The known place the phone is at now, if any. */
  place: string | null;
}

export interface Pick {
  intent_id: string;
  task_id: string | null;
  title: string;
  kind: "task" | "project";
  project: { id: string; title: string } | null;
  /** `estimate`: someone gave it. `guess`: the middle of its past sessions. Null: unknown. */
  length: { minutes: number; source: "estimate" | "guess" } | null;
  /** True only when an estimate fits the stretch. Null when the length is unknown or only guessed: never claimed. */
  fits: true | null;
  /** Why this one: one or two plain sentences. */
  reason: string;
}

export interface NextSuggestion {
  /** The next free stretch of 15 minutes or more today; null when none is left. */
  stretch: { t_start: string; t_end: string; minutes: number; starts_now: boolean } | null;
  pick: Pick | null;
  /** Another thing, from a different project when there is one. */
  alternative: Pick | null;
  /** A break, offered when the stretch is short, after a long run of work, or when there is no alternative. */
  rest: { minutes: number; reason: string } | null;
  /** Why there is no pick, when there is none. */
  note: string | null;
}

/** What Today and My Day keep beside a timer running on a project or a task. */
export interface RunningContext {
  intent_id: string;
  /** The project: the running one, or the one the running task counts toward; null for a task under none. */
  project: { id: string; title: string } | null;
  /** The running task, when a task runs. */
  task: { id: string; title: string } | null;
  last_change: ProjectCard["last_change"];
  next_step: ProjectCard["next_step"];
  /** The open tasks under the project (the running task alone when there is none), the one to do next first; at most OPEN. */
  open: { id: string; title: string; agent: boolean; waiting: boolean; thread: string | null }[];
  open_count: number;
  /** The project's page and its first paragraph, the project's own Notes (`intent.description`), and the running task's. */
  notes: { page: string | null; outcome: string | null; project: string | null; description: string | null };
  /** Committed seconds today on it and everything under it, the running timer not included. */
  today_s: number;
  /** Committed hours over the last seven local days. */
  week_hours: number;
  /** T3 threads working its tasks: a link to each. */
  threads: { id: string; label: string }[];
}

const OPEN = 5;
const THREADS = 3;
/** A break is offered in a stretch shorter than this. */
const SHORT_MIN = 25;
/** ...and after this long a run of work with no gap of ten minutes. */
const LONG_RUN_MIN = 90;
const RUN_GAP_MS = 10 * 60_000;
/** A location fix older than this says nothing about where the phone is now. */
const FIX_FRESH_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

const prettyDate = (ymd: Ymd) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${ymd}T12:00:00Z`));
const hoursText = (h: number) => {
  const m = Math.round(h * 60);
  return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
};
const minutesText = (m: number) => hoursText(m / 60);

function daysAgo(today: Ymd, tz: string, at: number): string {
  const d = localYmd(tz, new Date(at));
  return d === today ? "earlier today" : d === addDays(today, -1) ? "yesterday" : `on ${prettyDate(d)}`;
}

/** Pure: the candidates that can start in this stretch, best first, each with why. One that is estimated longer than the stretch is left out. */
export function rankCandidates(cands: Candidate[], ctx: RankContext, tz = env.LOR_TZ): Pick[] {
  const scored = cands
    .filter((c) => c.estimate_min === null || c.estimate_min <= ctx.stretch_min)
    .map((c) => {
      const why: { w: number; text: string }[] = [];
      if (c.due) {
        if (c.due < ctx.today) why.push({ w: 100, text: `Overdue since ${prettyDate(c.due)}` });
        else if (c.due === ctx.today) why.push({ w: 80, text: "Due today" });
        else if (c.due === addDays(ctx.today, 1)) why.push({ w: 60, text: "Due tomorrow" });
        else if (c.due <= addDays(ctx.today, 7)) why.push({ w: 30, text: `Due ${prettyDate(c.due)}` });
      }
      if (c.flagged) why.push({ w: 40, text: "Flagged for you" });
      // Something tied to where the phone is now can be done here and perhaps only here.
      if (c.at_place && ctx.place) why.push({ w: 45, text: `You're at ${ctx.place}` });
      let behind: { w: number; text: string } | null = null;
      for (const g of c.goals) {
        if (!g.target || g.target <= 0 || g.hours >= g.target) continue;
        const w = 25 * (1 - g.hours / g.target);
        if (!behind || w > behind.w) behind = { w, text: `${g.title} has ${hoursText(g.hours)} of its ${hoursText(g.target)} this week` };
      }
      if (behind) why.push(behind);
      if (c.last_worked !== null) why.push({ w: 12, text: `You worked on ${c.project?.title ?? c.title} ${daysAgo(ctx.today, tz, c.last_worked)}` });
      // An estimate that fits weighs a little: a known small thing beats an unknown one, other things equal.
      const fits = c.estimate_min !== null ? (true as const) : null;
      const score = why.reduce((s, x) => s + x.w, 0) + (fits ? 6 : 0);
      why.sort((a, b) => b.w - a.w);
      const fallback = c.kind === "project" ? `The next step written on ${c.project?.title ?? c.title}` : "Next in your open tasks";
      const pick: Pick = {
        intent_id: c.intent_id, task_id: c.task_id, title: c.title, kind: c.kind, project: c.project,
        length: c.estimate_min !== null ? { minutes: c.estimate_min, source: "estimate" } : c.guess_min !== null ? { minutes: c.guess_min, source: "guess" } : null,
        fits,
        reason: why.length > 0 ? `${why.slice(0, 2).map((x) => x.text).join(". ")}.` : `${fallback}.`,
      };
      return { pick, score, c };
    });
  scored.sort((a, b) =>
    b.score - a.score || (a.c.due ?? "9999").localeCompare(b.c.due ?? "9999") || a.c.created_at.localeCompare(b.c.created_at) || a.c.title.localeCompare(b.c.title));
  return scored.map((s) => s.pick);
}

/** Pure: the suggestion for a stretch, from the ranked picks. `workedMin`: the run of work that ended just now. */
export function suggestFrom(stretch: NextSuggestion["stretch"], ranked: Pick[], workedMin: number, hadCandidates: boolean): NextSuggestion {
  if (!stretch) return { stretch: null, pick: null, alternative: null, rest: null, note: "No free stretch of 15 minutes is left today." };
  const pick = ranked[0] ?? null;
  if (!pick) {
    return {
      stretch, pick: null, alternative: null,
      rest: { minutes: Math.min(15, stretch.minutes), reason: "Nothing open to suggest" },
      note: hadCandidates ? `Every open task is estimated longer than ${minutesText(stretch.minutes)}.` : "No open tasks or written next steps.",
    };
  }
  const key = (p: Pick) => p.project?.id ?? p.intent_id;
  const alternative = ranked.slice(1).find((p) => key(p) !== key(pick)) ?? ranked[1] ?? null;
  const rest = stretch.minutes < SHORT_MIN
    ? { minutes: Math.min(10, stretch.minutes), reason: `Only ${minutesText(stretch.minutes)} free` }
    : workedMin >= LONG_RUN_MIN
      ? { minutes: 15, reason: `${minutesText(workedMin)} of work with no break` }
      : alternative === null
        ? { minutes: 15, reason: "Nothing else is open" }
        : null;
  return { stretch, pick, alternative, rest, note: null };
}

/** Pure: the minutes of the run of counted work that ended within ten minutes of now, each gap in it under ten minutes. */
export function workRunMinutes(blocks: { t: number; tEnd: number }[], now: number): number {
  const sorted = [...blocks].filter((b) => b.tEnd <= now).sort((a, b) => b.tEnd - a.tEnd);
  if (sorted.length === 0 || now - sorted[0]!.tEnd > RUN_GAP_MS) return 0;
  let start = sorted[0]!.t;
  for (const b of sorted.slice(1)) {
    if (start - b.tEnd > RUN_GAP_MS) break;
    start = Math.min(start, b.t);
  }
  return Math.round((sorted[0]!.tEnd - start) / 60_000);
}

/** The intents a node counts toward, at any height, nearest first. */
function ancestors(id: string, graph: Graph): GraphNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const up = new Map<string, string[]>();
  for (const l of graph.links) if (l.kind === "measures") up.set(l.from_id, [...(up.get(l.from_id) ?? []), l.to_id]);
  const out: GraphNode[] = [];
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length > 0) {
    for (const p of up.get(queue.shift()!) ?? []) {
      if (seen.has(p)) continue;
      seen.add(p);
      const n = byId.get(p);
      if (n) out.push(n);
      queue.push(p);
    }
  }
  return out;
}

const edgesOf = (graph: Graph) => graph.links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind }));

/** The free stretch the suggestion is for: the first one left today. */
function nextStretch(today: TodayView, now: number): NextSuggestion["stretch"] {
  const g = today.gaps[0];
  if (!g) return null;
  return { t_start: g.t_start, t_end: g.t_end, minutes: g.minutes, starts_now: Date.parse(g.t_start) <= now + 60_000 };
}

/** The known place the phone is at now, from its latest fix in the last half hour. */
async function placeNow(db: Tx, now: Date): Promise<{ id: string; name: string } | null> {
  const fixes = await loadFixes(db, new Date(now.getTime() - FIX_FRESH_MS), new Date(now.getTime() + 1));
  const last = fixes.sort((a, b) => b.t - a.t)[0];
  if (!last) return null;
  const place = placeOf(last, await loadPlaces(db));
  return place ? { id: place.id, name: place.name } : null;
}

/** One free stretch's suggestion and the running project's context, for Today and My Day. Null parts: not today, or nothing runs. */
export async function dayNext(db: Tx, today: TodayView, graph: Graph, now: Date, cards?: Record<string, ProjectCard>): Promise<{ suggestion: NextSuggestion | null; running: RunningContext | null }> {
  if (!today.is_today) return { suggestion: null, running: null };
  const allCards = cards ?? (await getProjectCards(db, graph, now));
  if (today.running) return { suggestion: null, running: runningContext(today, graph, allCards) };
  return { suggestion: await suggestion(db, today, graph, allCards, now), running: null };
}

async function suggestion(db: Tx, today: TodayView, graph: Graph, cards: Record<string, ProjectCard>, now: Date): Promise<NextSuggestion> {
  const ms = now.getTime();
  const stretch = nextStretch(today, ms);
  const nonWork = new Set(["Sleep", "Leisure"]);
  const worked = workRunMinutes(
    today.actual.filter((b) => b.committed && b.t_end && b.intent && !nonWork.has(b.intent)).map((b) => ({ t: Date.parse(b.t_start), tEnd: Date.parse(b.t_end!) })),
    ms,
  );
  if (!stretch) return suggestFrom(null, [], worked, false);

  const edges = edgesOf(graph);
  const projectOf = (n: GraphNode) => (n.type === "project" ? n : (ancestors(n.id, graph).find((a) => a.type === "project") ?? null));
  const goalsOf = (n: GraphNode) => ancestors(n.id, graph).filter((a) => a.type === "goal").map((g) => ({ id: g.id, title: g.title, hours: g.week_hours, target: g.weekly_hour_target }));
  const tasks = graph.nodes.filter((n) => n.type === "task" && n.status === "active" && n.assignee === "owner");
  const projects = graph.nodes.filter((n) => n.type === "project" && n.status === "active" && cards[n.id]?.next_step?.from === "summary");

  const [guesses, recent, place] = await Promise.all([
    db<{ intent_id: string; s: number }[]>`
      SELECT intent_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM t_end - t)) AS s
      FROM commitment WHERE kind = 'time_spent' AND t_end IS NOT NULL AND t >= ${new Date(ms - 60 * DAY_MS)} AND t_end <= ${now}
      GROUP BY intent_id HAVING count(*) >= 3`,
    db<{ intent_id: string; t: Date }[]>`
      SELECT intent_id, max(t_end) AS t FROM commitment
      WHERE kind = 'time_spent' AND t_end IS NOT NULL AND t_end > ${new Date(ms - 3 * DAY_MS)} AND t_end <= ${now} GROUP BY intent_id`,
    placeNow(db, now),
  ]);
  const guessOf = new Map(guesses.map((g) => [g.intent_id, Math.max(5, Math.round(Number(g.s) / 300) * 5)]));
  const workedAt = new Map(recent.map((r) => [r.intent_id, r.t.getTime()]));
  const lastWorked = (ids: Iterable<string>) => {
    let best: number | null = null;
    for (const id of ids) {
      const t = workedAt.get(id);
      if (t !== undefined && (best === null || t > best)) best = t;
    }
    return best;
  };
  const placeIntents = place
    ? new Set((await db<{ intent_id: string }[]>`SELECT intent_id FROM attribution_rule WHERE match_place = ${place.id}`).map((r) => r.intent_id))
    : new Set<string>();
  const atPlace = (n: GraphNode) => placeIntents.size > 0 && (placeIntents.has(n.id) || ancestors(n.id, graph).some((a) => placeIntents.has(a.id)));

  const cands: Candidate[] = [
    ...tasks.map((t): Candidate => {
      const p = projectOf(t);
      return {
        intent_id: t.id, task_id: t.id, title: t.title, kind: "task", project: p ? { id: p.id, title: p.title } : null, goals: goalsOf(t),
        due: t.due_local, overdue: t.overdue, flagged: t.flagged_at !== null,
        estimate_min: t.estimate_hours === null ? null : Math.max(1, Math.round(t.estimate_hours * 60)), guess_min: guessOf.get(t.id) ?? null,
        last_worked: lastWorked(p ? descendantSet(p.id, edges) : [t.id]), at_place: atPlace(t), created_at: t.created_at,
      };
    }),
    ...projects.map((p): Candidate => ({
      intent_id: p.id, task_id: null, title: cards[p.id]!.next_step!.text, kind: "project", project: { id: p.id, title: p.title }, goals: goalsOf(p),
      due: p.due_local, overdue: p.overdue, flagged: false,
      // The project's estimate is for the whole project, not this step: the step's length is unknown, or a guess from its sessions.
      estimate_min: null, guess_min: guessOf.get(p.id) ?? null,
      last_worked: lastWorked(descendantSet(p.id, edges)), at_place: atPlace(p), created_at: p.created_at,
    })),
  ];
  const ranked = rankCandidates(cands, { now: ms, today: today.date, stretch_min: stretch.minutes, place: place?.name ?? null });
  return suggestFrom(stretch, ranked, worked, cands.length > 0);
}

/** The next step, unless it is the task already running: then the next open task after it, the owner's before the agent's. */
function nextAfter(step: ProjectCard["next_step"], task: GraphNode | null, open: GraphNode[]): ProjectCard["next_step"] {
  if (!step || !task || step.task_id !== task.id) return step;
  const rest = open.filter((n) => n.id !== task.id && n.status === "active");
  const after = rest.find((n) => n.assignee === "owner") ?? rest[0];
  return after ? { text: after.title, from: "task", task_id: after.id } : null;
}

/** What to keep beside the timer: null unless it runs on a project or a task. */
export function runningContext(today: TodayView, graph: Graph, cards: Record<string, ProjectCard>): RunningContext | null {
  const r = today.running;
  const node = r?.intent_id ? graph.nodes.find((n) => n.id === r.intent_id) : undefined;
  if (!node || (node.type !== "project" && node.type !== "task")) return null;
  const project = node.type === "project" ? node : (ancestors(node.id, graph).find((a) => a.type === "project") ?? null);
  const task = node.type === "task" ? node : null;
  const card = project ? cards[project.id] : undefined;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const openIds = card ? card.tasks : task && (task.status === "active" || task.status === "waiting") ? [task.id] : [];
  const open = openIds.map((id) => byId.get(id)).filter((n): n is GraphNode => n !== undefined);
  const scope = descendantSet((project ?? node).id, edgesOf(graph));
  const dayLo = Date.parse(today.day_start);
  const dayHi = Math.min(Date.parse(today.day_end), Date.parse(today.now));
  let todayS = 0;
  for (const b of today.actual) {
    if (!b.committed || !b.t_end || !b.intent_id || !scope.has(b.intent_id)) continue;
    todayS += Math.max(0, Math.min(Date.parse(b.t_end), dayHi) - Math.max(Date.parse(b.t_start), dayLo)) / 1000;
  }
  const threads = new Map<string, string>();
  for (const n of [...(task ? [task] : []), ...open]) if (n.thread_ref && !threads.has(n.thread_ref)) threads.set(n.thread_ref, n.title);
  return {
    intent_id: node.id,
    project: project ? { id: project.id, title: project.title } : null,
    task: task ? { id: task.id, title: task.title } : null,
    last_change: card?.last_change ?? null,
    next_step: nextAfter(card?.next_step ?? null, task, open),
    open: open.slice(0, OPEN).map((n) => ({ id: n.id, title: n.title, agent: n.assignee === "agent", waiting: n.status === "waiting", thread: n.thread_ref })),
    open_count: open.length,
    notes: { page: card?.page ?? null, outcome: card?.outcome ?? null, project: project?.description?.trim() || null, description: task?.description?.trim() || null },
    today_s: Math.round(todayS),
    week_hours: (project ?? node).week_hours,
    threads: [...threads].slice(0, THREADS).map(([id, label]) => ({ id, label })),
  };
}
