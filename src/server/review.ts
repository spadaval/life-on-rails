// The weekly review (lor-0j7o): a local calendar week, Monday to Sunday, beside the one before it, read when
// it is opened. Nothing is stored for it and no model is asked: every line is counted from commitments,
// fill blocks, phone records, habit logs and the mood and energy the owner chose to note.
//
// Hours are commitments only, merged over [t, t_end] (as everywhere). The agent's part is kept apart from
// the owner's: time the nightly reconstruction inferred or the agent labelled, and tasks the agent finished
// or was given. The next steps are rules over stored next actions, open tasks, due dates and progress, and
// each says which rule picked it.
import type { Sql, Tx } from "../db/client.js";
import { type Ymd, addDays, isYmd, isoWeek, localDayBounds, localDayStart, localHm, localTimeOnDay, localYmd, weekStart } from "../shared/localTime.js";
import { type Checkin, listCheckins } from "./checkins.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";
import { BadInput, Refused } from "./errors.js";
import { pageDestination, withPageRead, selectedPageWriter } from "./memory/client.js";
import { createPage, updatePage } from "./memory/pages.js";
import { type Graph, type GraphNode, type ProjectCard, getGraph, getProjectCards } from "./graph.js";
import { type HabitDay, type Week, habitWeeks } from "./history.js";
import { type Edge, type Span, descendantSet, mergedHours } from "./hours.js";

// ---- weeks ----

export interface ReviewWeek {
  /** Monday and Sunday, local. */
  from: Ymd;
  to: Ymd;
  /** "2026-W50". */
  iso: string;
  start: Date;
  /** Exclusive: the next Monday's midnight, or now while the week runs. */
  end: Date;
  current: boolean;
  /** Days begun so far, today included: 7 for a week that is over. */
  days_begun: number;
}

/** The local calendar week holding `ymd`, cut at now. */
export function calendarWeek(ymd: Ymd, now: Date, tz = env.LOR_TZ): ReviewWeek {
  const from = weekStart(ymd);
  const to = addDays(from, 6);
  const start = localDayStart(tz, from);
  const full = localDayStart(tz, addDays(from, 7));
  const today = localYmd(tz, now);
  const current = today >= from && today <= to;
  let days = 7;
  if (current) days = 1 + Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return { from, to, iso: isoWeek(from), start, end: current ? now : full, current, days_begun: days };
}

/** The week to review, and the one before it. A week that has not begun is refused. */
export function reviewWeeks(weekOf: Ymd | undefined, now: Date, tz = env.LOR_TZ): { week: ReviewWeek; prev: ReviewWeek } {
  const today = localYmd(tz, now);
  const ymd = weekOf ?? today;
  if (!isYmd(ymd)) throw new BadInput(`bad date ${ymd}`);
  if (weekStart(ymd) > today) throw new BadInput(`the week of ${weekStart(ymd)} has not begun`);
  const week = calendarWeek(ymd, now, tz);
  const prev = calendarWeek(addDays(week.from, -7), now, tz);
  return { week, prev };
}

/** For a week still running, the same moment of the week before: the same weekday and wall-clock time. */
export function samePointBefore(week: ReviewWeek, prev: ReviewWeek, now: Date, tz = env.LOR_TZ): Date {
  if (!week.current) return prev.end;
  return localTimeOnDay(tz, addDays(prev.from, week.days_begun - 1), localHm(tz, now));
}

// ---- spans ----

/** Whose time it was: the owner's timer and edits, the agent's inference or label, or an auto-apply rule. */
export type TimeSource = "owner" | "agent" | "rule";

export interface ReviewSpan extends Span {
  intentId: string;
  source: TimeSource;
}

export function timeSource(origin: string | null, via: string): TimeSource {
  if (origin === "inferred" || via === "agent") return "agent";
  if (via === "rule") return "rule";
  return "owner";
}

const clip = (spans: Span[], from: number, to: number): Span[] => spans.map((s) => ({ t: Math.max(s.t, from), tEnd: Math.min(s.tEnd, to) }));
export const hoursBetween = (spans: Span[], from: number, to: number) => mergedHours(clip(spans, from, to));

// ---- the review ----

export interface WeekTotals {
  hours: number;
  /** Each source merged on its own; they add up to `hours` unless two sources hold the same minutes. */
  by_source: Record<TimeSource, number>;
  tasks_done: { owner: number; agent: number };
  habit_logs: number;
  checkins: number;
}

