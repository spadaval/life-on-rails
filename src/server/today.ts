// The view model behind Today (and `lor day`): one local day's planned lane,
// actual lane, what is running, and what is left of the day.
import type { Tx } from "../db/client.js";
import { type Ymd, addDays, localDayBounds, localTimeOnDay, localYmd } from "../shared/localTime.js";
import { type PhoneStats, phoneStats } from "./attribution/activity.js";
import { FILLS_ACTUAL_SQL } from "./attribution/fill.js";
import { type Span, attributionCoverage, subtractSpans } from "./attribution/intervals.js";
import { env } from "./env.js";
import { clockNow } from "./clock.js";

export interface PlannedEvent {
  calendar_id: string;
  event_id: string;
  title: string | null;
  t_start: string;
  t_end: string;
  all_day: boolean;
  /** False for free, focus-time, and similar entries: shown, but they do not fill the actual lane. */
  fills: boolean;
  html_link: string | null;
}

export interface BlockView {
  id: string;
  t_start: string;
  /** Null while running or paused. */
  t_end: string | null;
  paused_at: string | null;
  origin: string;
  title: string | null;
  intent_id: string | null;
  intent: string | null;
  /** False for fill nobody has labelled: it has a guessed label at most, and counts toward nothing. */
  committed: boolean;
  /** Who committed it (ui, agent, rule), when committed. */
  committed_via: string | null;
  commitment_id: string | null;
  /** A committed calendar block whose event has since moved or been cancelled. */
  mismatch: string | null;
}

export interface Gap {
  t_start: string;
  t_end: string;
  minutes: number;
  /** An open task that fits this stretch. No other gap is given the same one. */
  fits: string | null;
}

/** An open task a free stretch could go to, in the order they are offered (due soonest first). */
export interface GapTask {
  title: string;
  /** Null when the task has no estimate: it is taken to fit any stretch. */
  estimate_min: number | null;
}

export interface TodayView {
  date: Ymd;
  is_today: boolean;
  prev: Ymd;
  next: Ymd;
  now: string;
  timezone: string;
  wake_start: string;
  wake_end: string;
  /** Seconds left in the waking day, and the share of it that is left. */
  remaining_s: number;
  remaining_fraction: number;
  running: BlockView | null;
  planned: PlannedEvent[];
  actual: BlockView[];
  gaps: Gap[];
  /** When this local day starts and ends. */
  day_start: string;
  day_end: string;
  /** The share of the waking time gone by that is committed; null until a sensor fills the day. */
  coverage: number | null;
  /** Screen time, pickups, and glances on the phone this day; null with no phone data. */
  phone: PhoneStats | null;
}

interface BlockRow {
  id: string;
  t_start: Date;
  t_end: Date | null;
  paused_at: Date | null;
  origin: string;
  title: string | null;
  intent_id: string | null;
  intent: string | null;
  committed: boolean;
  commitment_id: string | null;
  committed_via: string | null;
  calendar_event_id: string | null;
  event_start: Date | null;
  event_end: Date | null;
  event_status: string | null;
}

async function loadBlocks(db: Tx, start: Date, end: Date): Promise<BlockRow[]> {
  return db<BlockRow[]>`
    SELECT b.id, b.t_start, b.t_end, b.paused_at, b.origin, b.title, b.intent_id, i.title AS intent, b.committed,
           b.commitment_id, c.via AS committed_via, b.calendar_event_id,
           e.t_start AS event_start, e.t_end AS event_end, e.status AS event_status
    FROM time_block b
    LEFT JOIN intent i ON i.id = b.intent_id
    LEFT JOIN commitment c ON c.id = b.commitment_id
    LEFT JOIN google_event e ON e.calendar_id = b.calendar_id AND e.event_id = b.calendar_event_id
    WHERE b.t_start < ${end} AND coalesce(b.t_end, 'infinity') > ${start}
    ORDER BY b.t_start`;
}

function toBlockView(b: BlockRow): BlockView {
  let mismatch: string | null = null;
  if (b.origin === "calendar" && b.committed && b.t_end) {
    if (!b.event_start || b.event_status === "cancelled") mismatch = "the event was cancelled";
    else if (b.t_start.getTime() < b.event_start.getTime() || b.t_end.getTime() > (b.event_end?.getTime() ?? 0)) mismatch = "the event moved";
  }
  return {
    id: b.id,
    t_start: b.t_start.toISOString(),
    t_end: b.t_end?.toISOString() ?? null,
    paused_at: b.paused_at?.toISOString() ?? null,
    origin: b.origin,
    title: b.title,
    intent_id: b.intent_id,
    intent: b.intent,
    committed: b.committed,
    committed_via: b.committed_via,
    commitment_id: b.commitment_id,
    mismatch,
  };
}

const clip = (s: Span, lo: number, hi: number): Span => ({ t: Math.max(s.t, lo), tEnd: Math.min(s.tEnd, hi) });

