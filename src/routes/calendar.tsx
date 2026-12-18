import { useEffect } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { useNow } from "../components/clock.js";
import { ago, duration, shortDate } from "../components/format.js";
import { PageHead, Panel } from "../components/ui.js";
import { getCalendarFn } from "../server/functions/today.js";
import { GlobalActions } from "./__root.js";

export const Route = createFileRoute("/calendar")({
  validateSearch: (search) => z.object({ date: z.string().optional() }).parse(search),
  loaderDeps: ({ search }) => ({ date: search.date }),
  loader: ({ deps }) => getCalendarFn({ data: deps }),
  component: Calendar,
});

function Calendar() {
  const day = Route.useLoaderData();
  const now = useNow(20_000, day.now);
  const router = useRouter();
  const navigate = Route.useNavigate();
  const future = day.date > day.today;
  const today = day.date === day.today;
  const tomorrow = day.prev === day.today;
  const title = future ? (tomorrow ? "Tomorrow’s plan" : "Plan")
    : today ? "Today" : day.next === day.today ? "Yesterday" : "Schedule";
  useEffect(() => {
    const id = setInterval(() => void router.invalidate(), 60_000);
    return () => clearInterval(id);
  }, [router]);

  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(day.date));
  const hm = new Intl.DateTimeFormat("en-GB", { timeZone: day.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const time = (ms: number) => hm.format(ms) + (ms < day.start ? " (earlier)" : ms >= day.end ? " (next day)" : "");
  const allDay = day.events.filter((e) => e.allDay);
  const timed = day.events.filter((e) => !e.allDay);
  const { status, last } = day.source;
  const warning = status === "outside" ? "Outside the last sync window. Events may be missing."
    : status === "unavailable" ? "No calendar sync recorded."
    : status === "partial" ? "Some calendars could not sync."
    : status === "stale" ? "Calendar sync is late." : null;
  const showGaps = status === "current" || status === "stale";
  const rows = [
    ...timed.map((event) => ({ start: event.start, end: event.end, event })),
    ...(showGaps ? day.gaps.map((g) => ({ start: g.t, end: g.tEnd, event: null })) : []),
  ].sort((a, b) => a.start - b.start);
  const position = (ms: number) => 100 * (ms - day.wakeStart) / (day.wakeEnd - day.wakeStart);
  return (
    <div className="space-y-5 pb-4">
      <PageHead title="Calendar" sub={date}>
        <GlobalActions />
      </PageHead>
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/calendar" search={{ date: day.prev }} className="btn btn-secondary">Previous day</Link>
        <Link to="/calendar" className={`btn ${today ? "btn-quiet text-or" : "btn-secondary"}`}>Today</Link>
        <Link to="/calendar" search={{ date: day.next }} className="btn btn-secondary">Next day</Link>
        {/* A native date input emits intermediate dates as each segment is typed. */}
        <form className="flex items-center gap-2" onSubmit={(e) => {
          e.preventDefault();
          const date = new FormData(e.currentTarget).get("date");
          if (typeof date === "string" && date !== day.date) void navigate({ search: { date } });
        }}>
          <input
            key={day.date} type="date" name="date" aria-label="Calendar date" className="input w-auto"
            defaultValue={day.date} min="1000-01-01" max="9999-12-31" required
          />
          <button type="submit" className="btn btn-secondary">Go</button>
        </form>
        <span className="ml-auto text-small text-mute">{day.timezone}</span>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-small text-mute">
        <span>Google Calendar{last ? ` · last sync ${ago(last, now)}` : ""}</span>
        {warning ? <span role="status">{warning} <Link className="link" to="/status">Check status</Link></span> : null}
      </div>
      <div className={`grid items-start gap-5 ${today || future ? "xl:grid-cols-[minmax(0,1fr)_minmax(16rem,28%)]" : ""}`}>
        <Panel title={title} aside={!future ? <Link className="link" to="/" search={{ view: "time", date: day.date }}>Review actual time</Link> : null}>
          {allDay.length ? (
            <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-line py-3">
              <span className="text-small text-mute">All day</span>
              {allDay.map((event) => <span key={event.id} className="wrap-anywhere">{event.title}</span>)}
            </div>
          ) : null}
          {showGaps ? (
            <div className="my-4">
              <div className="flex justify-between text-small text-mute tabular-nums">
                <span>{time(day.wakeStart)}</span>
                <span>{status === "stale" ? "Gaps at last sync" : "Waking hours"}</span>
                <span>{time(day.wakeEnd)}</span>
              </div>
              <div aria-hidden className="relative my-2 h-3 overflow-hidden bg-cy/75">
                {day.gaps.map((g) => <div key={g.t} className="absolute inset-y-0 bg-well" style={{ left: position(g.t) + "%", right: 100 - position(g.tEnd) + "%" }} />)}
                {now >= day.wakeStart && now < day.wakeEnd ? <div className="absolute inset-y-0 w-0.5 bg-or" style={{ left: position(now) + "%" }} /> : null}
              </div>
            </div>
          ) : null}
          {!timed.length ? <p className="py-3 text-mute">{warning ? "No timed events on file." : "No timed events."}</p> : null}
          <ol aria-label="Schedule">
            {rows.map(({ start, end, event }) => {
              const active = !future && start <= now && now < end;
              const past = end <= now;
              const length = duration((end - start) / 1000);
              return (
                <li key={event?.id ?? start} className={`grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 border-t border-line px-2 py-3 sm:grid-cols-[12rem_1fr_auto] sm:gap-x-6 ${active ? "row-sel" : past ? "text-mute" : ""}`}>
                  <span className={`tabular-nums ${active ? "text-or" : event && !past ? "text-cy" : "text-mute"}`}>
                    {time(start)}–{time(end)}
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    {event ? (
                      <>
                        {event.link ? <a className="text-lead hover:underline" target="_blank" rel="noreferrer" href={event.link}>{event.title}</a> : <span className="text-lead">{event.title}</span>}
                        {!event.busy ? <span className="ml-3 text-small text-mute">Marked free</span> : null}
                      </>
                    ) : <span className="text-mute">{past ? `${length} gap` : active ? "Open" : `${length} open`}{status === "stale" ? " at last sync" : ""}</span>}
                  </span>
                  <span className={`text-small empty:hidden max-sm:col-start-2 ${active ? "text-or" : "text-mute"}`}>{active ? `Now · ${duration((end - now) / 1000)} left` : event ? length : ""}</span>
                </li>
              );
            })}
          </ol>
        </Panel>
        {today || future ? (
          <Panel title={today ? "Due today" : tomorrow ? "Due tomorrow" : `Due ${shortDate(day.date)}`}>
            {day.tasks.length ? (
              <ul className="divide-y divide-line">
                {day.tasks.map((task) => (
                  <li key={task.id}>
                    <Link to="/goals" search={{ id: task.id }} className="block py-3 wrap-anywhere hover:underline">
                      {task.title}
                      {task.waiting ? <span className="ml-3 text-small text-mute">Waiting</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-mute">No open tasks due.</p>}
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