export interface ReviewDay {
  date: Ymd;
  /** "Mon 7". */
  label: string;
  /** Not begun yet. */
  future: boolean;
  hours: number;
  by_source: Record<TimeSource, number>;
  /** Sensed fill time (calendar, phone, place) nobody gave to anything. It does not count. */
  uncounted_hours: number;
  /** How many records the phone sent that day. */
  phone_records: number;
  habit_logs: number;
  done: { id: string; title: string; by: "owner" | "agent" }[];
  /** The owner's entries that day, with their local day and time. */
  checkins: (Checkin & { date: Ymd; hm: string })[];
  /** Opens the day in Time. */
  href: string;
}

export interface Movement {
  id: string;
  title: string;
  type: "goal" | "project";
  /** A project's goal, when it has one. */
  under: string | null;
  under_id: string | null;
  target: number | null;
  hours: number;
  prev_hours: number;
  /** Tasks under it finished in this week, and in the week before. */
  done: { title: string; by: "owner" | "agent" }[];
  prev_done: { title: string; by: "owner" | "agent" }[];
  /** A project's written last change (`last_change_summary`) dated in this week, and in the week before. */
  noted: { project: string; text: string; at: string }[];
  prev_noted: { project: string; text: string; at: string }[];
}

export interface HabitChange {
  id: string;
  title: string;
  /** "daily" or "3 a week". */
  rhythm: string;
  horizon: "day" | "week";
  /** Days that met the count (daily) or logs (weekly), against `of`. */
  done: number;
  of: number;
  logged: number;
  prev_done: number;
  prev_of: number;
  prev_logged: number;
}

export interface Neglected {
  id: string;
  title: string;
  type: "goal" | "project" | "habit";
  /** When anything was last recorded on it or under it; null when never. */
  last: string | null;
}

export type StepRule = "overdue" | "due" | "behind" | "quiet";

export interface NextStep {
  text: string;
  task_id: string | null;
  project_id: string | null;
  project: string | null;
  rule: StepRule;
  /** Why this one, in a sentence. */
  why: string;
}

export interface Gap {
  text: string;
  /** Days it is about, each opening in Time. */
  dates: Ymd[];
}

export interface Pattern {
  measure: "mood" | "energy";
  text: string;
}

export interface WeekNote {
  slug: string;
  /** Null when no note was written for the week. */
  version: number | null;
  body: string;
  destination: string | null;
  unavailable: string | null;
}

