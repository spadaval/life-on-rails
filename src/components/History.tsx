// Four weeks of a goal, project or habit, open beside Goals. A goal's weeks, the projects the hours came
// from, its sessions (each a link into Time), what got done, and the one next action. A habit's 28 days:
// what was logged, with what a sensor saw drawn apart and never counted, and a way to correct any day.
import { type ReactNode, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { GoalHistory, HabitHistory } from "../server/history.js";
import { habitFn, habitRemoveFn, saveIntentFn } from "../server/functions/graph.js";
import { Ago } from "./Ago.js";
import { shortDate } from "./format.js";

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<unknown>;

const hrs = (h: number) => (h <= 0 ? "0h" : h < 0.05 ? "<0.1h" : `${Math.round(h * 10) / 10}h`);
const span = (from: string, to: string) => {
  const [a, b] = [shortDate(from), shortDate(to)];
  return a.split(" ")[1] === b.split(" ")[1] ? `${a.split(" ")[0]}–${b}` : `${a} – ${b}`;
};
const weekday = (ymd: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${ymd}T12:00:00Z`));

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5" aria-label={title}>
      <h4 className="cond flex justify-between border-b border-line pb-1 text-small font-semibold text-mute">
        {title}
        {aside !== undefined ? <span className="font-sans text-small font-normal text-dim">{aside}</span> : null}
      </h4>
      {children}
    </section>
  );
}

/** Four weeks as bars on one scale, the target marked; the current week says it is still running. */
function WeekBars({ weeks, target }: { weeks: { from: string; to: string; current: boolean; value: number; label: string }[]; target: number | null }) {
  const top = Math.max(target ?? 0, ...weeks.map((w) => w.value), 0.0001);
  return (
    <ol className="mt-2 flex flex-col gap-1.5" data-weeks>
      {weeks.map((w) => (
        <li key={w.from} className="grid grid-cols-[92px_minmax(0,1fr)_86px] items-center gap-2.5 text-small" data-week={w.from}>
          <span className={w.current ? "text-txt" : "text-mute"}>{w.current ? "Last 7 days" : span(w.from, w.to)}</span>
          <span className="relative block h-[7px] bg-line">
            <span className={`absolute inset-y-0 left-0 ${w.current ? "bg-or" : "bg-or/55"}`} style={{ width: `${(w.value / top) * 100}%` }} />
            {target ? <span className="absolute -inset-y-[3px] w-px bg-txt/70" style={{ left: `${(target / top) * 100}%` }} title={`Target ${hrs(target)}`} /> : null}
          </span>
          <span className={`text-right tabular-nums ${w.value > 0 ? "text-txt" : "text-dim"}`}>{w.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function GoalHistoryView({ h, onSelect }: { h: GoalHistory; onSelect: (id: string) => void }) {
  const anything = h.total_hours > 0 || h.completed.length > 0 || h.last_progress;
  return (
    <div data-history="goal">
      <Section title="Four weeks" aside={h.target ? `target ${hrs(h.target)} a week` : `${hrs(h.total_hours)} in all`}>
        <WeekBars target={h.target} weeks={h.weeks.map((w) => ({ ...w, value: w.hours, label: hrs(w.hours) }))} />
        <dl className="mt-3 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-body">
          <dt className="cond text-small font-medium text-dim">Last progress</dt>
          <dd>
            {h.last_progress ? (
              <>
                {h.last_progress.what}: {h.last_progress.on_id === h.id ? h.last_progress.on : (
                  <button className="link" onClick={() => onSelect(h.last_progress!.on_id)}>{h.last_progress.on}</button>
                )}
                <span className="ml-2 text-small text-dim"><Ago iso={h.last_progress.at} /></span>
              </>
            ) : (
              <span className="text-dim">Nothing recorded yet</span>
            )}
          </dd>
          <dt className="cond text-small font-medium text-dim">Next action</dt>
          <dd data-next-action>
            {h.next_action ? (
              <>
                {h.next_action.task_id ? <button className="link text-left" onClick={() => onSelect(h.next_action!.task_id!)}>{h.next_action.text}</button> : h.next_action.text}
                {h.next_action.project && h.next_action.project_id !== h.id ? (
                  <span className="ml-2 text-small text-dim">
                    in <button className="link" onClick={() => onSelect(h.next_action!.project_id!)}>{h.next_action.project}</button>
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-dim">None yet. Add a task or a project's next step.</span>
            )}
          </dd>
        </dl>
      </Section>

      {h.contributors.length > 0 || h.other_hours > 0 ? (
        <Section title="Where the hours came from" aside="4 weeks · last 7 days">
          <ul className="mt-1" data-contributors>
            {h.contributors.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-2 py-1">
                <button className="min-w-0 text-left [overflow-wrap:anywhere] hover:text-or" onClick={() => onSelect(c.id)}>{c.title}</button>
                <span className="shrink-0 text-small text-mute tabular-nums">{hrs(c.hours)} · {hrs(c.week_hours)}</span>
              </li>
            ))}
            {h.other_hours > 0 ? (
              <li className="flex items-baseline justify-between gap-2 py-1 text-mute">
                <span>Under no project</span>
                <span className="shrink-0 text-small tabular-nums">{hrs(h.other_hours)}</span>
              </li>
            ) : null}
          </ul>
          <p className="mt-1 text-small text-dim">Time two projects share counts in each, and once in the total.</p>
        </Section>
      ) : null}

      {h.sessions.length > 0 ? (
        <Section title="Sessions" aside={h.sessions.length}>
          <ul className="mt-1" data-sessions>
            {h.sessions.map((s) => (
              <li key={`${s.start}-${s.intent_id}`} className="flex items-baseline gap-2.5 py-1">
                <span className="w-[122px] shrink-0 text-small whitespace-nowrap text-dim tabular-nums">{s.when}</span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {s.intent}
                  {s.note ? <span className="ml-1.5 text-small text-mute">{s.note}</span> : null}
                </span>
                <Link to={s.href.split("?")[0] as "/"} search={Object.fromEntries(new URLSearchParams(s.href.split("?")[1]))} className="link shrink-0 text-small">
                  In Time
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {h.completed.length > 0 ? (
        <Section title="Done in four weeks" aside={h.completed.length}>
          <ul className="mt-1" data-completed>
            {h.completed.map((c) => (
              <li key={c.id + c.at} className="flex items-baseline justify-between gap-2 py-1">
                <button className="min-w-0 text-left text-mute line-through decoration-dim [overflow-wrap:anywhere] hover:text-or" onClick={() => onSelect(c.id)}>{c.title}</button>
                <span className="shrink-0 text-small text-dim"><Ago iso={c.at} /></span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {!anything ? <p className="mt-3 text-small text-dim">No time, done tasks or logs in four weeks.</p> : null}
    </div>
  );
}

const SOURCES: { value: string; label: string }[] = [
  { value: "", label: "By its title" },
  { value: "movement", label: "Steps and workouts" },
  { value: "calls", label: "Calls that connected" },
  { value: "messages", label: "Messages sent to one person" },
  { value: "none", label: "None" },
];
const KIND_WORDS: Record<string, string> = { movement: "steps and workouts", calls: "calls", messages: "sent messages" };

export function HabitHistoryView({ h, today, act: run }: { h: HabitHistory; today: string; act: Act }) {
  const [picked, setPicked] = useState(today);
  // One write at a time: a second click while one runs does nothing, so a double click logs or removes once.
  const [busy, setBusy] = useState(false);
  const act: Act = async (fn, done) => {
    if (busy) return;
    setBusy(true);
    try {
      return await run(fn, done);
    } finally {
      setBusy(false);
    }
  };
  const day = h.days.find((d) => d.date === picked) ?? h.days[h.days.length - 1]!;
  const yesterday = h.days[h.days.length - 2];
  const weeks = h.weeks.map((w) => ({ ...w, cells: h.days.filter((d) => d.date >= w.from && d.date <= w.to) }));
  const log = (date: string) => act(() => habitFn({ data: { id: h.id, date } }), `Logged “${h.title}” on ${weekday(date)}.`);
  const unlog = (date: string) => act(() => habitRemoveFn({ data: { id: h.id, date } }), `Took back a log of “${h.title}” on ${weekday(date)}.`);
  return (
    <div data-history="habit">
      <Section title="Four weeks" aside={h.horizon === "day" ? `${h.frequency} a day` : `${h.frequency} a week, any days`}>
        <p className="mt-2 text-body" data-progress>
          <span className={h.progress.done >= h.progress.of ? "text-or" : ""}>{h.progress.label}</span>
        </p>
        <div className="mt-2 grid grid-cols-[repeat(7,minmax(0,1fr))_64px] gap-1" role="grid" aria-label="Logged days">
          {weeks.map((w) => (
            <div key={w.from} role="row" className="contents">
              {w.cells.map((d) => {
                const sel = d.date === day.date;
                return (
                  <button
                    key={d.date}
                    role="gridcell"
                    data-day={d.date}
                    data-logged={d.logged}
                    data-sensed={d.sensed ? "yes" : "no"}
                    aria-selected={sel}
                    title={`${weekday(d.date)}: ${d.logged ? `${d.logged} logged` : "not logged"}${d.sensed ? ` · sensed ${d.sensed} (not counted)` : ""}`}
                    onClick={() => setPicked(d.date)}
                    className={`relative flex h-8 items-center justify-center rounded-[2px] text-small tabular-nums ${
                      d.logged ? "bg-or/80 text-bg" : "bg-raised text-dim"
                    } ${sel ? "ring-1 ring-txt" : ""}`}
                  >
                    {Number(d.date.slice(8))}
                    {d.logged > 1 ? <span className="absolute top-0 right-0.5 text-small leading-none">×{d.logged}</span> : null}
                    {d.sensed ? <span className="absolute bottom-[3px] left-1/2 size-[4px] -translate-x-1/2 rounded-full border border-cy" aria-hidden /> : null}
                  </button>
                );
              })}
              <span className="self-center text-right text-small text-mute tabular-nums" data-week-done={w.from}>
                {w.done}/{w.of}{h.horizon === "day" ? " d" : ""}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-small text-dim">
          Filled: logged. {h.evidence ? <>Ring: the phone saw {KIND_WORDS[h.evidence]}; shown only, it never logs a day or counts toward the target.</> : "No sensor is shown for this habit."}
        </p>

        <div className="mt-3 rounded-sm bg-raised px-3 py-2" data-picked={day.date}>
          <p className="text-body">
            <span className="font-medium">{day.date === today ? "Today" : day.date === yesterday?.date ? "Yesterday" : weekday(day.date)}</span>
            <span className="ml-2 text-mute">{day.logged ? `${day.logged} logged` : "not logged"}</span>
          </p>
          {day.sensed ? <p className="text-small text-mute">Sensed: {day.sensed} <span className="text-dim">(not counted)</span></p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => log(day.date)}>{day.logged ? "Log again" : day.date === today ? "Did it" : "Log this day"}</button>
            {day.logged ? <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => unlog(day.date)}>Remove a log</button> : null}
            {day.date === today && yesterday && !yesterday.logged ? (
              <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => log(yesterday.date)}>Log yesterday</button>
            ) : null}
          </div>
        </div>
      </Section>

      <Section title="Evidence shown">
        <label className="mt-2 flex items-center gap-2 text-small text-mute">
          <select
            className="input max-w-[16rem]"
            disabled={busy}
            aria-label="Evidence shown beside this habit"
            value={h.evidence_source ?? ""}
            onChange={(e) =>
              act(
                () => saveIntentFn({ data: { id: h.id, type: "habit", title: h.title, evidenceSource: (e.target.value || null) as HabitHistory["evidence_source"] } }),
                e.target.value === "none" ? "No evidence is shown for it now." : "Evidence source saved.",
              )
            }
          >
            {SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
                {s.value === "" ? ` (${h.evidence_source === null && h.evidence ? KIND_WORDS[h.evidence] : "none"})` : ""}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="Logs" aside={h.logs.length}>
        {h.logs.length === 0 ? <p className="py-2 text-dim">No logs in four weeks.</p> : null}
        <ul className="mt-1" data-logs>
          {h.logs.map((l) => (
            <li key={l.id} className="flex items-baseline gap-2.5 py-1">
              <span className="w-[110px] shrink-0 text-small tabular-nums">{weekday(l.date)}</span>
              <span className="min-w-0 flex-1 text-small text-mute [overflow-wrap:anywhere]">
                {l.via === "agent" ? <span className="tag-agent mr-1.5">agent</span> : null}
                {l.memo}
              </span>
              <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => act(() => habitRemoveFn({ data: { id: h.id, commitmentId: l.id } }), `Removed the log of ${weekday(l.date)}.`)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