/** How much of a stretch of waking time that has already happened is committed. */
async function coverageOf(db: Tx, from: Date, to: Date): Promise<number | null> {
  const lo = from.getTime();
  const hi = to.getTime();
  if (!(hi > lo)) return null;
  // Coverage of all waking time only means something once a sensor fills it.
  const hasActivity = await db`SELECT 1 FROM time_block WHERE origin = 'auto_activity' LIMIT 1`;
  if (hasActivity.length === 0) return null;
  const blocks = await db<{ t_start: Date; t_end: Date }[]>`
    SELECT t_start, t_end FROM time_block WHERE committed AND t_end IS NOT NULL AND t_start < ${to} AND t_end > ${from}`;
  return attributionCoverage(blocks.map((b) => clip({ t: b.t_start.getTime(), tEnd: b.t_end.getTime() }, lo, hi)), lo, hi) ?? null;
}

export function wakeWindow(date: Ymd): { start: Date; end: Date } {
  const start = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_START);
  let end = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_END);
  if (end.getTime() <= start.getTime()) end = localTimeOnDay(env.LOR_TZ, addDays(date, 1), env.LOR_WAKE_END);
  return { start, end };
}

/** How much of today's waking time gone by is committed, for the status page. */
export async function todayMeasures(db: Tx, now = clockNow()): Promise<{ coverage: number | null }> {
  const wake = wakeWindow(localYmd(env.LOR_TZ, now));
  return { coverage: await coverageOf(db, wake.start, new Date(Math.min(now.getTime(), wake.end.getTime()))) };
}

const MIN_GAP_MIN = 15;

export async function getToday(db: Tx, date: Ymd, now = clockNow()): Promise<TodayView> {
  const tz = env.LOR_TZ;
  const { start, end } = localDayBounds(tz, date);
  const wake = wakeWindow(date);
  const isToday = localYmd(tz, now) === date;

  const events = await db<{ calendar_id: string; event_id: string; title: string | null; t_start: Date; t_end: Date; all_day: boolean; fills: boolean; html_link: string | null }[]>`
    SELECT e.calendar_id, e.event_id, e.title, e.t_start, e.t_end, e.all_day, e.html_link,
           (${db.unsafe(FILLS_ACTUAL_SQL)}) AS fills
    FROM google_event e
    WHERE e.t_start < ${end} AND e.t_end > ${start} AND e.status <> 'cancelled'
      AND coalesce(e.self_response, '') <> 'declined'
    ORDER BY e.all_day DESC, e.t_start`;
  const blocks = (await loadBlocks(db, start, end)).map(toBlockView);
  const running = (await db<{ id: string }[]>`SELECT id FROM time_block WHERE t_end IS NULL`)[0];
  const runningView = running ? (blocks.find((b) => b.id === running.id) ?? (await loadBlocks(db, new Date(0), new Date(8.64e15))).map(toBlockView).find((b) => b.id === running.id) ?? null) : null;

  // How the day has gone so far, over the waking time that has passed.
  const upTo = new Date(Math.min(now.getTime(), wake.end.getTime()));
  const coverage = await coverageOf(db, wake.start, upTo);

  // Free stretches left today: between now and the end of the waking day, outside events.
  const gaps: Gap[] = [];
  if (isToday && now.getTime() < wake.end.getTime()) {
    const from = Math.max(now.getTime(), wake.start.getTime());
    const busy = events.filter((e) => e.fills).map((e) => ({ t: e.t_start.getTime(), tEnd: e.t_end.getTime() }));
    const free = subtractSpans([{ t: from, tEnd: wake.end.getTime() }], busy);
    gaps.push(...assignGapTasks(free, free.length > 0 ? await gapTasks(db) : []));
  }

  const sessions = await db<{ id: string; t_start: Date; t_end: Date; app: string | null; title: string | null; device: string }[]>`
    SELECT id, t_start, t_end, app, title, device FROM observation
    WHERE kind = 'app' AND t_end IS NOT NULL AND t_start < ${end} AND t_end > ${start}`;
  const phone = sessions.length > 0
    ? phoneStats(sessions.map((s) => ({ id: s.id, t: s.t_start.getTime(), tEnd: s.t_end.getTime(), app: s.app ?? "", name: s.title ?? s.app ?? "app", device: s.device })), start.getTime(), end.getTime())
    : null;

  const wakeSeconds = (wake.end.getTime() - wake.start.getTime()) / 1000;
  const remaining = isToday ? Math.max(0, (wake.end.getTime() - Math.max(now.getTime(), wake.start.getTime())) / 1000) : 0;
  return {
    date,
    is_today: isToday,
    prev: addDays(date, -1),
    next: addDays(date, 1),
    now: now.toISOString(),
    timezone: tz,
    wake_start: wake.start.toISOString(),
    wake_end: wake.end.toISOString(),
    remaining_s: Math.round(remaining),
    remaining_fraction: wakeSeconds > 0 ? remaining / wakeSeconds : 0,
    running: runningView,
    planned: events.map((e) => ({
      calendar_id: e.calendar_id, event_id: e.event_id, title: e.title, t_start: e.t_start.toISOString(),
      t_end: e.t_end.toISOString(), all_day: e.all_day, fills: e.fills, html_link: e.html_link,
    })),
    actual: blocks,
    gaps,
    day_start: start.toISOString(),
    day_end: end.toISOString(),
    coverage,
    phone,
  };
}