export interface Review {
  week: Omit<ReviewWeek, "start" | "end"> & { start: string; end: string; label: string };
  prev: Omit<ReviewWeek, "start" | "end"> & { start: string; end: string; label: string };
  /** The week before, cut at the same point when this week still runs. */
  totals: WeekTotals;
  prev_totals: WeekTotals;
  /** The week before up to the same weekday and time, for a running week; null once the week is over. */
  prev_same_point_hours: number | null;
  days: ReviewDay[];
  gaps: Gap[];
  movement: Movement[];
  habits: HabitChange[];
  neglected: Neglected[];
  /** Up to three, only for this week and last; empty when nothing qualifies. */
  next_steps: NextStep[];
  patterns: { lines: Pattern[]; entries: number; window: { from: Ymd; to: Ymd }; needed: string | null };
  note: WeekNote;
  today: Ymd;
  /** The owner's wall clock now, "HH:MM": what a new entry for today starts at. */
  now_hm: string;
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const dayLabel = (d: Ymd) => `${WEEKDAY.format(new Date(`${d}T12:00:00Z`))} ${Number(d.slice(8))}`;
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
/** "7–13 Dec 2026", or "28 Dec 2026 – 3 Jan 2027". */
export function weekLabel(from: Ymd, to: Ymd): string {
  const m = (d: Ymd) => MONTH.format(new Date(`${d}T12:00:00Z`));
  const y = (d: Ymd) => d.slice(0, 4);
  const day = (d: Ymd) => Number(d.slice(8));
  if (y(from) !== y(to)) return `${day(from)} ${m(from)} ${y(from)} – ${day(to)} ${m(to)} ${y(to)}`;
  if (m(from) !== m(to)) return `${day(from)} ${m(from)} – ${day(to)} ${m(to)} ${y(to)}`;
  return `${day(from)}–${day(to)} ${m(to)} ${y(to)}`;
}

export const weekNoteSlug = (from: Ymd) => `weeks/${isoWeek(from).toLowerCase()}`;
const timeHref = (d: Ymd) => `/?view=time&date=${d}`;
const h1 = (h: number) => (h > 0 && h < 0.05 ? "<0.1h" : `${Math.round(h * 10) / 10}h`);
const zero = (): Record<TimeSource, number> => ({ owner: 0, agent: 0, rule: 0 });

function bySource(spans: ReviewSpan[], from: number, to: number): Record<TimeSource, number> {
  const out = zero();
  for (const k of Object.keys(out) as TimeSource[]) out[k] = hoursBetween(spans.filter((s) => s.source === k), from, to);
  return out;
}

// ---- pure rules ----

/** A candidate for the next steps, before the pick. */
export interface StepCandidate extends NextStep {
  /** Within a rule, lower comes first. */
  order: number;
}

const RULE_ORDER: StepRule[] = ["overdue", "due", "behind", "quiet"];

/**
 * Up to `max` next steps: overdue tasks first (the longest overdue first), then tasks due in the next seven
 * days (soonest first), then the next step of a goal that is behind its weekly target, then the next step of
 * a project nothing was recorded on for two weeks. One per task and one per project; nothing without text.
 */
export function pickNextSteps(cands: StepCandidate[], max = 3): NextStep[] {
  const sorted = cands
    .filter((c) => c.text.trim())
    .sort((a, b) => RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule) || a.order - b.order || a.text.localeCompare(b.text));
  const out: NextStep[] = [];
  const tasks = new Set<string>();
  const projects = new Set<string>();
  for (const c of sorted) {
    if (out.length >= max) break;
    if (c.task_id && tasks.has(c.task_id)) continue;
    if (c.project_id && projects.has(c.project_id)) continue;
    if (c.task_id) tasks.add(c.task_id);
    if (c.project_id) projects.add(c.project_id);
    const { order: _, ...step } = c;
    out.push(step);
  }
  return out;
}

/** The fewest entries, and the fewest days with one, before any pattern is described. */
export const PATTERN_MIN_ENTRIES = 8;
export const PATTERN_MIN_DAYS = 4;
/** The fewest entries on each side of a comparison. */
export const PATTERN_MIN_SIDE = 3;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/**
 * Pure: what the entries had in common, in plain words with their counts. Only with enough entries, and
 * only comparisons where each side has a few. No score: each line says what the noted values averaged,
 * and on which days or at which times.
 */
export function checkinPatterns(
  entries: { day: Ymd; hm: string; mood: number | null; energy: number | null }[],
  dayHours: Map<Ymd, number>,
): { lines: Pattern[]; needed: string | null } {
  const lines: Pattern[] = [];
  let needed: string | null = null;
  for (const measure of ["energy", "mood"] as const) {
    const xs = entries.filter((e) => e[measure] !== null) as { day: Ymd; hm: string; mood: number | null; energy: number | null }[];
    const days = new Set(xs.map((e) => e.day)).size;
    if (xs.length < PATTERN_MIN_ENTRIES || days < PATTERN_MIN_DAYS) {
      if (xs.length > 0) needed = `Patterns are described after ${PATTERN_MIN_ENTRIES} entries on ${PATTERN_MIN_DAYS} or more days.`;
      continue;
    }
    const word = measure === "energy" ? "Energy" : "Mood";
    const v = (e: (typeof xs)[number]) => e[measure] as number;

    // Days with more counted time against the rest, split at the middle of the days that have entries.
    const hours = [...new Set(xs.map((e) => e.day))].map((d) => dayHours.get(d) ?? 0).sort((a, b) => a - b);
    const mid = hours[Math.floor(hours.length / 2)]!;
    if (mid > 0) {
      const more = xs.filter((e) => (dayHours.get(e.day) ?? 0) >= mid);
      const less = xs.filter((e) => (dayHours.get(e.day) ?? 0) < mid);
      if (more.length >= PATTERN_MIN_SIDE && less.length >= PATTERN_MIN_SIDE) {
        lines.push({ measure, text: `${word} you noted averaged ${r1(mean(more.map(v)))} of 5 on days with ${h1(mid)} or more counted (${more.length} entries), and ${r1(mean(less.map(v)))} on days with less (${less.length}).` });
      }
    }
    // Morning against later.
    const am = xs.filter((e) => e.hm < "12:00");
    const pm = xs.filter((e) => e.hm >= "12:00");
    if (am.length >= PATTERN_MIN_SIDE && pm.length >= PATTERN_MIN_SIDE) {
      lines.push({ measure, text: `${word} noted before noon averaged ${r1(mean(am.map(v)))} (${am.length} entries); from noon on, ${r1(mean(pm.map(v)))} (${pm.length}).` });
    }
  }
  return { lines, needed: lines.length ? null : needed };
}

