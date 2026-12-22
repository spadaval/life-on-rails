import { useEffect, useMemo, useRef, useState } from "react";
import { Link, createFileRoute, redirect, useRouter, useRouterState } from "@tanstack/react-router";
import { z } from "zod";
import { TimeThis } from "../components/TimerControl.js";
import { DayArc } from "../components/DayArc.js";
import { useNow } from "../components/clock.js";
import { ago, duration, elapsedBlocks, habitLogLabel, shortDate, splitBrief, weekHoursLabel } from "../components/format.js";
import { localTimeOnDay } from "../shared/localTime.js";
import { TaskCheck } from "../components/IntentEditor.js";
import { IntentPicker, type PickIntent } from "../components/IntentPicker.js";
import { Markdown } from "../components/Markdown.js";
import { Empty, Meter, Notice, PAGE_ACTION, PageHead, Panel, Star, announcePageAction } from "../components/ui.js";
import { announceAssistantChanged } from "../components/assistantClient.js";
import { SubmissionFeedback, submissionButtonLabel, useSubmissionComposer } from "../components/SubmissionControls.js";
import { canSubmitDraft } from "../shared/submissionComposer.js";
import { habitFn, resetVisibilityFn, taskDoneFn, unflagFn } from "../server/functions/graph.js";
import {
  submitAskAgentFn, deleteBlockFn, editBlockFn, getTodayFn, recategorizeFn, releaseExclusionFn, splitBlockFn, uncommitFn, undoBlockFn,
} from "../server/functions/today.js";
import { GlobalActions } from "./__root.js";

function blockId(value: string | undefined) {
  return value && !/^\d{2}:\d{2}$/.test(value) ? value : undefined;
}

export const Route = createFileRoute("/")({
  // `block=` selects a block by link: its id, or a local time like 14:30 that it covers. An id with no `date` opens
  // the block's own day, so a link to a reconstructed session from any day lands on it. `brief=1` opens the brief.
  validateSearch: (search) =>
    z
      .object({ view: z.literal("time").optional(), date: z.string().optional(), obs: z.string().uuid().optional(), block: z.coerce.string().optional(), brief: z.coerce.boolean().optional() })
      .parse(search),
  loaderDeps: ({ search }) => ({
    date: search.date, obs: search.obs, at: search.at, data: search.data,
    block: search.date ? undefined : blockId(search.block),
  }),
  loader: async ({ context, deps: { at, data, ...deps } }) => {
    const result = await context.reads.load("today", JSON.stringify([deps.date, deps.obs, deps.block, at, data]), () => getTodayFn({ data: deps }));
    if ("plan" in result) {
      throw redirect({ to: "/calendar", search: { date: result.plan, at, data }, replace: true });
    }
    return result;
  },
  component: Today,
});

type Data = typeof Route.types.loaderData;
type Block = Data["today"]["actual"][number];
type Act = <T>(fn: () => Promise<T>, done?: string | ((result: T) => string)) => Promise<void>;
/** What a change hands back so the page can offer Undo: one block's snapshot, or one per piece of a session. */
type BlockSnapshot = NonNullable<Awaited<ReturnType<typeof deleteBlockFn>>["undo"]>;
type UndoOffer = BlockSnapshot | BlockSnapshot[];
type Session = Data["today"]["sessions"][number];

/** Phone or place time nobody has labelled: shown, never asked about. */
const isBare = (b: Block) => (b.origin === "auto_activity" || b.origin === "place") && !b.intent && !b.committed;
const blockName = (b: Block) => b.intent ?? (b.origin === "auto_activity" ? "Phone" : b.origin === "place" ? (b.title ?? "Somewhere") : "Unlabelled");
const fromWhere = (origin: string) =>
  origin === "calendar" ? "from the calendar" : origin === "auto_activity" ? "from your phone" : origin === "place" ? "from where you were" : origin === "inferred" ? "inferred overnight" : "timer";

