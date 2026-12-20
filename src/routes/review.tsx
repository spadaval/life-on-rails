// The weekly review (lor-0j7o): a local week, Monday to Sunday, beside the one before, read when opened.
// Nothing here is a form to fill in. Mood and energy are optional entries the owner may add or correct;
// nothing asks for them and nothing scores them. The week's note is a wiki page, `weeks/<iso week>`.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, createFileRoute, useBlocker, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { Ago } from "../components/Ago.js";
import { hoursAmount } from "../components/format.js";
import { Notice, PageHead, Panel } from "../components/ui.js";
import { addCheckinFn, getReviewFn, removeCheckinFn, saveWeekNoteFn, updateCheckinFn } from "../server/functions/review.js";
import { pageHeadFn } from "../server/functions/memory.js";
import { GlobalActions } from "./__root.js";

export const Route = createFileRoute("/review")({
  validateSearch: (search) => z.object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(search),
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: ({ deps }) => getReviewFn({ data: { week: deps.week } }),
  component: Review,
});

type Data = Awaited<ReturnType<typeof getReviewFn>>;
type Day = Data["days"][number];
type Entry = Day["checkins"][number];
type Act = (fn: () => Promise<unknown>, done: string) => Promise<boolean>;

const hrs = (h: number) => `${hoursAmount(h)}h`;
const addDays = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
};

/** "+1.5h" or "−0.5h" against the week before; "same" within a few minutes. */
function delta(now: number, before: number): string {
  const d = Math.round((now - before) * 10) / 10;
  if (Math.abs(d) < 0.1) return "same as the week before";
  return `${d > 0 ? "+" : "−"}${hoursAmount(Math.abs(d))}h on the week before`;
}

