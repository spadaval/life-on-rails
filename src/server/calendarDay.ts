// The calendar is a read of the local mirror. Reserving time on a calendar
// and earning counted time are separate decisions (e.g. busy focus time).
import type { Tx } from "../db/client.js";
import { addDays, localDayBounds, localTimeOnDay, localYmd, type Ymd } from "../shared/localTime.js";
import { FILLS_ACTUAL_SQL } from "./attribution/fill.js";
import { subtractSpans } from "./attribution/intervals.js";
import { env } from "./env.js";
import { pollWindow } from "./google/calendarSync.js";

export function wakeWindow(date: Ymd): { start: Date; end: Date } {
  const start = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_START);
  let end = localTimeOnDay(env.LOR_TZ, date, env.LOR_WAKE_END);
  if (end <= start) end = localTimeOnDay(env.LOR_TZ, addDays(date, 1), env.LOR_WAKE_END);
  return { start, end };
}

interface EventRow {
  calendar_id: string;
  event_id: string;
  title: string | null;
  t_start: Date;
  t_end: Date;
  all_day: boolean;
  fills: boolean;
  busy: boolean;
  html_link: string | null;
}

export function plannedEvents(db: Tx, start: Date, end: Date) {
  return db<EventRow[]>`
    SELECT e.calendar_id, e.event_id, e.title, e.t_start, e.t_end, e.all_day, e.html_link,
           (${db.unsafe(FILLS_ACTUAL_SQL)}) AS fills,
           NOT e.all_day AND e.transparency <> 'transparent' AND e.event_type <> 'workingLocation' AS busy
    FROM google_event e
    WHERE e.t_start < ${end} AND e.t_end > ${start} AND e.status <> 'cancelled'
      AND coalesce(e.self_response, '') <> 'declined'
    ORDER BY e.all_day DESC, e.t_start, e.t_end, e.calendar_id, e.event_id`;
}

export function calendarGaps(events: EventRow[], start: number, end: number) {
  return subtractSpans([{ t: start, tEnd: end }], events.filter((e) => e.busy).map((e) => ({ t: +e.t_start, tEnd: +e.t_end })));
}

export async function calendarSource(db: Tx, start: Date, end: Date, now: Date) {
  const rows = await db<{ polled: Date | null; failed: boolean }[]>`
    SELECT last_polled_at AS polled, last_error IS NOT NULL AS failed FROM google_sync_state
    WHERE last_polled_at IS NOT NULL OR last_error IS NOT NULL`;
  const polls = rows.flatMap((r) => r.polled ? [r.polled] : []).sort((a, b) => +b - +a);
  const latest = polls[0];
  const outside = polls.some((poll) => {
    const window = pollWindow(poll, env.LOR_TZ);
    return start < window.from || end > window.to;
  });
  const stale = polls.some((poll) => +now - +poll > env.LOR_CALENDAR_POLL_S * 2000);
  const status = !latest ? "unavailable" : rows.some((r) => r.failed || !r.polled) ? "partial"
    : outside ? "outside" : stale ? "stale" : "current";
  return { status, last: latest?.toISOString() ?? null };
}

export async function calendarDay(db: Tx, date: Ymd, now: Date) {
  const timezone = env.LOR_TZ;
  const { start, end } = localDayBounds(timezone, date);
  const wake = wakeWindow(date);
  const until = wake.end > end ? wake.end : end;
  const today = localYmd(timezone, now);
  // Deadlines belong to the civil day, even when the waking window runs past midnight.
  const [events, source, tasks] = await Promise.all([
    plannedEvents(db, start, until),
    calendarSource(db, start, until, now),
    date < today ? [] : db<{ id: string; title: string; waiting: boolean }[]>`
      SELECT id, title, status = 'waiting' AS waiting FROM intent
      WHERE type = 'task' AND assignee = 'owner' AND status IN ('active', 'waiting')
        AND due_at >= ${start} AND due_at < ${end}
      ORDER BY due_at, title, id`,
  ]);
  const gaps = calendarGaps(events, +wake.start, +wake.end);
  return {
    date, timezone, source, tasks, now: now.toISOString(), today,
    prev: addDays(date, -1), next: addDays(date, 1), start: +start, end: +end,
    wakeStart: +wake.start, wakeEnd: +wake.end,
    events: events.filter((e) => !e.all_day || e.t_start < end).map((e) => ({
      id: [e.calendar_id, e.event_id].join("/"), title: e.title || "Untitled event",
      start: +e.t_start, end: +e.t_end, busy: e.busy, allDay: e.all_day,
      link: e.html_link?.startsWith("https://") ? e.html_link : null,
    })),
    gaps,
  };
}