function Today() {
  const data = Route.useLoaderData();
  const { reads } = Route.useRouteContext();
  const deps = Route.useLoaderDeps();
  reads.seed("today", JSON.stringify([deps.date, deps.obs, deps.block, deps.at, deps.data]), data);
  const { today: t } = data;
  const search = Route.useSearch();
  const time = search.view === "time";
  const router = useRouter();
  const now = useNow(20_000, t.now);
  // A link by block id with no date opened the block's own day: keep that day in the address, so the page stays
  // on it after the block itself goes (not counted, deleted) and the next load cannot find it.
  const navigate = Route.useNavigate();
  useEffect(() => {
    if (blockId(search.block) && !search.date && !t.is_today) {
      void navigate({ search: (s) => ({ ...s, date: t.date }), replace: true });
    }
  }, [search.block, search.date, t.date, t.is_today, navigate]);
  const linked = useMemo(() => linkedBlock(t, search.block), [t, search.block]);
  const [selected, setSelected] = useState<string | null>(linked);
  useEffect(() => setSelected(linked), [linked]);
  // A delete offers Undo on its notice (a stop offers its own, on the timer in the page head). The offer holds the snapshot the server returned
  // and lasts until the next action on the page or a navigation. Each of those bumps `epoch` and
  // drops the offer; an action installs its own offer only if nothing bumped `epoch` while it ran.
  const [notice, setNotice] = useState<{ text: string; undo: UndoOffer | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);
  const endOffer = () => {
    epoch.current++;
    setNotice((n) => {
      return n?.undo ? { ...n, undo: null } : n;
    });
  };
  const href = useRouterState({ select: (s) => s.location.href });
  useEffect(endOffer, [href]);
  useEffect(() => {
    window.addEventListener(PAGE_ACTION, endOffer);
    return () => window.removeEventListener(PAGE_ACTION, endOffer);
  }, []);
  const hm24 = useMemo(() => new Intl.DateTimeFormat("en-GB", { timeZone: t.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), [t.timezone]);
  const hm = (ms: number) => hm24.format(new Date(ms));
  const clock = (iso: string) => hm24.format(new Date(iso));

  const act: Act = async (fn, done) => {
    if (busy) return;
    setBusy(true);
    // Tells the timer in the page head too, so the Undo its stop offered ends with this action.
    announcePageAction();
    const mine = epoch.current;
    const finish = (text?: string, undo: UndoOffer | null = null) => {
      setNotice(text ? { text, undo: epoch.current === mine ? undo : null } : null);
    };
    try {
      const r = await fn();
      const offered = r && typeof r === "object" && "undo" in r ? ((r as { undo: UndoOffer | null }).undo ?? null) : null;
      finish(typeof done === "function" ? done(r) : done, offered);
    } catch (err) {
      finish(err instanceof Error ? err.message : String(err));
    }
    await router.invalidate();
    setBusy(false);
  };

  // Keep the page honest without a tap: new calendar fill, a timer started from the phone.
  useEffect(() => {
    const id = setInterval(() => void router.invalidate(), 60_000);
    return () => clearInterval(id);
  }, [router]);

  // `r` jumps to relabelling. Never while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.tagName === "BUTTON")) return;
      if (e.key === "r") {
        const target = selected ?? t.running?.id ?? null;
        if (!target) return;
        e.preventDefault();
        setSelected(target);
        setTimeout(() => document.getElementById("relabel-search")?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const selectedBlock = t.actual.find((b) => b.id === selected) ?? (t.running?.id === selected ? t.running : null);
  const selectedSession = selected ? t.sessions.find((s) => s.blocks.includes(selected)) : undefined;
  const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${t.date}T12:00:00Z`));
  const wakeStart = new Date(t.wake_start).getTime();
  const wakeEnd = new Date(t.wake_end).getTime();
  // Before the waking day starts nothing of it is "remaining": at midnight this read "14h remaining".
  const beforeWake = t.is_today && now < wakeStart;
  const remaining = t.is_today && !beforeWake ? Math.max(0, (wakeEnd - now) / 1000) : 0;
  // Only committed time is a number about the day. Unlabelled phone and place time is said beside it, as not
  // counted: a day at home read "23h recorded" when nothing in it had a label.
  const { counted_s: counted, uncounted_s: uncounted } = t.breakdown;
  const notCounted = uncounted > 0 ? `${duration(uncounted)} not counted` : null;
  const timed = t.planned.filter((e) => !e.all_day && e.busy);
  const next = t.is_today ? timed.find((e) => new Date(e.t_start).getTime() > now) : undefined;
  const fresh = data.source?.status === "current";
  const event = t.is_today ? timed.find((e) => Date.parse(e.t_end) > now) : undefined;
  const last = t.actual.filter((b) => b.committed && b.t_end && Date.parse(b.t_end) <= now).at(-1);
  const session = t.running ?? last;
  const lastLength = last?.t_end ? duration((Date.parse(last.t_end) - Date.parse(last.t_start)) / 1000) : null;
  const stretch = data.suggestion?.stretch;
  const available = fresh && stretch
    ? stretch.starts_now ? `Free now · ${duration(stretch.minutes * 60)}, until ${clock(stretch.t_end)}` : `Next free · ${clock(stretch.t_start)}–${clock(stretch.t_end)}`
    : null;
  const actual = elapsedBlocks(t.actual, now);
  const elapsed = t.running ? duration(Math.max(0, ((t.running.paused_at ? Date.parse(t.running.paused_at) : now) - Date.parse(t.running.t_start)) / 1000)) : null;
  // A reconstructed group that extends past the clock is shown as its elapsed pieces until it ends.
  const elapsedDay = { ...t, actual, sessions: t.sessions.filter((s) => Date.parse(s.t_end) <= now) };
  const nextLine = next ? ` · next ${clock(next.t_start)} ${next.title ?? ""}, in ${duration((new Date(next.t_start).getTime() - now) / 1000)}` : "";

  return (
    <div className="space-y-5 pb-4">
      <PageHead title={time ? "Time" : t.is_today ? "Today" : "Day"} sub={dateLabel}>
        <Link to="/" search={{ date: t.prev, view: search.view }} className="btn btn-secondary">
          Previous day
        </Link>
        {t.is_today ? (
          <Link to="/calendar" search={{ date: t.next }} className="btn btn-secondary">
            Plan tomorrow
          </Link>
        ) : (
          <>
            <Link to="/" search={{ view: search.view }} className="btn btn-secondary">
              Today
            </Link>
            {t.date !== data.yesterday ? (
              <Link to="/" search={{ date: t.next, view: search.view }} className="btn btn-secondary">
                Next day
              </Link>
            ) : null}
          </>
        )}
        <GlobalActions />
      </PageHead>

      {data.readError ? <p role="alert">The day could not refresh. Showing the last available data. <button className="btn btn-secondary" onClick={() => void router.invalidate()}>Retry day</button></p> : null}

      <Notice
        text={notice?.text ?? null}
        onClose={() => setNotice(null)}
        action={notice?.undo ? { label: "Undo", disabled: busy, onClick: () => void act(() => undoBlockFn({ data: notice.undo! }), "Put back.") } : null}
      />

      {t.is_today && !time ? (
        <section className="day-focus" aria-label="The waking day">
          {data.brief ? <Brief body={data.brief} opened={!!search.brief} available={available} /> : null}
          <div className="flex min-w-0 items-center gap-4">
            <DayDial fraction={(now - wakeStart) / (wakeEnd - wakeStart)} label={elapsed ?? hm(now)} />
            <div className="min-w-0">
              <p className="cond text-small tracking-widest text-or">{t.running ? t.running.paused_at ? "PAUSED" : "NOW" : last ? `LAST SESSION · ${lastLength}` : "NOW"}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                <strong className="cond text-title leading-tight font-semibold wrap-anywhere">
                  {session ? session.intent === "Uncategorized" && session.title ? session.title : blockName(session) : "Ready to start"}
                </strong>
                {!t.running && last ? <TimeThis id={last.intent_id} label={blockName(last)} note={last.title} again /> : null}
              </div>
              <p className="mt-2 text-small text-mute">
                {t.running ? `Since ${clock(t.running.t_start)} · ` : ""}
                {counted ? `${duration(counted)} counted today` : "No time counted yet"}
                {" · "}<Link className="text-cy hover:underline" to="/" search={{ view: "time" }}>Review time</Link>
              </p>
            </div>
          </div>
          <div className="min-w-0 wrap-anywhere">
            <Link to="/calendar" className="cond text-small tracking-widest text-cy hover:underline">
              {event && Date.parse(event.t_start) <= now ? "On the calendar" : "Next on the calendar"}
            </Link>
            <div className="mt-1 flex items-center gap-3">
              <span className="min-w-0 text-lead font-medium wrap-anywhere">{event ? `${clock(event.t_start)}–${clock(event.t_end)}  ${event.title ?? "Calendar event"}` : fresh ? "No more timed commitments" : "No upcoming events on file"}</span>
              {event ? <TimeThis id={null} note={event.title ?? "Calendar event"} label={event.title ?? "Calendar event"} /> : null}
            </div>
            <p className="mt-2 text-small text-mute">
              {beforeWake ? `Not yet · The waking day starts at ${clock(t.wake_start)}` : remaining ? `${duration(remaining)} remaining` : "The waking day is over"}
              {!fresh ? <Link className="link" to="/calendar">{data.source?.status === "stale" ? " · Calendar out of date" : " · Check calendar sync"}</Link> : null}
              {event === next && next ? ` · next in ${duration((Date.parse(next.t_start) - now) / 1000)}` : nextLine}
            </p>
          </div>
          {data.suggestion ? <NextUp s={data.suggestion} available={data.brief ? null : available} fresh={fresh} busy={busy} act={act} /> : null}
        </section>
      ) : <DayArc
        wakeStart={t.wake_start}
        wakeEnd={t.wake_end}
        now={now}
        isToday={t.is_today}
        blocks={actual.map((b) => ({ t_start: b.t_start, t_end: b.t_end, committed: b.committed, bare: isBare(b) }))}
        events={timed.map((e) => ({ key: `${e.calendar_id}/${e.event_id}`, title: e.title ?? "(no title)", t_start: e.t_start }))}
        hm={hm}
      >
        {beforeWake ? (
          <>
            <p className="cond text-[56px] leading-none font-semibold tracking-[0.03em] md:text-[62px]">Not yet</p>
            <p className="mt-2 text-body text-mute">The waking day starts at {clock(t.wake_start)}{nextLine}</p>
          </>
        ) : remaining > 0 ? (
          <>
            <p className="cond text-[56px] leading-none font-semibold tracking-[0.03em] md:text-[62px]">
              {duration(remaining)}
              <em className="ml-3 text-[20px] font-medium tracking-[0.08em] text-or not-italic">remaining</em>
            </p>
            <p className="mt-2 text-body text-mute">of the waking day{nextLine}</p>
          </>
        ) : (
          <>
            <p className="cond text-[56px] leading-none font-semibold tracking-[0.03em] md:text-[62px]" data-day-total>
              {counted > 0 ? duration(counted) : "No data yet"}
              {counted > 0 ? <em className="ml-3 text-[20px] font-medium tracking-[0.08em] text-or not-italic">counted</em> : null}
            </p>
            <p className="mt-2 text-body text-mute">
              {[t.is_today ? "The waking day is over" : counted > 0 ? "on this day" : "Nothing on this day is counted", notCounted].filter(Boolean).join(" · ")}
            </p>
          </>
        )}
      </DayArc>}

      {t.is_today && !time && data.context ? <OnProject c={data.context} now={now} /> : null}

      <Lanes t={elapsedDay} now={now} selected={selected} onSelect={setSelected} hm={hm} clock={clock} />

      {selectedSession ? (
        <div id="block-editor"><SessionPanel key={selectedSession.id} session={selectedSession} focus={selected} data={data} busy={busy} act={act} clock={clock}
          onClose={() => setSelected(null)} /></div>
      ) : selectedBlock ? (
        <div id="block-editor"><BlockPanel key={selectedBlock.id} block={selectedBlock} data={data} busy={busy} act={act} clock={clock} onClose={() => setSelected(null)} /></div>
      ) : null}

      {time || !t.is_today ? (
        <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
          <Sessions t={elapsedDay} clock={clock} select={(id) => {
            setSelected(id);
            requestAnimationFrame(() => document.getElementById("block-editor")?.scrollIntoView({ block: "nearest" }));
          }} />
          <div className="space-y-5">
            <TimeWent breakdown={t.breakdown} isToday={t.is_today} />
            <LeftUnknown t={t} busy={busy} act={act} clock={clock} />
          </div>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <PersonalTasks data={data} busy={busy} act={act} />
            <Habits habits={t.habits} busy={busy} act={act} />
          </div>
          <div className={`grid items-start gap-5 ${data.needsYou.length ? "xl:grid-cols-3" : "xl:grid-cols-2"}`}>
            {data.needsYou.length ? <NeedsYou data={data} busy={busy} act={act} /> : null}
            <Goals goals={data.goals} now={now} />
            <TimeWent breakdown={t.breakdown} isToday={t.is_today} />
          </div>
        </>
      )}

      {!time && !t.is_today && data.brief ? (
        <Panel bodyClass="py-3"><Brief body={data.brief} opened={!!search.brief} /></Panel>
      ) : null}

      {data.record && t.date <= data.yesterday ? <DayRecord record={data.record} timezone={t.timezone} highlight={search.obs} /> : null}

      {/* Adding a block's own date to its URL after midnight keeps the same editor. */}
      <AskAgent
        key={blockId(search.block) ?? search.date ?? search.obs ?? "today"}
        about={`Today, ${t.date}`}
        busy={busy}
        refresh={() => void router.invalidate()}
      />

      {/* The day's measure, time accounted for, is on /status. */}
      <footer className="flex justify-end border-t border-line pt-3">
        <button
          className="btn btn-quiet btn-sm"
          onClick={() =>
            act(
              () => resetVisibilityFn({ data: {} }),
              (r) => r.moved === 0 ? "Nothing overdue to clear." : `Moved ${r.moved} overdue to Later. Nothing was deleted.`,
            )
          }
        >
          Too much? Reset visibility
        </button>
      </footer>
    </div>
  );
}

type Suggestion = NonNullable<Data["suggestion"]>;
type Pick = NonNullable<Suggestion["pick"]>;

/** A length as known: an estimate (said to fit only when it does), a guess marked as one, or unknown. Never "fits" for a guess. */
function lengthLine(p: Pick, fresh: boolean): string {
  if (!p.length) return "No time estimate";
  if (p.length.source === "guess") return `About ${duration(p.length.minutes * 60)}, a guess from past sessions`;
  return `${duration(p.length.minutes * 60)} estimated${fresh && p.fits ? ", fits" : ""}`;
}

/** Where a pick opens on Goals: the task, or the project whose written next step it is. */
const pickId = (p: Pick) => p.task_id ?? p.project?.id ?? p.intent_id;

/** One start, with its estimate beside it. The other choice and the ranking reasons are secondary. */
function NextUp({ s, available, fresh, busy, act }: { s: Suggestion; available: string | null; fresh: boolean; busy: boolean; act: Act }) {
  const { pick, alternative, rest } = s;
  if (!fresh && !pick) return null;
  const taskId = pick?.task_id;
  const where = pick?.kind === "project" ? `Next step on ${pick.project?.title}` : pick?.project?.title;
  return (
    <section className="day-next flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="What to do next" data-next-up>
      {available ? <span className="h-sec text-cy">{available}</span> : null}
      {pick ? (
        <>
          <span className="h-sec text-or">Suggestion</span>
          <Link to="/goals" search={{ id: pickId(pick) }} className="text-lead font-medium wrap-anywhere hover:underline">{pick.title}</Link>
          <span className="text-small text-mute">{lengthLine(pick, fresh)}</span>
          <TimeThis id={pick.intent_id} label={pick.title} />
          {taskId ? (
            <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => taskDoneFn({ data: { id: taskId, done: true } }))}>Done</button>
          ) : null}
          <details className="min-w-0 text-small">
            <summary className="cursor-pointer py-2 text-mute hover:text-txt">{alternative || (rest && fresh) ? "Why and alternatives" : "Why this"}</summary>
            <p className="wrap-anywhere text-mute">{[pick.reason, where].filter(Boolean).join(" ")}</p>
            {alternative ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-2">
                <span className="text-dim">Or</span>
                <Link to="/goals" search={{ id: pickId(alternative) }} className="font-medium wrap-anywhere hover:underline">{alternative.title}</Link>
                <span className="text-mute">{alternative.reason} {lengthLine(alternative, fresh)}.</span>
                <TimeThis id={alternative.intent_id} label={alternative.title} />
              </div>
            ) : null}
            {rest && fresh ? <p className="mt-2">Or take a {duration(rest.minutes * 60)} break · {rest.reason}.</p> : null}
          </details>
        </>
      ) : (
        <span className="text-body text-mute">{s.note}{rest ? ` Take a ${duration(rest.minutes * 60)} break.` : ""}</span>
      )}
    </section>
  );
}

type Context = NonNullable<Data["context"]>;

/** What to keep close while a timer runs on a project or one of its tasks (lor-4s3y). */
function OnProject({ c, now }: { c: Context; now: number }) {
  const name = c.project?.title ?? c.task?.title ?? "";
  const more = c.open_count - c.open.length;
  return (
    <section className="panel" aria-label={`Working on ${name}`} data-on-project>
      <details className="face wrap-anywhere px-5">
        <summary className="cursor-pointer py-3 text-mute hover:text-txt">Session details · {name}</summary>
        <div className="grid gap-x-8 gap-y-3 pb-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <p className="cond text-small tracking-widest text-or">ON THIS {c.project ? "PROJECT" : "TASK"}</p>
          <Link to="/goals" search={{ id: c.project?.id ?? c.intent_id }} className="block text-lead font-medium wrap-anywhere hover:underline">{name}</Link>
          <p className="text-small text-mute">
            {c.today_s > 0 ? `${duration(c.today_s)} today before this session` : "No time on it earlier today"} · {c.week_hours > 0 ? `${weekHoursLabel(c.week_hours, null)} in the last 7 days` : "nothing in the last 7 days"}
          </p>
          <dl className="space-y-1.5 text-small">
            <div><dt className="inline text-dim">Last change </dt><dd className="inline">{c.last_change ? <>{c.last_change.text} <span className="text-dim">· {ago(c.last_change.at, now)}</span></> : <span className="text-dim">None recorded yet</span>}</dd></div>
            <div>
              <dt className="inline text-dim">Next </dt>
              <dd className="inline">
                {c.next_step ? (
                  <span className="inline-flex flex-wrap items-center gap-x-3">
                    {c.next_step.task_id ? <Link to="/goals" search={{ id: c.next_step.task_id }} className="text-or hover:underline">{c.next_step.text}</Link> : <span className="text-or">{c.next_step.text}</span>}
                    {c.next_step.task_id && !c.open.some((o) => o.id === c.next_step?.task_id && o.agent) ? <TimeThis id={c.next_step.task_id} label={c.next_step.text} /> : <span className="text-dim">{c.next_step.task_id ? "with the agent" : ""}</span>}
                  </span>
                ) : <span className="text-dim">No next action written</span>}
              </dd>
            </div>
            {c.notes.project ? <div><dt className="inline text-dim">Notes </dt><dd className="inline whitespace-pre-line">{c.notes.project}</dd></div> : null}
            {c.notes.outcome || c.notes.page ? (
              <div><dt className="inline text-dim">Page </dt><dd className="inline">{c.notes.outcome ?? ""} {c.notes.page ? <Link to="/notes" search={{ slug: c.notes.page }} className="text-cy hover:underline">Open page</Link> : null}</dd></div>
            ) : null}
            {c.notes.description ? <div><dt className="inline text-dim">This task </dt><dd className="inline">{c.notes.description}</dd></div> : null}
          </dl>
        </div>
        <div className="min-w-0 space-y-2">
          <p className="cond text-small tracking-widest text-cy">OPEN WORK · {c.open_count}</p>
          {c.open.length === 0 ? <p className="text-small text-dim">Nothing open under it.</p> : (
            <ul className="space-y-1 text-small">
              {c.open.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-2">
                  <Link to="/goals" search={{ id: o.id }} className={`wrap-anywhere hover:underline ${o.id === c.task?.id ? "text-or" : ""}`}>{o.title}</Link>
                  {o.id === c.task?.id ? <span className="text-dim">running</span> : null}
                  {o.agent ? <span className="text-dim">with the agent</span> : null}
                  {o.waiting ? <span className="text-dim">waiting</span> : null}
                </li>
              ))}
              {more > 0 ? <li><Link to="/goals" search={{ id: c.project?.id ?? c.intent_id }} className="text-cy hover:underline">{more} more</Link></li> : null}
            </ul>
          )}
          {c.threads.length > 0 ? (
            <>
              <p className="cond pt-1 text-small tracking-widest text-cy">THREADS</p>
              <ul className="space-y-1 text-small">
                {c.threads.map((th) => <li key={th.id}><a href={`t3-thread://v1/${th.id}`} className="text-cy hover:underline">{th.label}</a> <span className="text-dim">in T3</span></li>)}
              </ul>
            </>
          ) : null}
        </div>
        </div>
      </details>
    </section>
  );
}