/**
 * The free stretches long enough to use, in time order. Each gets the first task (in the order given) whose estimate
 * fits its length and that no earlier stretch took.
 */
export function assignGapTasks(free: Span[], tasks: GapTask[]): Gap[] {
  const taken = new Set<number>();
  const gaps: Gap[] = [];
  for (const g of [...free].sort((a, b) => a.t - b.t)) {
    const minutes = Math.round((g.tEnd - g.t) / 60_000);
    if (minutes < MIN_GAP_MIN) continue;
    const i = tasks.findIndex((task, j) => !taken.has(j) && (task.estimate_min === null || task.estimate_min <= minutes));
    if (i >= 0) taken.add(i);
    gaps.push({ t_start: new Date(g.t).toISOString(), t_end: new Date(g.tEnd).toISOString(), minutes, fits: i >= 0 ? tasks[i]!.title : null });
  }
  return gaps;
}

/** All the owner's open tasks, due soonest first, then those with no due date. Not limited: any one of them may be the only one that fits. */
async function gapTasks(db: Tx): Promise<GapTask[]> {
  const rows = await db<{ title: string; estimate_hours: number | null }[]>`
    SELECT title, estimate_hours FROM intent WHERE type = 'task' AND status = 'active' AND assignee = 'owner' AND NOT system
    ORDER BY due_at NULLS LAST, created_at`;
  return rows.map((r) => ({ title: r.title, estimate_min: r.estimate_hours === null ? null : Math.round(r.estimate_hours * 60) }));
}

const hm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

export function phoneLine(p: PhoneStats): string {
  const h = Math.floor(p.screen_s / 3600);
  const m = Math.round((p.screen_s % 3600) / 60);
  const top = p.top.map((a) => `${a.name} ${Math.round(a.s / 60)}m`).join(", ");
  return `${h}h ${m}m on screen, picked up ${p.pickups} times, ${p.glances} of them glances under two minutes${top ? ` (most: ${top})` : ""}`;
}

/** The day as text, with the ids the agent needs to act on a block. */
export function renderToday(t: TodayView): string {
  const out: string[] = [`# ${t.date}${t.is_today ? " (today)" : ""}, ${t.timezone}`, ""];
  if (t.is_today) {
    const h = Math.floor(t.remaining_s / 3600);
    const m = Math.round((t.remaining_s % 3600) / 60);
    out.push(`Left in the waking day: ${h}h ${m}m.`, "");
  }
  if (t.running) {
    const state = t.running.paused_at ? "paused" : "running";
    out.push(`Timer ${state} since ${hm(t.running.t_start, t.timezone)}: ${t.running.intent ?? "Uncategorized"}${t.running.title ? ` — ${t.running.title}` : ""} (block ${t.running.id})`, "");
  }
  out.push("## Planned", "");
  if (t.planned.length === 0) out.push("Nothing on the calendar.");
  for (const e of t.planned) {
    const when = e.all_day ? "all day" : `${hm(e.t_start, t.timezone)}–${hm(e.t_end, t.timezone)}`;
    out.push(`- ${when} ${e.title ?? "(no title)"}${e.fills ? "" : " (does not count as time spent)"}`);
  }
  out.push("", "## Actual", "");
  if (t.actual.length === 0) out.push("No blocks.");
  for (const b of t.actual) {
    const when = `${hm(b.t_start, t.timezone)}–${b.t_end ? hm(b.t_end, t.timezone) : "now"}`;
    const what = [b.intent ?? "unlabelled", b.title].filter(Boolean).join(" — ");
    const state = b.committed
      ? `counted${b.committed_via && b.committed_via !== "ui" ? `, by ${b.committed_via}` : ""}`
      : b.t_end
        ? "not counted"
        : "running";
    out.push(`- ${when} [${b.origin}] ${what} (${state}; block ${b.id})${b.mismatch ? ` — ${b.mismatch}` : ""}`);
  }
  if (t.gaps.length > 0) {
    out.push("", "## Free stretches left", "");
    for (const g of t.gaps) out.push(`- ${hm(g.t_start, t.timezone)}–${hm(g.t_end, t.timezone)} (${g.minutes} min)${g.fits ? `, could go to: ${g.fits}` : ""}`);
  }
  if (t.phone) out.push("", `Phone: ${phoneLine(t.phone)}.`);
  return out.join("\n") + "\n";
}