const list = (ds: Ymd[]) => ds.map(dayLabel).join(", ");

/** Pure: why some of the week's days have no counted time, or less than was sensed. */
export function explainGaps(days: ReviewDay[], prevHours: number): Gap[] {
  const out: Gap[] = [];
  const future = days.filter((d) => d.future).map((d) => d.date);
  if (future.length) out.push({ text: `${list(future)} ${future.length === 1 ? "has" : "have"} not begun yet.`, dates: [] });
  const silent = days.filter((d) => !d.future && d.hours === 0 && d.uncounted_hours === 0 && d.phone_records === 0).map((d) => d.date);
  if (silent.length) out.push({ text: `Nothing arrived from the phone on ${list(silent)} and no time was counted, so ${silent.length === 1 ? "that day is" : "those days are"} blank rather than idle.`, dates: silent });
  const quiet = days.filter((d) => !d.future && d.hours === 0 && d.uncounted_hours === 0 && d.phone_records > 0).map((d) => d.date);
  if (quiet.length) out.push({ text: `The phone reported on ${list(quiet)}, but no time was counted or sensed as a stretch of activity.`, dates: quiet });
  const loose = days.filter((d) => !d.future && d.uncounted_hours >= 0.25);
  if (loose.length) {
    const h = loose.reduce((a, d) => a + d.uncounted_hours, 0);
    out.push({ text: `${h1(h)} of sensed time on ${list(loose.map((d) => d.date))} was never given to anything, so it is not counted. Label it in Time to count it.`, dates: loose.map((d) => d.date) });
  }
  if (prevHours === 0) out.push({ text: "Nothing was counted the week before, so the comparison starts from zero.", dates: [] });
  return out;
}

// ---- the read ----

const RECORDED = ["time_spent", "task_done", "habit_completion", "metric_value"];
const QUIET_DAYS = 14;