/** The ring marks the fraction of the waking day gone by. Its centre becomes the running readout. */
function DayDial({ fraction, label }: { fraction: number; label: string }) {
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <svg viewBox="0 0 100 100" className="size-[78px] shrink-0 sm:size-[94px]" role="img" aria-label={label}>
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" className="text-edge" strokeWidth="5" strokeDasharray="1 5.02" />
      <circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" className="text-frame" strokeWidth="2" />
      <circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" className="text-or" strokeWidth="3" pathLength="1"
        strokeDasharray={`${f} 1`} transform="rotate(-90 50 50)" />
      <circle cx="50" cy="11" r="3" className="fill-or" transform={`rotate(${360 * f} 50 50)`} />
      <text x="50" y="56" textAnchor="middle" className="cond fill-txt text-lead font-semibold">{label}</text>
    </svg>
  );
}

function Sessions({ t, clock, select }: { t: Data["today"]; clock: (iso: string) => string; select: (id: string) => void }) {
  // A reconstructed session is one row, where its first piece is; its other pieces are not listed apart.
  const sessionOf = new Map(t.sessions.flatMap((s) => s.blocks.map((id) => [id, s] as const)));
  const blocks = [...t.actual].filter((b) => !sessionOf.has(b.id) || sessionOf.get(b.id)!.id === b.id).reverse();
  return (
    <Panel title="Sessions" aside="Select a session to edit it">
      {!blocks.length ? <Empty>No sessions on this day.</Empty> : null}
      <ul className="divide-y divide-line">
        {blocks.map((b) => {
          const s = sessionOf.get(b.id);
          if (s) return <SessionRow key={s.id} s={s} clock={clock} select={select} />;
          return (
          <li key={b.id} className="flex items-center gap-3 py-2">
            <button className="min-w-0 flex-1 text-left hover:text-or" onClick={() => select(b.id)}>
              <span className="block text-small text-mute">{clock(b.t_start)} – {b.t_end ? clock(b.t_end) : b.paused_at ? "paused" : "now"}
                {" · "}{b.committed ? "Counted" : b.t_end ? "Not counted" : "Open"}</span>
              <span className="wrap-anywhere">{blockName(b)}{b.title && b.title !== blockName(b) ? ` · ${b.title}` : ""}</span>
            </button>
            {b.t_end ? <span className="cond text-mute">{duration((Math.min(Date.parse(t.day_end), Date.parse(b.t_end)) - Math.max(Date.parse(t.day_start), Date.parse(b.t_start))) / 1000)}</span> : null}
            {b.committed && b.t_end ? <TimeThis id={b.intent_id} label={blockName(b)} note={b.title} again /> : null}
          </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** A reconstructed session's row: its span, what it counts, and how many pieces; the time between the pieces is not counted. */
function SessionRow({ s, clock, select }: { s: Session; clock: (iso: string) => string; select: (id: string) => void }) {
  const pieces = s.spans.filter((x) => x.kind === "inferred").length;
  return (
    <li className="flex items-center gap-3 py-2" data-session={s.id}>
      <button className="min-w-0 flex-1 text-left hover:text-or" onClick={() => select(s.id)}>
        <span className="block text-small text-mute">
          {clock(s.t_start)} – {clock(s.t_end)} · {s.counted_s > 0 ? "Counted" : "Not counted"} · inferred overnight
          {pieces > 1 ? `, ${pieces} pieces` : ""}
        </span>
        <span className="wrap-anywhere">{s.intent ?? "Unlabelled"}</span>
      </button>
      <span className="cond text-mute" title={s.between_s > 0 ? `${duration(s.between_s)} between the pieces is not counted` : undefined}>{duration(s.counted_s)}</span>
      {s.counted_s > 0 ? <TimeThis id={s.intent_id} label={s.intent ?? "Unlabelled"} again /> : null}
    </li>
  );
}

const KIND: Record<string, string> = { t3_message: "T3", observation: "LoR", calendar_event: "calendar" };

/**
 * A reconstructed session, explained: each piece the nightly wrote, with its evidence and reason and whether it
 * counts, and any time beside it the owner left unknown. Relabelling or not counting it changes every piece at once
 * and offers Undo; later nightly runs leave a piece the owner changed, and time left unknown, alone. A piece's own
 * times, split and delete are in the block editor under "Edit this piece".
 */
function SessionPanel({ session: s, focus, data, busy, act, clock, onClose }: {
  session: Session; focus: string | null; data: Data; busy: boolean; act: Act; clock: (iso: string) => string; onClose: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const editBlock = editing ? data.today.actual.find((b) => b.id === editing) : undefined;
  const pieces = s.spans.filter((x) => x.kind === "inferred");
  const owned = pieces.filter((x) => x.owned).length;
  const name = s.intent ?? "Unlabelled";
  const sec = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: data.today.timezone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const dur = (a: string, b: string) => duration((Date.parse(b) - Date.parse(a)) / 1000);
  return (
    <Panel framed title={<>{name}<span className="ml-2 font-sans text-body font-normal tracking-normal text-mute normal-case">inferred overnight</span></>}
      aside={<button className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>}>
      <p className="text-body text-mute" data-session-summary>
        {clock(s.t_start)}–{clock(s.t_end)} · <b className="font-medium text-txt">{duration(s.counted_s)}</b> counted
        {pieces.length > 1 ? ` in ${pieces.length} pieces` : ""}
        {s.between_s > 0 ? ` · ${duration(s.between_s)} between them is not counted` : ""}
      </p>
      <p className="mt-1 text-small text-dim">
        {owned === pieces.length
          ? "As the nightly wrote it: later runs may revise it as evidence changes."
          : owned === 0
            ? "You have changed it: later runs leave it as it is."
            : "Later runs may revise the pieces still as the nightly wrote them, and leave the ones you changed."}
      </p>

      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body font-medium">Change it to</span>
          <button className="btn btn-secondary btn-sm" disabled={busy}
            onClick={() => act(() => uncommitFn({ data: { blockIds: s.blocks } }), `Not counted. Later runs will leave ${clock(s.t_start)}–${clock(s.t_end)} unknown.`).then(onClose)}>
            Don't count it
          </button>
        </div>
        <IntentPicker
          inputId="relabel-search"
          intents={data.intents}
          recent={data.recent}
          onPick={(i: PickIntent) => act(() => recategorizeFn({ data: { blockIds: s.blocks, intentId: i.id } }), `Labelled ${name === i.title ? "again as" : "as"} “${i.title}”. Later runs keep it.`)}
        />
      </div>

      <ol className="mt-4 divide-y divide-line border-t border-line" aria-label="What this session is made of">
        {s.spans.map((x) => (
          <li key={x.block_id ?? x.exclusion_id} className={`py-2.5 ${x.block_id && x.block_id === focus ? "row-sel -mx-2 px-2" : ""}`} data-span={x.kind}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="cond whitespace-nowrap">{sec(x.t_start)}–{sec(x.t_end)}</span>
              <span className="text-small text-mute">{dur(x.t_start, x.t_end)}</span>
              <span className={`chip ${x.counts ? "border-or/60 text-or" : "text-mute"}`}>
                {x.kind === "excluded" ? "left unknown" : !x.counts ? "not counted" : x.owned ? "counts" : "counts, as you changed it"}
              </span>
              {x.block_id ? (
                <button className="ml-auto btn btn-quiet btn-sm" aria-expanded={editing === x.block_id}
                  onClick={() => setEditing(editing === x.block_id ? null : x.block_id)}>
                  {editing === x.block_id ? "Done editing" : "Edit this piece"}
                </button>
              ) : null}
            </div>
            <p className="mt-1 text-body">
              {x.kind === "excluded"
                ? `You said to leave this unknown${x.reason ? ` (${x.reason})` : ""}. Later runs do not count it.`
                : <>From {x.source ?? "the nightly"}: <span className="text-mute">{x.reason}</span></>}
            </p>
            {x.evidence.length > 0 ? <Evidence items={x.evidence} sec={sec} /> : null}
          </li>
        ))}
      </ol>

      {editBlock ? (
        <div className="mt-4">
          <BlockPanel key={editBlock.id} block={editBlock} data={data} busy={busy} act={act} clock={clock} onClose={() => setEditing(null)} inputId="relabel-piece" />
        </div>
      ) : null}
    </Panel>
  );
}

/** A piece's evidence: the first five, then the rest on request. A record LoR holds opens in the day's record. */
function Evidence({ items, sec }: { items: Session["spans"][number]["evidence"]; sec: (iso: string) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 5);
  return (
    <div className="mt-1.5">
      <p className="text-small text-dim">Evidence</p>
      <ul className="text-small">
        {shown.map((e, i) => (
          <li key={i} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-baseline gap-x-2 py-0.5" data-evidence={e.kind}>
            <span className="text-mute">{e.t_start ? `${sec(e.t_start)}${e.t_end ? `–${sec(e.t_end)}` : ""}` : ""}</span>
            <span className="text-dim">{KIND[e.kind] ?? e.kind}</span>
            {e.observation_id ? (
              <Link to="/" search={{ obs: e.observation_id }} className="wrap-anywhere hover:text-or">{e.label}</Link>
            ) : <span className="wrap-anywhere">{e.label}</span>}
          </li>
        ))}
      </ul>
      {items.length > 5 ? (
        <button className="text-small text-or hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `All ${items.length} pieces of evidence`}
        </button>
      ) : null}
    </div>
  );
}

/** Time on this day the owner said to leave unknown. Count it again lets the next nightly run reconsider it. */
function LeftUnknown({ t, busy, act, clock }: { t: Data["today"]; busy: boolean; act: Act; clock: (iso: string) => string }) {
  const xs = t.reconstruction.exclusions;
  if (xs.length === 0) return null;
  return (
    <Panel title="Left unknown" aside="later runs do not count it">
      <ul className="divide-y divide-line">
        {xs.map((x) => (
          <li key={x.id} className="flex items-center gap-3 py-2" data-exclusion={x.id}>
            <span className="min-w-0 flex-1">
              <span className="block">{clock(x.t_start)}–{clock(x.t_end)}</span>
              {x.note ? <span className="block text-small text-mute">{x.note}</span> : null}
            </span>
            <button className="btn btn-secondary btn-sm" disabled={busy}
              onClick={() => act(() => releaseExclusionFn({ data: { id: x.id } }), "The next nightly run will reconsider that time.")}>
              Reconsider
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The block a link names: by id, or the actual block covering a local HH:MM on the day shown. */
function linkedBlock(t: Data["today"], ref: string | undefined): string | null {
  if (!ref) return null;
  const blocks = t.running ? [...t.actual, t.running] : t.actual;
  if (!/^\d{2}:\d{2}$/.test(ref)) return blocks.find((b) => b.id === ref)?.id ?? null;
  const at = localTimeOnDay(t.timezone, t.date, ref).getTime();
  const covers = (b: Block) => new Date(b.t_start).getTime() <= at && (b.t_end ? new Date(b.t_end).getTime() : Infinity) > at;
  return t.actual.find(covers)?.id ?? null;
}

function Lanes({ t, now, selected, onSelect, hm, clock }: {
  t: Data["today"]; now: number; selected: string | null; onSelect: (id: string) => void; hm: (ms: number) => string; clock: (iso: string) => string;
}) {
  const from = new Date(t.day_start).getTime();
  const to = new Date(t.day_end).getTime();
  const x = (ms: number) => `${((Math.min(Math.max(ms, from), to) - from) / (to - from)) * 100}%`;
  const share = (a: number, b: number) => Math.max(0.0015, (Math.min(b, to) - Math.max(a, from)) / (to - from));
  const w = (a: number, b: number) => `${share(a, b) * 100}%`;
  // A label only where it fits: about 7.5px a character on a lane roughly 1100px wide.
  const fits = (a: number, b: number, text: string | null) => share(a, b) * 1100 > Math.min(text?.length ?? 0, 14) * 7.5 + 8;
  const ticks: number[] = [];
  for (let h = from; h <= to; h += 4 * 3_600_000) ticks.push(h);
  const timed = t.planned.filter((e) => !e.all_day);
  const allDay = t.planned.filter((e) => e.all_day);
  const unlabelled = t.actual.some((b) => !b.intent);
  const showNow = t.is_today && now >= from && now <= to;

  return (
    <section aria-label="Planned and actual" className="space-y-1.5">
      {allDay.length > 0 ? (
        <p className="flex flex-wrap gap-2 pl-[66px]">
          {allDay.map((e) => (
            <span key={e.event_id} className="chip border-cy/50 text-cy">
              {e.title ?? "(no title)"}
            </span>
          ))}
        </p>
      ) : null}
      <div className="grid grid-cols-[66px_minmax(0,1fr)] items-center gap-y-1.5">
        <span />
        <div className="relative h-4 text-small text-dim">
          {ticks.map((h, i) => (
            <span
              key={h}
              className="absolute"
              style={{ left: x(h), transform: i === 0 ? "none" : i === ticks.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              {hm(h).slice(0, 2)}
            </span>
          ))}
        </div>

        <span className="text-small text-mute">Planned</span>
        <Track showNow={showNow} nowX={x(now)}>
          {timed.map((e) => (
            <a
              key={`${e.calendar_id}/${e.event_id}`}
              href={e.html_link ?? undefined}
              target="_blank"
              rel="noreferrer"
              className={`absolute top-1 bottom-1 overflow-hidden px-1 text-small leading-4 whitespace-nowrap text-cy ${e.fills ? "border border-cy/80 bg-cy/12" : "border border-dashed border-cy/40"}`}
              style={{ left: x(new Date(e.t_start).getTime()), width: w(new Date(e.t_start).getTime(), new Date(e.t_end).getTime()) }}
              title={`${clock(e.t_start)}–${clock(e.t_end)} ${e.title ?? ""}`}
            >
              {fits(new Date(e.t_start).getTime(), new Date(e.t_end).getTime(), e.title) ? e.title : null}
            </a>
          ))}
        </Track>

        <span className="text-small text-mute">Actual</span>
        <Track showNow={showNow} nowX={x(now)}>
          {t.actual.map((b) => {
            const a = new Date(b.t_start).getTime();
            const z = b.t_end ? new Date(b.t_end).getTime() : b.paused_at ? new Date(b.paused_at).getTime() : now;
            const look = b.committed
              ? "bg-or-deep text-txt"
              : !b.t_end
                ? "border border-or bg-or/15 text-or"
                : isBare(b)
                  ? "border border-dashed border-[#7a5530] text-dim"
                  : "border border-dashed border-or/80 text-mute";
            return (
              <button
                key={b.id}
                className={`absolute top-1 bottom-1 overflow-hidden px-1 text-left text-small leading-4 whitespace-nowrap ${look} ${selected === b.id ? "outline-2 outline-offset-1 outline-txt" : ""}`}
                style={{ left: x(a), width: w(a, z) }}
                onClick={() => onSelect(b.id)}
                title={`${clock(b.t_start)}–${b.t_end ? clock(b.t_end) : "now"} ${blockName(b)}${b.title && b.title !== blockName(b) ? ` · ${b.title}` : ""}`}
              >
                {fits(a, z, blockName(b)) ? blockName(b) : null}
              </button>
            );
          })}
        </Track>
      </div>
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 pl-[66px] text-small text-mute">
        <span className="flex items-center gap-2">
          <LegendMark />
          {unlabelled ? <span>Click a block to label it.</span> : null}
        </span>
        {t.phone ? (
          <span>
            Phone today <b className="font-medium text-txt">{duration(t.phone.screen_s)}</b> on screen · <b className="font-medium text-txt">{t.phone.pickups}</b> pickups ·{" "}
            <b className="font-medium text-txt">{t.phone.glances}</b> glances
            {t.phone.top.length > 0 ? ` · most ${t.phone.top.map((a) => a.name).join(", ")}` : ""}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** What the lanes' looks mean, behind a help mark: shown on hover, on focus, and held open by a click. */
function LegendMark() {
  const [open, setOpen] = useState(false);
  // Escape hides it even while hovered or focused, until the pointer or focus leaves.
  const [dismissed, setDismissed] = useState(false);
  const reset = () => {
    setOpen(false);
    setDismissed(false);
  };
  const ref = useRef<HTMLSpanElement>(null);
  // On the window: a pointer resting on the mark leaves the keyboard's focus elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== "Escape" || !el || !(el.matches(":hover") || el.contains(document.activeElement) || open)) return;
      setOpen(false);
      setDismissed(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <span ref={ref} className="group relative inline-flex" onMouseLeave={() => setDismissed(false)}>
      <button
        type="button"
        className="inline-grid size-5 place-content-center rounded-full border border-edge text-small leading-none text-mute hover:border-or/70 hover:text-txt"
        aria-label="What the lanes mean"
        aria-expanded={open}
        aria-controls="lanes-legend"
        onClick={() => {
          setDismissed(false);
          setOpen((v) => !v);
        }}
        onBlur={reset}
      >
        ?
      </button>
      <span
        id="lanes-legend"
        role="note"
        className={`absolute bottom-full left-0 z-20 mb-1.5 w-max max-w-[min(520px,80vw)] rounded-sm border border-edge bg-raised px-2.5 py-1.5 text-small text-mute shadow-lg ${open ? "block" : dismissed ? "hidden" : "hidden group-hover:block group-has-[:focus-visible]:block"}`}
      >
        Solid: counted · dashed: a guess, not counted · faint: unlabelled phone or place · outlined: running.
      </span>
    </span>
  );
}

function Track({ children, showNow, nowX }: { children: React.ReactNode; showNow: boolean; nowX: string }) {
  return (
    <div
      className="relative h-[26px] bg-well"
      style={{ backgroundImage: "repeating-linear-gradient(90deg, transparent 0 calc(100% / 24 - 1px), #171920 calc(100% / 24 - 1px) calc(100% / 24))" }}
    >
      {children}
      {showNow ? <span className="pointer-events-none absolute -top-1 -bottom-1 w-px bg-or" style={{ left: nowX }} /> : null}
    </div>
  );
}

/** The brief's first sentence is the morning priority. Let it wrap, even on the narrowest screen. */
function Brief({ body, opened, available }: { body: string; opened: boolean; available?: string | null }) {
  const [open, setOpen] = useState(opened);
  const { lead, rest } = splitBrief(body);
  return (
    <section className="day-brief">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="h-sec text-or">This morning</h2>
        <p id="brief-lead" className="text-lead font-medium wrap-anywhere">{lead}</p>
        {rest ? (
          <button className="btn btn-quiet btn-sm" aria-expanded={open} aria-controls="brief-rest" onClick={() => setOpen((v) => !v)}>
            {open ? "Less" : "The rest"}
          </button>
        ) : null}
        {available ? <span className="h-sec text-cy sm:ml-auto">{available}</span> : null}
      </div>
      {rest ? (
        <div id="brief-rest" hidden={!open} className="mt-2 whitespace-pre-wrap text-body leading-relaxed">
          {rest}
          <p className="mt-2 text-small text-mute">From the agent's morning run.</p>
        </div>
      ) : null}
    </section>
  );
}

/** Sends straight to the in-app Assistant inbox; replies arrive there (WhatsApp stays explicit backup). */
function AskAgent({ about, busy, refresh }: {
  about: string;
  busy: boolean;
  refresh: () => void;
}) {
  const { composer, state } = useSubmissionComposer();
  const context = { origin: "dashboard" as const, about };
  useEffect(() => {
    const dismiss = () => composer.dismissNotice();
    window.addEventListener(PAGE_ACTION, dismiss);
    return () => window.removeEventListener(PAGE_ACTION, dismiss);
  }, [composer]);
  const send = async () => {
    if (busy || !canSubmitDraft(state, context)) return;
    announcePageAction();
    const accepted = await composer.attempt(context, request => submitAskAgentFn({ data: request }));
    if (accepted) {
      announceAssistantChanged();
      refresh();
    }
  };
  return (
    <div className="grid gap-2" data-today-composer>
      <SubmissionFeedback composer={composer} state={state} />
      <form className="flex flex-wrap gap-2 sm:flex-nowrap" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input
          className="input min-w-0 flex-1"
          value={state.text}
          onChange={(e) => composer.edit(e.target.value)}
          placeholder="Message the assistant, or hand it something"
          aria-label="Ask the agent"
        />
        <button className="btn btn-secondary" disabled={busy || !canSubmitDraft(state, context)}>{submissionButtonLabel(state)}</button>
        <Link to="/assistant" className="btn btn-quiet">Assistant</Link>
      </form>
    </div>
  );
}

function TaskDetails({ task }: { task?: Data["tasks"][number] }) {
  if (!task) return null;
  const details = [task.done ? "done today" : task.due ? `due ${shortDate(task.due)}` : null, task.waiting_on ? `waiting on ${task.waiting_on}` : null, task.parent]
    .filter(Boolean).join(" · ");
  return details ? <small className="block text-small text-mute">{details}</small> : null;
}

function NeedsYou({ data, busy, act }: { data: Data; busy: boolean; act: Act }) {
  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  return (
    <Panel title="Flagged for you" aside={`${data.needsYou.length} flagged by the agent`}>
      <ul>
        {data.needsYou.map((n) => (
          <li key={n.id} className="py-2.5 wrap-anywhere">
            <p className="flex items-baseline gap-2.5 font-medium">
              <Star size={9} className="translate-y-[-1px] text-or" />
              <Link to="/goals" search={{ id: n.id }} className="hover:text-or">{n.title}</Link>
            </p>
            <TaskDetails task={byId.get(n.id)} />
            {n.note ? <p className="mt-0.5 mb-2 ml-[19px] text-body text-mute">{n.note}</p> : null}
            <div className="ml-[19px] flex items-center gap-2">
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => taskDoneFn({ data: { id: n.id, done: true } }))}>
                Done
              </button>
              <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => act(() => unflagFn({ data: { id: n.id } }))}>
                Seen
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function PersonalTasks({ data, busy, act }: { data: Data; busy: boolean; act: Act }) {
  const open = data.tasks.filter((x) => !x.done);
  const suggested = data.suggestion?.pick?.task_id;
  const shown = [...open.filter((t) => t.id !== suggested && !t.agent && !t.flagged && !t.waiting_on).slice(0, 6), ...data.tasks.filter((x) => x.done && !x.agent)];
  return (
    <Panel
      title="Your tasks"
      aside={
        <Link to="/goals" className="hover:text-txt">
          All {open.length} tasks
        </Link>
      }
    >
      {shown.length === 0 ? <Empty>{open.length ? "No other tasks ready to start." : "No open tasks."}</Empty> : null}
      <ul>
        {shown.map((task) => (
          <li key={task.id} className="flex items-start gap-3 py-2">
            <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-start gap-3 wrap-anywhere">
              <TaskCheck id={task.id} title={task.title} done={task.done} act={act} className="mt-1 size-5" />
              <span>
                <span className={task.done ? "text-dim line-through" : ""}>{task.title}</span>
                <TaskDetails task={task} />
              </span>
            </label>
            {!task.done ? <span className="ml-auto"><TimeThis id={task.id} label={task.title} /></span> : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * Each goal as facts: its committed hours in the last seven days against its target when it has one, and when it
 * was last touched. A goal with no hours reads "No data yet", never 0 against a target: an empty week is as likely
 * a silent phone as time not spent.
 */
function Goals({ goals, now }: { goals: Data["goals"]; now: number }) {
  const [all, setAll] = useState(false);
  return (
    <Panel title="Goals" aside="Committed hours · last 7 days">
      {goals.length === 0 ? <Empty>No goals yet. Add one in Goals.</Empty> : null}
      <ul>
        {(all ? goals : goals.slice(0, 3)).map((g) => (
          <li key={g.id} className="py-[7px]" data-goal>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
              <Link to="/goals" search={{ id: g.id }} className="link wrap-anywhere underline-offset-4 hover:text-or">
                {g.title}
              </Link>
              <span className={`col-start-1 text-small tabular-nums ${g.hours > 0 ? "text-txt" : "text-mute"}`}>
                {weekHoursLabel(g.hours, g.target)}
              </span>
              <div className="col-start-2 row-span-2 row-start-1"><TimeThis id={g.id} label={g.title} /></div>
            </div>
            <div className="mt-1 grid grid-cols-[1fr_auto] items-center gap-3">
              {g.hours > 0 && g.target ? <Meter value={g.hours} target={g.target} /> : <span />}
              <span className="text-small text-dim">{g.last_touched ? `last touched ${ago(g.last_touched, now)}` : ""}</span>
            </div>
          </li>
        ))}
      </ul>
      {goals.length > 3 ? <button className="mt-2 self-start text-small text-or hover:underline" aria-expanded={all}
        onClick={() => setAll(!all)}>{all ? "Show fewer" : `All ${goals.length} goals`}</button> : null}
    </Panel>
  );
}

/** Where the day's counted time went: goals and projects first, then the categories that are no goal, then what was not counted. */
function TimeWent({ breakdown: b, isToday }: { breakdown: Data["today"]["breakdown"]; isToday: boolean }) {
  const Row = ({ title, seconds, quiet }: { title: string; seconds: number; quiet?: boolean }) => (
    <li className="grid grid-cols-[1fr_auto] items-baseline gap-3 py-[5px]" data-time-row={title}>
      <span className={quiet || seconds === 0 ? "text-mute" : ""}>{title}</span>
      <span className={`text-small whitespace-nowrap ${seconds > 0 && !quiet ? "text-txt" : "text-dim"}`}>{seconds > 0 ? duration(seconds) : "—"}</span>
    </li>
  );
  return (
    <Panel title={isToday ? "Where today went" : "Where the day went"} aside={b.counted_s > 0 ? `${duration(b.counted_s)} counted` : "No data yet"}>
      {b.intents.length > 0 ? (
        <ul className="mb-2 border-b border-line pb-2">
          {b.intents.map((r) => (
            <Row key={r.id} title={r.title} seconds={r.seconds} />
          ))}
        </ul>
      ) : null}
      <p className="text-small text-dim">Not goals</p>
      <ul>
        {b.categories.map((c) => (
          <Row key={c.title} title={c.title} seconds={c.seconds} />
        ))}
        {b.uncounted_s > 0 ? <Row title="Not counted (unlabelled, or a guess)" seconds={b.uncounted_s} quiet /> : null}
      </ul>
    </Panel>
  );
}

/** Show log progress first. Phone evidence is context for deciding whether to log. */
function Habits({ habits, busy, act }: { habits: Data["today"]["habits"]; busy: boolean; act: Act }) {
  const [all, setAll] = useState(false);
  return (
    <Panel title="Habits" aside="Today · last 7 days">
      {habits.length === 0 ? <Empty>No habits yet. Add one in Goals.</Empty> : null}
      <ul>
        {(all ? habits : habits.slice(0, 4)).map((h) => (
          <li key={h.id} className="grid grid-cols-[1fr_auto] items-start gap-3 py-[7px]" data-habit={h.title}>
            <span className="min-w-0 wrap-anywhere">
              <Link to="/goals" search={{ id: h.id }} className="link mr-2 underline-offset-4 hover:text-or">
                {h.title}
              </Link>
              <span className="inline-block text-small tabular-nums">{habitLogLabel(h)}</span>
              <small className="block text-small text-mute">
                {h.evidence ? <>{h.evidence.seen ? "Sensed by phone" : "Phone"} · {h.evidence.line}</> : "No sensor for this one"}
              </small>
            </span>
            <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => habitFn({ data: { id: h.id } }), `Logged “${h.title}”.`)}>
              {h.logged_today ? "Log again" : "Did it"}
            </button>
          </li>
        ))}
      </ul>
      {habits.length > 4 ? <button className="mt-2 self-start text-small text-or hover:underline" aria-expanded={all}
        onClick={() => setAll(!all)}>{all ? "Show fewer" : `All ${habits.length} habits`}</button> : null}
    </Panel>
  );
}

const SOURCE: Record<string, string> = { android: "phone", gmail: "mail", calendar: "calendar", agent: "agent", manual: "you", google_tasks: "tasks", system: "system" };

/** A day gone by: what the nightly run wrote about it, and everything recorded on it. */
function DayRecord({ record, timezone, highlight }: { record: NonNullable<Data["record"]>; timezone: string; highlight?: string }) {
  const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  return (
    <div className="grid items-start gap-[22px] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel
        title="The day, written up"
        aside={
          record.page ? (
            <Link to="/notes" search={{ slug: record.page.slug }} className="btn btn-secondary btn-sm">
              Open in Notebook
            </Link>
          ) : undefined
        }
        bodyClass="px-7 py-5"
      >
        {record.unavailable ? <p role="status">Day page unavailable. {record.unavailable}</p> : record.page ? <Markdown source={record.page.body.trim()} unavailable={slug => !record.page?.links.includes(slug)} /> : <Empty>The nightly run did not write this day up.</Empty>}
      </Panel>
      <Panel title="Recorded" aside={record.timeline.length ? `${record.timeline.length}` : undefined}>
        {record.timeline.length === 0 ? <Empty>Nothing was recorded on this day.</Empty> : null}
        <ul>
          {record.timeline.map((o) => (
            <li
              key={o.id}
              className={`grid grid-cols-[48px_72px_minmax(0,1fr)] items-baseline gap-x-3 border-t border-line py-1.5 first:border-t-0 ${o.bulk ? "opacity-50" : ""} ${highlight && o.ids.includes(highlight) ? "row-sel" : ""}`}
            >
              <span className="text-small text-mute">{clock(o.t)}</span>
              <span className={`text-small ${o.source === "agent" ? "text-cy" : "text-dim"}`}>{SOURCE[o.source] ?? o.source}</span>
              <span className="min-w-0">
                {o.title ?? "(untitled)"}
                {o.detail ? <span className="text-mute"> · {o.detail}</span> : null}
                {o.bulk ? <span className="text-dim"> · bulk</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function BlockPanel({ block: b, data, busy, act, clock, onClose, inputId = "relabel-search" }: {
  block: Block; data: Data; busy: boolean; act: Act; clock: (iso: string) => string; onClose: () => void; inputId?: string;
}) {
  const date = data.today.date;
  const [remember, setRemember] = useState(false);
  const [start, setStart] = useState(clock(b.t_start));
  const [end, setEnd] = useState(b.t_end ? clock(b.t_end) : "");
  const [splitAt, setSplitAt] = useState("");
  const calendar = b.origin === "calendar";
  const fill = calendar || b.origin === "auto_activity" || b.origin === "place";
  const closed = b.t_end !== null;

  return (
    <Panel
      framed
      title={
        <>
          {blockName(b)}
          {b.title && b.title !== blockName(b) ? <span className="ml-2 font-sans text-body font-normal tracking-normal text-mute normal-case">{b.title}</span> : null}
        </>
      }
      aside={
        <button className="btn btn-quiet btn-sm" onClick={onClose}>
          Close
        </button>
      }
    >
      <p className="text-body text-mute">
        {clock(b.t_start)}–{b.t_end ? clock(b.t_end) : "now"} · {b.inference ? `inferred from ${b.inference.source}: ${b.inference.reason}` : fromWhere(b.origin)} ·{" "}
        {b.committed
          ? `counted${b.committed_via && b.committed_via !== "ui" ? `, labelled by ${b.committed_via === "rule" ? "a rule" : `the ${b.committed_via}`}` : ""}`
          : !closed
            ? "running; it counts when you stop it"
            : isBare(b)
              ? "not counted; label it if it was for something"
              : "a guess, not counted until you label it"}
        {b.mismatch ? <span className="ml-2 chip border-or/60 text-or">{b.mismatch}</span> : null}
      </p>

      <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body font-medium">{b.committed ? "Change it to" : "It was"}</span>
            {!b.committed && closed && b.intent_id ? (
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => recategorizeFn({ data: { blockId: b.id, intentId: b.intent_id! } }), `Counted as “${b.intent}”.`)}>
                {b.intent}
              </button>
            ) : null}
            {b.committed ? (
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => act(() => uncommitFn({ data: { blockId: b.id } }), "Not counted any more.")}>
                Don't count it
              </button>
            ) : null}
          </div>
          <IntentPicker
            inputId={inputId}
            intents={data.intents}
            recent={data.recent}
            onPick={(i: PickIntent) => act(() => recategorizeFn({ data: { blockId: b.id, intentId: i.id, rememberTitle: calendar && remember, remember: !calendar && remember } }), `Labelled “${i.title}”.`).then(onClose)}
          />
          {(calendar && b.title) || b.origin === "auto_activity" || b.origin === "place" ? (
            <label className="flex items-center gap-2 text-body text-mute">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {calendar
                ? `Label every “${b.title}” this way from now on`
                : b.origin === "place"
                  ? `Label time ${b.title ? b.title.replace(/^At /, "at ") : "here"} this way from now on`
                  : "Label this app this way from now on"}
            </label>
          ) : null}
        </div>

        {closed ? (
          <div className="flex flex-wrap items-end gap-2 lg:max-w-[360px] lg:border-l lg:border-line lg:pl-5">
            {!fill ? (
              <>
                <label className="flex flex-col gap-1 text-small text-mute">
                  Start
                  <input className="input w-[136px]" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1 text-small text-mute">
                  End
                  <input className="input w-[136px]" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
                </label>
                <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => editBlockFn({ data: { blockId: b.id, date, start, end } }), "Times changed.")}>
                  Save times
                </button>
              </>
            ) : null}
            <label className="flex flex-col gap-1 text-small text-mute">
              Split at
              <input className="input w-[136px]" type="time" value={splitAt} onChange={(e) => setSplitAt(e.target.value)} />
            </label>
            <button
              className="btn btn-secondary"
              disabled={busy || !splitAt}
              onClick={() => act(() => splitBlockFn({ data: { blockId: b.id, date, at: splitAt } }), fill ? "Split. Label one half now, or the next sync will join them again." : "Split.")}
            >
              Split
            </button>
            {!fill ? (
              <button className="btn btn-secondary btn-danger" disabled={busy} onClick={() => act(() => deleteBlockFn({ data: { blockId: b.id } }), "Deleted.").then(onClose)}>
                Delete
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