function Review() {
  const r = Route.useLoaderData();
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act: Act = async (fn, done) => {
    setBusy(true);
    try {
      await fn();
      setNotice(done);
      await router.invalidate();
      return true;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const thisWeek = r.today;
  const isThisWeek = r.week.current;
  const nextFrom = addDays(r.week.from, 7);

  return (
    <div className="space-y-[22px] pb-4" data-review={r.week.from}>
      <PageHead title="Weekly review" sub={`Calendar week · Mon–Sun · ${r.week.label}${isThisWeek ? `, ${r.week.days_begun} of 7 days so far` : ""}`}>
        <nav className="flex items-center gap-1.5" aria-label="Weeks">
          <Link to="/review" search={{ week: r.prev.from }} className="btn btn-secondary btn-sm" data-week-prev>
            ← {r.prev.iso.slice(5)}
          </Link>
          {isThisWeek ? null : (
            <>
              <Link to="/review" search={{ week: nextFrom > thisWeek ? undefined : nextFrom }} className="btn btn-secondary btn-sm" data-week-next>
                {nextFrom > thisWeek ? "This week" : `${weekIso(nextFrom, r)} →`}
              </Link>
              <Link to="/review" search={{}} className="btn btn-quiet btn-sm">This week</Link>
            </>
          )}
        </nav>
        <GlobalActions />
      </PageHead>
      <Notice text={notice} onClose={() => setNotice(null)} />

      <Totals r={r} />
      <ByDay r={r} act={act} busy={busy} />

      <div className="grid gap-[22px] lg:grid-cols-2">
        <Moved r={r} />
        <div className="space-y-[22px]">
          {r.next_steps.length > 0 ? <NextSteps r={r} /> : null}
          <Habits r={r} />
          {r.neglected.length > 0 ? <Quiet r={r} /> : null}
        </div>
      </div>

      <div className="grid gap-[22px] lg:grid-cols-2">
        <MoodEnergy key={`mood-${r.week.from}`} r={r} act={act} busy={busy} />
        <WeekNote key={`note-${r.week.from}`} r={r} onSaved={(t) => setNotice(t)} />
      </div>
    </div>
  );
}

/** The ISO week of a Monday, for a link's words: only the week label is known for the shown weeks. */
function weekIso(from: string, r: Data) {
  return from === r.week.from ? r.week.iso.slice(5) : from === r.prev.from ? r.prev.iso.slice(5) : from.slice(5);
}

function Totals({ r }: { r: Data }) {
  const t = r.totals;
  const p = r.prev_totals;
  const before = r.prev_same_point_hours ?? p.hours;
  return (
    <Panel title="The week" aside={`against ${r.prev.label}`}>
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3" data-totals>
        <div>
          <p className="cond text-title font-semibold text-or tabular-nums" data-total-hours>{hrs(t.hours)}</p>
          <p className="text-small text-mute">
            counted{r.prev_same_point_hours !== null ? `; ${hrs(before)} by this point the week before (${hrs(p.hours)} in all)` : `; ${hrs(p.hours)} the week before`}
          </p>
          <p className="text-small text-dim">{delta(t.hours, before)}</p>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-body" data-sources>
          <dt className="text-mute">Your timer and edits</dt>
          <dd className="text-right tabular-nums">{hrs(t.by_source.owner)}</dd>
          <dt className="text-cy/85">Inferred or labelled by the agent</dt>
          <dd className="text-right tabular-nums">{hrs(t.by_source.agent)}</dd>
          <dt className="text-mute">Your auto rules</dt>
          <dd className="text-right tabular-nums">{hrs(t.by_source.rule)}</dd>
        </dl>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-body" data-outcomes>
          <dt className="text-mute">Tasks you finished</dt>
          <dd className="text-right tabular-nums">{t.tasks_done.owner} <span className="text-small text-dim">({p.tasks_done.owner})</span></dd>
          <dt className="text-cy/85">Tasks the agent finished</dt>
          <dd className="text-right tabular-nums">{t.tasks_done.agent} <span className="text-small text-dim">({p.tasks_done.agent})</span></dd>
          <dt className="text-mute">Habit logs</dt>
          <dd className="text-right tabular-nums">{t.habit_logs} <span className="text-small text-dim">({p.habit_logs})</span></dd>
        </dl>
      </div>
      {r.gaps.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-small text-mute" data-gaps>
          {r.gaps.map((g) => (
            <li key={g.text}>
              {g.text}
              {g.dates.length > 0 ? (
                <span className="ml-1.5">
                  {g.dates.map((d) => (
                    <Link key={d} to="/" search={{ view: "time", date: d }} className="link mr-1.5">{dayWord(d, r)}</Link>
                  ))}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-small text-dim">In brackets, the week before. Counted time is committed time only; sensed time nobody labelled is not in it.</p>
    </Panel>
  );
}

const dayWord = (d: string, r: Data) => r.days.find((x) => x.date === d)?.label ?? d;

function ByDay({ r, act, busy }: { r: Data; act: Act; busy: boolean }) {
  const top = Math.max(1, ...r.days.map((d) => d.hours + d.uncounted_hours));
  return (
    <Panel title="Day by day" aside="counted · sensed, not counted · mood and energy">
      <ol data-days>
        {r.days.map((d) => (
          <li key={d.date} className={`grid grid-cols-[64px_1fr] gap-x-3 border-b border-line py-2 last:border-0 md:grid-cols-[64px_minmax(160px,1fr)_minmax(0,1.6fr)] ${d.future ? "opacity-50" : ""}`} data-day={d.date}>
            <Link to="/" search={{ view: "time", date: d.date }} className="cond pt-0.5 text-small font-semibold text-mute hover:text-or">{d.label}</Link>
            <div className="min-w-0">
              {d.future ? (
                <span className="text-small text-dim">Not begun</span>
              ) : (
                <>
                  <span className="relative mt-1.5 block h-[6px] bg-line" title={`${hrs(d.hours)} counted, ${hrs(d.uncounted_hours)} sensed and not counted`}>
                    <span className="absolute inset-y-0 left-0 bg-or/85" style={{ width: `${(d.hours / top) * 100}%` }} />
                    <span className="absolute inset-y-0 bg-dim/40" style={{ left: `${(d.hours / top) * 100}%`, width: `${(d.uncounted_hours / top) * 100}%` }} />
                  </span>
                  <span className="mt-1 block text-small text-mute tabular-nums">
                    {d.hours > 0 ? hrs(d.hours) : "No counted time"}
                    {d.by_source.agent > 0 ? <span className="text-cy/85"> · agent {hrs(d.by_source.agent)}</span> : null}
                    {d.uncounted_hours >= 0.05 ? <span className="text-dim"> · {hrs(d.uncounted_hours)} not counted</span> : null}
                    {d.hours === 0 && d.uncounted_hours === 0 ? <span className="text-dim"> · {d.phone_records ? `${d.phone_records} phone records` : "nothing from the phone"}</span> : null}
                  </span>
                </>
              )}
            </div>
            <div className="col-start-2 min-w-0 space-y-1 md:col-start-auto">
              {d.habit_logs > 0 || d.done.length > 0 ? (
                <p className="text-small text-mute [overflow-wrap:anywhere]">
                  {d.habit_logs > 0 ? <span>{d.habit_logs} habit {d.habit_logs === 1 ? "log" : "logs"}</span> : null}
                  {d.habit_logs > 0 && d.done.length > 0 ? " · " : null}
                  {d.done.map((t, i) => (
                    <span key={t.id + i} className={t.by === "agent" ? "text-cy/85" : ""}>
                      {i > 0 ? ", " : "Done: "}
                      {t.title}
                      {t.by === "agent" ? " (agent)" : ""}
                    </span>
                  ))}
                </p>
              ) : null}
              {d.checkins.map((c) => <EntryRow key={c.id} c={c} act={act} busy={busy} />)}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function EntryRow({ c, act, busy }: { c: Entry; act: Act; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <EntryForm
        initial={{ date: c.date, time: c.hm, mood: c.mood, energy: c.energy, note: c.note ?? "" }}
        busy={busy}
        submit="Save"
        onCancel={() => setEditing(false)}
        onRemove={() => void act(() => removeCheckinFn({ data: { id: c.id } }), "Removed the entry.")}
        onSubmit={async (v) => {
          if (await act(() => updateCheckinFn({ data: { id: c.id, ...v } }), "Corrected the entry.")) setEditing(false);
        }}
      />
    );
  }
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-small" data-checkin={c.id}>
      <span className="text-dim tabular-nums">{c.hm}</span>
      {c.mood !== null ? <span className="chip">mood {c.mood}</span> : null}
      {c.energy !== null ? <span className="chip">energy {c.energy}</span> : null}
      {c.note ? <span className="min-w-0 text-mute [overflow-wrap:anywhere]">{c.note}</span> : null}
      <button className="link text-small" onClick={() => setEditing(true)}>Correct</button>
    </p>
  );
}

interface EntryValue {
  date: string;
  time: string;
  mood: number | null;
  energy: number | null;
  note: string;
}

function Level({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[52px] text-small text-mute">{label}</span>
      <span className="seg" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(value === n ? null : n)}>{n}</button>
        ))}
      </span>
    </div>
  );
}

function EntryForm({ initial, busy, submit, onSubmit, onCancel, onRemove }: {
  initial: EntryValue;
  busy: boolean;
  submit: string;
  onSubmit: (v: { date: string; time: string; mood: number | null; energy: number | null; note: string | null }) => void | Promise<void>;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [v, setV] = useState(initial);
  const empty = v.mood === null && v.energy === null;
  return (
    <form
      className="space-y-2 rounded-sm border border-edge bg-well p-2.5"
      data-entry-form
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) void onSubmit({ ...v, note: v.note.trim() || null });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input type="date" className="input w-auto" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} aria-label="Day" />
        <input type="time" className="input w-auto" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} aria-label="Time" />
      </div>
      <Level label="Mood" value={v.mood} onChange={(mood) => setV({ ...v, mood })} />
      <Level label="Energy" value={v.energy} onChange={(energy) => setV({ ...v, energy })} />
      <input className="input" placeholder="Note (optional)" value={v.note} maxLength={500} onChange={(e) => setV({ ...v, note: e.target.value })} aria-label="Note" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || empty}>{submit}</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}>Cancel</button>
        {onRemove ? <button type="button" className="btn btn-quiet btn-sm ml-auto" disabled={busy} onClick={onRemove}>Remove</button> : null}
        {empty ? <span className="text-small text-dim">Pick a mood, an energy, or both.</span> : null}
      </div>
    </form>
  );
}

function Section({ title, aside, children, attr }: { title: string; aside?: ReactNode; children: ReactNode; attr: string }) {
  return (
    <Panel title={title} aside={aside}>
      <div data-section={attr}>{children}</div>
    </Panel>
  );
}

function Moved({ r }: { r: Data }) {
  return (
    <Section title="What moved" aside="this week · the week before" attr="moved">
      {r.movement.length === 0 ? (
        <p className="py-2 text-dim">No counted time, finished tasks or written progress under a goal or project in either week.</p>
      ) : (
        <ul>
          {r.movement.map((m) => (
            <li key={m.id} className={`border-b border-line py-2 last:border-0 ${m.type === "project" ? "pl-4" : ""}`} data-moved={m.id}>
              <div className="flex items-baseline justify-between gap-3">
                <Link to="/goals" search={{ id: m.id }} className={`min-w-0 [overflow-wrap:anywhere] hover:text-or ${m.type === "goal" ? "font-medium" : ""}`}>
                  {m.title}
                  {m.under && m.under_id !== prevGoal(r.movement, m) ? <span className="ml-1.5 text-small text-dim">{m.under}</span> : null}
                </Link>
                <span className="shrink-0 text-small tabular-nums">
                  <span className={m.hours > 0 ? "text-txt" : "text-dim"}>{hrs(m.hours)}</span>
                  {m.target ? <span className="text-dim"> / {hrs(m.target)}</span> : null}
                  <span className="text-dim"> · {hrs(m.prev_hours)}</span>
                </span>
              </div>
              <Outcomes done={m.done} noted={m.noted} />
              {m.prev_done.length > 0 || m.prev_noted.length > 0 ? (
                <div className="opacity-70"><Outcomes done={m.prev_done} noted={m.prev_noted} before /></div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Tasks done and written progress in one week, the agent's in cyan. */
function Outcomes({ done, noted, before = false }: { done: Data["movement"][number]["done"]; noted: Data["movement"][number]["noted"]; before?: boolean }) {
  if (!done.length && !noted.length) return null;
  return (
    <p className="mt-0.5 text-small text-mute [overflow-wrap:anywhere]" data-outcomes-week={before ? "prev" : "this"}>
      {before ? "The week before: " : ""}
      {done.length > 0 ? "Done: " : null}
      {done.map((d, i) => (
        <span key={d.title + i} className={d.by === "agent" ? "text-cy/85" : ""}>{i > 0 ? ", " : ""}{d.title}{d.by === "agent" ? " (agent)" : ""}</span>
      ))}
      {done.length > 0 && noted.length > 0 ? ". " : null}
      {noted.map((n, i) => <span key={n.project + i}>{i > 0 ? "; " : ""}{n.project}: {n.text}</span>)}
    </p>
  );
}

/** The goal a project row sits under in the list, so its name is not repeated beside it. */
function prevGoal(rows: Data["movement"], m: Data["movement"][number]): string | null {
  for (let i = rows.indexOf(m) - 1; i >= 0; i--) if (rows[i]!.type === "goal") return rows[i]!.id;
  return null;
}

function NextSteps({ r }: { r: Data }) {
  return (
    <Section title="Next" aside="picked by rule, not by a model" attr="next">
      <ol className="space-y-2.5">
        {r.next_steps.map((s, i) => (
          <li key={(s.task_id ?? s.project_id ?? "") + i} data-next-step={s.rule}>
            <Link to="/goals" search={{ id: s.task_id ?? s.project_id ?? undefined }} className="hover:text-or [overflow-wrap:anywhere]">{s.text}</Link>
            {s.project ? <span className="ml-1.5 text-small text-dim">{s.project}</span> : null}
            <p className="text-small text-mute">{s.why}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Habits({ r }: { r: Data }) {
  return (
    <Section title="Habits" aside="this week · the week before" attr="habits">
      {r.habits.length === 0 ? (
        <p className="py-2 text-dim">No active habits.</p>
      ) : (
        <ul>
          {r.habits.map((h) => (
            <li key={h.id} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 last:border-0" data-habit={h.id}>
              <Link to="/goals" search={{ id: h.id }} className="min-w-0 [overflow-wrap:anywhere] hover:text-or">
                {h.title} <span className="text-small text-dim">{h.rhythm}</span>
              </Link>
              <span className="shrink-0 text-small tabular-nums">
                <span className={h.done > 0 ? "text-txt" : "text-dim"}>{h.done} of {h.of}{h.horizon === "day" ? " days" : ""}</span>
                <span className="text-dim"> · {h.prev_done} of {h.prev_of}</span>
                {h.done > h.prev_done ? <span className="text-or"> ↑</span> : h.done < h.prev_done && !r.week.current ? <span className="text-dim"> ↓</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-small text-dim">Logs only; what a sensor saw is not counted.</p>
    </Section>
  );
}

function Quiet({ r }: { r: Data }) {
  return (
    <Section title="Quiet for two weeks" aside={r.neglected.length} attr="quiet">
      <ul>
        {r.neglected.slice(0, 8).map((n) => (
          <li key={n.id} className="flex items-baseline justify-between gap-3 py-1" data-quiet={n.id}>
            <Link to="/goals" search={{ id: n.id }} className="min-w-0 [overflow-wrap:anywhere] hover:text-or">
              {n.title} <span className="text-small text-dim">{n.type}</span>
            </Link>
            <span className="shrink-0 text-small text-dim">{n.last ? <>last <Ago iso={n.last} /></> : "nothing recorded yet"}</span>
          </li>
        ))}
      </ul>
      {r.neglected.length > 8 ? <p className="text-small text-dim">and {r.neglected.length - 8} more on Goals.</p> : null}
    </Section>
  );
}

function MoodEnergy({ r, act, busy }: { r: Data; act: Act; busy: boolean }) {
  const [adding, setAdding] = useState(false);
  const entries = r.days.flatMap((d) => d.checkins);
  const defaultDay = r.week.current ? r.today : r.week.to;
  return (
    <Section title="Mood and energy" aside="optional" attr="mood">
      <p className="text-small text-mute">Only what you choose to note, 1 to 5. Nothing asks for it and nothing scores it. Entries sit beside each day above.</p>
      {adding ? (
        <div className="mt-2">
          <EntryForm
            initial={{ date: defaultDay, time: defaultDay === r.today ? r.now_hm : "12:00", mood: null, energy: null, note: "" }}
            busy={busy}
            submit="Add"
            onCancel={() => setAdding(false)}
            onSubmit={async (v) => {
              if (await act(() => addCheckinFn({ data: v }), "Noted.")) setAdding(false);
            }}
          />
        </div>
      ) : (
        <button className="btn btn-secondary btn-sm mt-2 self-start" onClick={() => setAdding(true)} data-add-checkin>Note mood or energy</button>
      )}
      <p className="mt-3 text-small text-dim">{entries.length} {entries.length === 1 ? "entry" : "entries"} this week; {r.patterns.entries} in the four weeks to {r.week.to.slice(5)}.</p>
      {r.patterns.lines.length > 0 ? (
        <ul className="mt-2 space-y-1 text-small text-mute" data-patterns>
          {r.patterns.lines.map((p) => <li key={p.text}>{p.text}</li>)}
        </ul>
      ) : r.patterns.needed ? (
        <p className="mt-1 text-small text-dim" data-patterns-needed>{r.patterns.needed}</p>
      ) : null}
    </Section>
  );
}

function WeekNote({ r, onSaved }: { r: Data; onSaved: (text: string) => void }) {
  const router = useRouter();
  const [body, setBody] = useState(r.note.body);
  const [base, setBase] = useState(r.note.version);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [comparison, setComparison] = useState<{ version: number; body: string } | null>(null);
  const saved = useRef(r.note.body);
  const latestBody = useRef(body);
  latestBody.current = body;
  const editor = useRef<HTMLTextAreaElement>(null);
  const attempt = useRef<{ base: number | null; body: string; id: string } | null>(null);
  const dirty = body !== saved.current;
  // Refresh a clean view only. An unavailable loader never substitutes empty
  // text for either a browser draft or its published base.
  useEffect(() => {
    if (!r.note.unavailable && !saving && !dirty && !attempt.current) {
      saved.current = r.note.body; setBody(r.note.body); setBase(r.note.version);
    }
  }, [r.note.body, r.note.version, r.note.unavailable]);
  useBlocker({ enableBeforeUnload: dirty || saving || !!attempt.current, shouldBlockFn: () => dirty || saving || !!attempt.current });
  useEffect(() => {
    const refresh = () => { void router.invalidate(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);
  return (
    <Section title="Note" aside={r.note.version ? <Link to="/notes" search={{ slug: r.note.slug }} className="link">Open in Notes</Link> : "for this week"} attr="note">
      <textarea
        className="input min-h-[132px] resize-y"
        placeholder="Anything worth keeping about this week. Optional."
        value={body}
        onChange={(e) => setBody(e.target.value)}
        ref={editor}
        aria-label="Week note"
      />
      {r.note.unavailable ? <p role="status">Week note unavailable. {r.note.unavailable} Your text stays here.</p> : null}
      {error ? <p className="mt-1 text-small text-bad">{error}</p> : null}
      {error && !attempt.current ? <button className="btn btn-secondary btn-sm" onClick={async () => {
        try { setComparison(await pageHeadFn({ data: { slug: r.note.slug } })); }
        catch (e) { setError(e instanceof Error ? e.message : String(e)); }
      }}>Compare current note</button> : null}
      {comparison ? <div className="mt-2 text-small">
        <p>Published version {comparison.version}. Your next save replaces this text; your draft stays in the editor.</p>
        <pre className="whitespace-pre-wrap">{comparison.body}</pre>
        <button className="btn btn-secondary btn-sm" onClick={() => { saved.current = comparison.body; setBase(comparison.version); setComparison(null); setError(null); editor.current?.focus(); }}>Use this version as base</button>
      </div> : null}
      <div className="mt-2 flex items-center gap-2">
        <button
          className="btn btn-primary btn-sm"
          disabled={saving || !!r.note.unavailable || (!dirty && !attempt.current) || (!attempt.current && base === null && !body.trim())}
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              // Retry the original bytes and ID after a lost reply, even if the
              // user typed more meanwhile. The next save carries that later draft.
              const request = attempt.current ?? { base, body, id: crypto.randomUUID() };
              attempt.current = request;
              const res = await saveWeekNoteFn({ data: { week: r.week.from, base: request.base, body: request.body, operation_id: request.id } });
              if (res.status !== "saved") {
                if (res.status === "refused") attempt.current = null;
                setError(["file-session", "file-draft", "file-unverified"].includes(res.code)
                  ? `This note has a file edit to review. Keep your text here and run lor-journal review ${r.note.slug} locally.`
                  : ["stale-base", "page-exists"].includes(res.code)
                    ? "The note changed elsewhere since this page opened. Your text is still here. Compare the current note before saving again."
                    : res.message);
                return;
              }
              saved.current = request.body;
              attempt.current = null;
              setBase(res.version);
              onSaved(latestBody.current === request.body ? "Saved the week's note." : "Earlier draft saved. Your newer text is still unsaved; save it next.");
              await router.invalidate();
            } catch (e) {
              // No structured server outcome arrived. Publication may have
              // happened, so retry exactly the attempted bytes and operation ID.
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setSaving(false);
            }
          }}
        >
          Save note
        </button>
        <span className="text-small text-dim">Kept as the page {r.note.slug}.{r.note.destination ? ` Markdown original: ${r.note.destination}.` : ""}</span>
      </div>
    </Section>
  );
}