export async function weeklyReview(db: Tx, weekOf?: Ymd, now = clockNow()): Promise<Review> {
  const tz = env.LOR_TZ;
  const { week, prev } = reviewWeeks(weekOf, now, tz);
  const today = localYmd(tz, now);
  // The pattern window: the 28 local days ending with the reviewed week.
  const patternFrom = addDays(week.to, -27);
  const patternStart = localDayStart(tz, patternFrom);
  const loadFrom = patternStart < prev.start ? patternStart : prev.start;
  const end = week.end;
  // Counted time is loaded up to now, not to the reviewed week's end: the next steps are about this week even
  // when last week is reviewed. Every total below clips to its own week.

  const dayList: Ymd[] = [];
  for (let d = week.from; d <= week.to; d = addDays(d, 1)) dayList.push(d);
  const bounds = dayList.map((d) => localDayBounds(tz, d));

  const graph = await getGraph(db, now);
  const [cards, spanRows, doneRows, habitRows, fillRows, phoneRows, checkins, lastRows, note] = await Promise.all([
    getProjectCards(db, graph, now),
    db<{ intent_id: string; t: Date; t_end: Date; via: string; origin: string | null }[]>`
      SELECT c.intent_id, c.t, c.t_end, c.via, b.origin::text AS origin
      FROM commitment c LEFT JOIN time_block b ON b.id = c.time_block_id
      WHERE c.kind = 'time_spent' AND c.t_end IS NOT NULL AND c.t < ${now} AND c.t_end > ${loadFrom}`,
    db<{ intent_id: string; t: Date; via: string; title: string; assignee: string }[]>`
      SELECT c.intent_id, c.t, c.via, i.title, i.assignee FROM commitment c JOIN intent i ON i.id = c.intent_id
      WHERE c.kind = 'task_done' AND c.t >= ${prev.start} AND c.t < ${end}`,
    db<{ intent_id: string; t: Date }[]>`
      SELECT intent_id, t FROM commitment WHERE kind = 'habit_completion' AND t >= ${prev.start} AND t < ${end}`,
    db<{ t_start: Date; t_end: Date }[]>`
      SELECT t_start, t_end FROM time_block
      WHERE NOT committed AND t_end IS NOT NULL AND origin IN ('auto_activity', 'calendar', 'place')
        AND t_start < ${end} AND t_end > ${week.start}`,
    db<{ i: string; n: string }[]>`
      SELECT d.i::text AS i, count(o.id)::text AS n
      FROM unnest(${bounds.map((b) => b.start.toISOString())}::timestamptz[], ${bounds.map((b) => b.end.toISOString())}::timestamptz[]) WITH ORDINALITY AS d(s, e, i)
      LEFT JOIN observation o ON o.source = 'android' AND o.t_start >= d.s AND o.t_start < d.e AND o.t_start < ${end}
      GROUP BY d.i`,
    listCheckins(db, patternStart, localDayStart(tz, addDays(week.to, 1))),
    db<{ intent_id: string; at: Date }[]>`
      SELECT intent_id, max(coalesce(t_end, t)) AS at FROM commitment
      WHERE kind = ANY(${RECORDED}::commitment_kind[]) AND coalesce(t_end, t) <= ${now} GROUP BY intent_id`,
    readWeekNote(db, weekNoteSlug(week.from)),
  ]);

  const spans: ReviewSpan[] = spanRows.map((r) => ({ intentId: r.intent_id, t: r.t.getTime(), tEnd: r.t_end.getTime(), source: timeSource(r.origin, r.via) }));
  const fill: Span[] = fillRows.map((r) => ({ t: r.t_start.getTime(), tEnd: r.t_end.getTime() }));
  const phone = new Map(phoneRows.map((r) => [Number(r.i) - 1, Number(r.n)]));
  const byAgent = (r: { via: string; assignee: string }): "owner" | "agent" => (r.via === "agent" || r.assignee === "agent" ? "agent" : "owner");

  const totalsOf = (w: ReviewWeek, cut = w.end): WeekTotals => {
    const a = w.start.getTime();
    const b = cut.getTime();
    const done = doneRows.filter((r) => r.t.getTime() >= a && r.t.getTime() < b);
    return {
      hours: hoursBetween(spans, a, b),
      by_source: bySource(spans, a, b),
      tasks_done: { owner: done.filter((r) => byAgent(r) === "owner").length, agent: done.filter((r) => byAgent(r) === "agent").length },
      habit_logs: habitRows.filter((r) => r.t.getTime() >= a && r.t.getTime() < b).length,
      checkins: checkins.filter((c) => Date.parse(c.t) >= a && Date.parse(c.t) < b).length,
    };
  };

  const days: ReviewDay[] = dayList.map((date, i) => {
    const { start, end: dayEnd } = bounds[i]!;
    const a = start.getTime();
    const b = Math.min(dayEnd.getTime(), end.getTime());
    const future = date > today;
    return {
      date,
      label: dayLabel(date),
      future,
      hours: future ? 0 : hoursBetween(spans, a, b),
      by_source: future ? zero() : bySource(spans, a, b),
      uncounted_hours: future ? 0 : hoursBetween(fill, a, b),
      phone_records: phone.get(i) ?? 0,
      habit_logs: habitRows.filter((r) => r.t.getTime() >= a && r.t.getTime() < b).length,
      done: doneRows
        .filter((r) => r.t.getTime() >= a && r.t.getTime() < b)
        .sort((x, y) => x.t.getTime() - y.t.getTime())
        .map((r) => ({ id: r.intent_id, title: r.title, by: byAgent(r) })),
      checkins: checkins
        .filter((c) => c.t >= start.toISOString() && c.t < dayEnd.toISOString())
        .map((c) => ({ ...c, date, hm: localHm(tz, new Date(c.t)) })),
      href: timeHref(date),
    };
  });

  const totals = totalsOf(week);
  const prevTotals = totalsOf(prev);
  const samePoint = week.current ? hoursBetween(spans, prev.start.getTime(), samePointBefore(week, prev, now, tz).getTime()) : null;

  // ---- movement, habits, quiet intentions ----
  const edges: Edge[] = graph.links.map((l) => ({ fromId: l.from_id, toId: l.to_id, kind: l.kind }));
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const open = (n: GraphNode) => n.status === "active" || n.status === "waiting";
  const goalOf = (n: GraphNode) => n.parents.find((p) => p.kind === "measures" && byId.get(p.id)?.type === "goal") ?? null;

  const movement: Movement[] = [];
  for (const n of graph.nodes) {
    if ((n.type !== "goal" && n.type !== "project") || n.status === "archived") continue;
    const set = descendantSet(n.id, edges);
    const mine = spans.filter((s) => set.has(s.intentId));
    const hours = hoursBetween(mine, week.start.getTime(), week.end.getTime());
    const prevHours = hoursBetween(mine, prev.start.getTime(), prev.end.getTime());
    const doneIn = (w: ReviewWeek) => doneRows
      .filter((r) => set.has(r.intent_id) && r.intent_id !== n.id && r.t >= w.start && r.t < w.end)
      .map((r) => ({ title: r.title, by: byAgent(r) }));
    // A project's written last change (a completed next step, or one the owner or the agent wrote) is progress too.
    const notedIn = (w: ReviewWeek) => [...set]
      .map((id) => byId.get(id))
      .filter((p): p is GraphNode => p?.type === "project" && !!p.last_change_summary && !!p.last_change_at)
      .filter((p) => Date.parse(p.last_change_at!) >= w.start.getTime() && Date.parse(p.last_change_at!) < w.end.getTime())
      .map((p) => ({ project: p.title, text: p.last_change_summary!, at: p.last_change_at! }));
    const done = doneIn(week);
    const prevDone = doneIn(prev);
    const noted = notedIn(week);
    const prevNoted = notedIn(prev);
    if (hours === 0 && prevHours === 0 && !done.length && !prevDone.length && !noted.length && !prevNoted.length) continue;
    movement.push({
      id: n.id, title: n.title, type: n.type, under: n.type === "project" ? (goalOf(n)?.title ?? null) : null, under_id: n.type === "project" ? (goalOf(n)?.id ?? null) : null,
      target: n.type === "goal" ? n.weekly_hour_target : null, hours, prev_hours: prevHours, done, prev_done: prevDone, noted, prev_noted: prevNoted,
    });
  }
  // Each goal, most hours first, with the projects under it right after it; then projects under no goal that moved.
  const most = (a: Movement, b: Movement) => b.hours - a.hours || b.done.length - a.done.length || a.title.localeCompare(b.title);
  const goals = movement.filter((m) => m.type === "goal").sort(most);
  const projects = movement.filter((m) => m.type === "project").sort(most);
  const placed = new Set<string>();
  const ordered: Movement[] = [];
  for (const g of goals) {
    ordered.push(g);
    for (const p of projects) if (!placed.has(p.id) && p.under_id === g.id) (placed.add(p.id), ordered.push(p));
  }
  for (const p of projects) if (!placed.has(p.id)) ordered.push(p);

  const asWeek = (w: ReviewWeek): Week => ({ from: w.from, to: w.to, start: w.start, end: w.end, current: w.current });
  const habits: HabitChange[] = [];
  for (const n of graph.nodes.filter((x) => x.type === "habit" && x.status === "active").sort((a, b) => a.title.localeCompare(b.title))) {
    const per = new Map<Ymd, number>();
    for (const r of habitRows) if (r.intent_id === n.id) per.set(localYmd(tz, r.t), (per.get(localYmd(tz, r.t)) ?? 0) + 1);
    const hd: HabitDay[] = [];
    for (let d = prev.from; d <= week.to; d = addDays(d, 1)) hd.push({ date: d, logged: per.get(d) ?? 0, sensed: null });
    const frequency = n.frequency && n.frequency > 0 ? n.frequency : 1;
    const horizon = n.frequency_horizon ?? "day";
    const [p, w] = habitWeeks(hd, [asWeek(prev), asWeek(week)], frequency, horizon);
    // A daily habit's running week is out of the days begun so far, not the whole seven.
    const of = horizon === "day" ? week.days_begun : w!.of;
    habits.push({
      id: n.id, title: n.title, rhythm: horizon === "day" ? (frequency === 1 ? "daily" : `${frequency} a day`) : `${frequency} a week`, horizon,
      done: w!.done, of, logged: w!.logged, prev_done: p!.done, prev_of: p!.of, prev_logged: p!.logged,
    });
  }

  // When anything was last recorded: a commitment, or a project's dated written last change.
  const lastAt = new Map(lastRows.map((r) => [r.intent_id, r.at.getTime()]));
  for (const n of graph.nodes) {
    const at = n.type === "project" && n.last_change_summary && n.last_change_at ? Date.parse(n.last_change_at) : 0;
    if (at && at <= now.getTime() && at > (lastAt.get(n.id) ?? 0)) lastAt.set(n.id, at);
  }
  const lastUnder = (id: string) => Math.max(0, ...[...descendantSet(id, edges)].map((d) => lastAt.get(d) ?? 0));
  const quietSince = localDayStart(tz, addDays(today, -(QUIET_DAYS - 1))).getTime();
  const neglected: Neglected[] = graph.nodes
    .filter((n) => (n.type === "goal" || n.type === "project" || n.type === "habit") && n.status === "active" && Date.parse(n.created_at) < quietSince)
    .map((n) => ({ n, last: lastUnder(n.id) }))
    .filter(({ last }) => last < quietSince)
    .sort((a, b) => a.last - b.last || a.n.title.localeCompare(b.n.title))
    .map(({ n, last }) => ({ id: n.id, title: n.title, type: n.type as Neglected["type"], last: last ? new Date(last).toISOString() : null }));

  // ---- next steps: only while they are about now ----
  const thisWeek = calendarWeek(today, now, tz);
  const recent = week.from === thisWeek.from || week.from === addDays(thisWeek.from, -7);
  const next_steps = recent ? pickNextSteps(stepCandidates(graph, cards, edges, spans, lastAt, thisWeek, today, quietSince)) : [];

  // ---- mood and energy ----
  const patternDays = new Map<Ymd, number>();
  for (let d = patternFrom; d <= week.to && d <= today; d = addDays(d, 1)) {
    const { start, end: e } = localDayBounds(tz, d);
    patternDays.set(d, hoursBetween(spans, start.getTime(), Math.min(e.getTime(), now.getTime())));
  }
  const entries = checkins.map((c) => ({ day: localYmd(tz, new Date(c.t)), hm: localHm(tz, new Date(c.t)), mood: c.mood, energy: c.energy }));
  const patterns = checkinPatterns(entries, patternDays);

  const wk = (w: ReviewWeek) => ({ ...w, start: w.start.toISOString(), end: w.end.toISOString(), label: weekLabel(w.from, w.to) });
  return {
    week: wk(week),
    prev: wk(prev),
    totals,
    prev_totals: prevTotals,
    prev_same_point_hours: samePoint,
    days,
    gaps: explainGaps(days, prevTotals.hours),
    movement: ordered,
    habits,
    neglected,
    next_steps,
    patterns: { ...patterns, entries: entries.length, window: { from: patternFrom, to: week.to } },
    note: { slug: weekNoteSlug(week.from), version: note.version ?? null, body: note.body, destination: note.destination, unavailable: note.unavailable },
    today,
    now_hm: localHm(tz, now),
  };
}

/** Every candidate for the next steps, from the stored next actions and open tasks. */
function stepCandidates(
  graph: Graph, cards: Record<string, ProjectCard>, edges: Edge[], spans: ReviewSpan[], lastAt: Map<string, number>,
  week: ReviewWeek, today: Ymd, quietSince: number,
): StepCandidate[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const projectOf = (t: GraphNode) => t.parents.map((p) => byId.get(p.id)).find((p): p is GraphNode => p?.type === "project") ?? null;
  const out: StepCandidate[] = [];

  // Open tasks of the owner's with a due date: past due, or due in the next seven days.
  const soon = addDays(today, 6);
  for (const t of graph.nodes) {
    if (t.type !== "task" || t.status !== "active" || t.assignee !== "owner" || !t.due_local) continue;
    const p = projectOf(t);
    const base = { text: t.title, task_id: t.id, project_id: p?.id ?? null, project: p?.title ?? null };
    if (t.due_local < today) {
      out.push({ ...base, rule: "overdue", why: `Overdue: it was due ${dayLabel(t.due_local)}${t.due_local < addDays(today, -6) ? ` (${t.due_local})` : ""}.`, order: Date.parse(`${t.due_local}T00:00:00Z`) });
    } else if (t.due_local <= soon) {
      out.push({ ...base, rule: "due", why: t.due_local === today ? "Due today." : `Due ${dayLabel(t.due_local)}.`, order: Date.parse(`${t.due_local}T00:00:00Z`) });
    }
  }

  const lastUnder = (id: string) => Math.max(0, ...[...descendantSet(id, edges)].map((d) => lastAt.get(d) ?? 0));
  const step = (p: GraphNode) => cards[p.id]?.next_step ?? null;
  const openProjects = graph.nodes.filter((n) => n.type === "project" && n.status === "active");

  // A goal behind its weekly target this week: the next step of its open project that moved last.
  for (const g of graph.nodes) {
    if (g.type !== "goal" || g.status !== "active" || !g.weekly_hour_target || g.weekly_hour_target <= 0) continue;
    const set = descendantSet(g.id, edges);
    const hours = hoursBetween(spans.filter((s) => set.has(s.intentId)), week.start.getTime(), week.end.getTime());
    // Pro rata: a running week is behind when it is short of the days begun so far.
    const due = (g.weekly_hour_target * week.days_begun) / 7;
    if (hours >= due) continue;
    const projects = openProjects.filter((p) => set.has(p.id) && step(p)).sort((a, b) => lastUnder(b.id) - lastUnder(a.id) || a.title.localeCompare(b.title));
    const p = projects[0];
    if (!p) continue;
    const s = step(p)!;
    out.push({
      text: s.text, task_id: s.task_id, project_id: p.id, project: p.title, rule: "behind",
      why: `${g.title} has ${h1(hours)} of its ${h1(g.weekly_hour_target)} this week; this is the next step of ${p.title}, ${lastUnder(p.id) ? "the project under it that moved last" : "a project under it"}.`,
      order: -(due - hours),
    });
  }

  // A project nothing was recorded on for two weeks.
  for (const p of openProjects) {
    const s = step(p);
    const last = lastUnder(p.id);
    if (!s || last >= quietSince || Date.parse(p.created_at) >= quietSince) continue;
    out.push({
      text: s.text, task_id: s.task_id, project_id: p.id, project: p.title, rule: "quiet",
      why: last ? `Nothing was recorded on ${p.title} for two weeks; this is its next step.` : `Nothing has been recorded on ${p.title} yet; this is its next step.`,
      order: last,
    });
  }
  return out;
}

/**
 * The week's note, a wiki page at `weeks/<iso week>`: started on the first save (`base` null), then saved
 * through the same stale-base check as every page write, so an edit made in Notes or by the agent in the
 * meantime is refused rather than overwritten.
 */
export async function saveWeekNote(db: Sql, weekOf: Ymd, base: number | null, body: string, who: { via: "ui" | "agent" }, operationId?: string): Promise<{ slug: string; version: number }> {
  if (!isYmd(weekOf)) throw new BadInput(`bad date ${weekOf}`);
  const from = weekStart(weekOf);
  const slug = weekNoteSlug(from);
  try {
    if (base === null) {
      const p = await createPage(db, { slug, title: `Week ${isoWeek(from)}, ${weekLabel(from, addDays(from, 6))}`, body, ...who }, await selectedPageWriter(db, slug) ? operationId : undefined);
      return { slug, version: p.head_version };
    }
    const r = await updatePage(db, { slug, base, body, ...who }, await selectedPageWriter(db, slug) ? operationId : undefined);
    return { slug, version: r.page.version };
  } catch (err) {
    if (operationId && err instanceof Refused && err.code === "already-published") {
      return { slug, version: (err.detail as { version: number }).version };
    }
    throw err;
  }
}

/** Domain refusals are known outcomes. Only pending publication and lost
 * transport replies keep the original request for an identified retry. */
export async function saveWeekNoteOutcome(...args: Parameters<typeof saveWeekNote>) {
  try { return { status: "saved" as const, ...await saveWeekNote(...args) }; }
  catch (err) {
    if (err instanceof Refused || err instanceof BadInput) return {
      status: err instanceof Refused && err.code === "publication-pending" ? "pending" as const : "refused" as const,
      code: err instanceof Refused ? err.code : "bad-input", message: err.message,
    };
    throw err;
  }
}

async function readWeekNote(db: Tx, slug: string) {
  try {
    return await withPageRead(db, async (tx) => {
      const [p] = await tx<{ head_version: number; body: string }[]>`SELECT head_version, body FROM page WHERE slug = ${slug}`;
      return { version: p?.head_version ?? null, body: p?.body ?? "", destination: p ? pageDestination(tx, slug)?.path ?? null : null, unavailable: null as string | null };
    }, slug);
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    return { version: null, body: "", destination: null, unavailable: err.message };
  }
}
