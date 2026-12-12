// The one manual timer on the web: Start, Stop and Switch, in the head of every page. Starting or switching opens a
// picker over the page; a start while a timer runs closes the running block and opens the next in one transaction
// (startManualBlock), and a block that ran a minute counts the moment it closes. There is no pause here: stopping and
// starting again says the same thing, and a block never holds a pause anyway.
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { timerFn, timerOptionsFn, undoBlockFn } from "../server/functions/today.js";
import { useNow } from "./clock.js";
import { duration } from "./format.js";
import { IntentPicker } from "./IntentPicker.js";
import { PAGE_ACTION, announcePageAction } from "./ui.js";

export interface RunningTimer {
  id: string;
  intent_id: string | null;
  t_start: string;
  paused_at: string | null;
  title: string | null;
  intent: string | null;
}

type Options = Awaited<ReturnType<typeof timerOptionsFn>>;
type Undo = NonNullable<Awaited<ReturnType<typeof timerFn>>["undo"]>;

// The stop snapshot records what actually happened, even if another device stopped first.
type MoveResult = { undo: Undo | null; changed?: boolean };

function stopMessage({ undo, changed }: MoveResult) {
  if (changed) return "Timer changed elsewhere. The new timer is still running.";
  if (!undo) return "Timer was already stopped.";
  return undo.after === null ? "Under a minute. No time saved." : "Stopped. Time saved.";
}

const TimerContext = createContext<{ control: ReactNode; busy: boolean; running: RunningTimer | null; start: (id: string | null, title: string) => void } | null>(null);

export function TimerControl() {
  return useContext(TimerContext)?.control;
}

/** Use the same write, pending state, error and refresh as the header picker. */
export function TimeThis({ id, label, note, again }: { id: string | null; label: string; note?: string | null; again?: boolean }) {
  const timer = useContext(TimerContext);
  if (!timer) return null;
  const run = timer.running;
  if (run && (id ? run.intent_id === id && (!note || note === run.title) : !!note && run.title === note)) {
    return <span className="text-small text-or">{run.paused_at ? "Paused" : "Running"}</span>;
  }
  const action = timer.running ? "Switch to" : again ? "Restart" : "Start";
  return (
    <button type="button" className="time-this" aria-label={`${action} ${label}`} disabled={timer.busy}
      onClick={() => timer.start(id, note?.slice(0, 200) ?? "")}>
      <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1l8 5-8 5z" fill="currentColor" /></svg>
      {timer.running ? "Switch" : action}
    </button>
  );
}

export function TimerProvider({ running: run, children }: { running: RunningTimer | null; children: ReactNode }) {
  const router = useRouter();
  const now = useNow(run ? 20_000 : null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  // What the last move left to say, with the Undo a stop offers. The offer holds the snapshot the server returned and
  // ends at the next action anywhere on the page or a navigation: each bumps `epoch`, and a stop installs its offer
  // only if nothing bumped it while the stop ran.
  const [said, setSaid] = useState<{ text: string; undo: Undo | null } | null>(null);
  const epoch = useRef(0);
  const endOffer = () => {
    epoch.current++;
    setSaid(null);
  };
  const href = useRouterState({ select: (s) => s.location.href });
  useEffect(endOffer, [href]);
  useEffect(() => {
    window.addEventListener(PAGE_ACTION, endOffer);
    return () => window.removeEventListener(PAGE_ACTION, endOffer);
  }, []);

  const move = async (fn: () => Promise<MoveResult>, done?: (result: MoveResult) => string) => {
    if (busy) return;
    setBusy(true);
    announcePageAction();
    const mine = epoch.current;
    try {
      const r = await fn();
      if (done && epoch.current === mine) setSaid({ text: done(r), undo: r.undo });
    } catch (err) {
      setSaid({ text: err instanceof Error ? err.message : String(err), undo: null });
    }
    try {
      await router.invalidate();
    } finally {
      setBusy(false);
    }
  };
  const start = (intentId: string | null, title: string) => {
    setPicking(false);
    document.querySelector("[data-timer-head]")?.scrollIntoView({ block: "nearest" });
    return move(() => timerFn({ data: { action: "start", intentId, title: title.trim() || null } }));
  };

  const paused = run ? run.paused_at !== null : false;
  const elapsed = run ? Math.max(0, ((run.paused_at ? new Date(run.paused_at).getTime() : now) - new Date(run.t_start).getTime()) / 1000) : 0;

  const control = (
    <>
      <span data-timer-head className="flex max-w-full flex-wrap items-center gap-2">
      {said ? (
        <span role="status" data-timer-said className="flex items-center gap-2 text-small text-mute">
          {said.text}
          {said.undo ? (
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void move(async () => {
              await undoBlockFn({ data: said.undo! });
              return { undo: null };
            }, () => "Put back.")}>
              Undo
            </button>
          ) : null}
        </span>
      ) : null}
      {run ? (
        <div data-timer="running" className="flex max-w-full flex-wrap items-center gap-2 rounded-sm border border-or/60 bg-or/10 py-1 pr-1 pl-3">
          {/* The label opens the block on Today, where it can be relabelled, split or have its times changed. */}
          <Link to="/" search={{ block: run.id }} className="flex min-w-0 items-center gap-2 text-small leading-6 hover:text-or" title="Open this block on Today">
            <span className={`size-1.5 shrink-0 rounded-full bg-or ${paused ? "opacity-40" : ""}`} />
            <span className="max-w-[240px] truncate">
              {run.intent ?? "Uncategorized"}
              {run.title ? <span className="text-mute"> — {run.title}</span> : null}
            </span>
            <span className="cond font-semibold text-or" suppressHydrationWarning>
              {duration(elapsed)}
            </span>
            {paused ? <span className="text-dim">paused</span> : null}
          </Link>
          {paused ? (
            <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => void move(() => timerFn({ data: { action: "resume" } }))}>
              Resume
            </button>
          ) : null}
          <button className="btn btn-quiet btn-sm" disabled={busy} aria-haspopup="dialog" onClick={() => setPicking(true)}>
            Switch
          </button>
          <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void move(() => timerFn({ data: { action: "stop", blockId: run.id } }), stopMessage)}>
            Stop
          </button>
        </div>
      ) : (
        <button className="btn btn-primary" disabled={busy} aria-haspopup="dialog" onClick={() => setPicking(true)}>
          Start timer
        </button>
      )}
      </span>
      {picking ? <TimerPicker switching={run !== null} onStart={start} onClose={() => setPicking(false)} /> : null}
    </>
  );
  return <TimerContext.Provider value={{ control, busy, running: run, start }}>{children}</TimerContext.Provider>;
}

/** What to time: a goal, project, habit or task, a category that is no goal, or nothing yet. Picking one starts it. */
function TimerPicker({ switching, onStart, onClose }: { switching: boolean; onStart: (intentId: string | null, title: string) => void; onClose: () => void }) {
  const [options, setOptions] = useState<Options | null>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState("");
  useEffect(() => {
    void timerOptionsFn().then(setOptions, () => setFailed(true));
  }, []);
  useEffect(() => {
    if (options) document.getElementById("timer-search")?.focus();
  }, [options]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const name = switching ? "Switch the timer" : "Start the timer";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/55 px-4 pt-[min(14dvh,6rem)] pb-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div id="timer-picker" className="panel panel-framed min-w-0 w-full max-w-[620px] wrap-anywhere" role="dialog" aria-label={name}>
        <div className="face space-y-3 px-5 py-4 text-left">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h-sec">{name}</h2>
            <button className="btn btn-quiet btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
          {options ? (
            <>
              <input className="input" placeholder="What are you doing? (optional)" aria-label="What are you doing?" value={title} onChange={(e) => setTitle(e.target.value)} />
              <IntentPicker inputId="timer-search" intents={options.intents} recent={options.recent} onPick={(i) => onStart(i.id, title)} />
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <span className="text-small text-mute">Not a goal</span>
                {options.categories.map((c) => (
                  <button key={c.id} type="button" className="btn btn-secondary btn-sm" data-category onClick={() => onStart(c.id, title)}>
                    {c.title}
                  </button>
                ))}
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => onStart(null, title)}>
                  No label yet
                </button>
              </div>
            </>
          ) : (
            <p role="status" className="py-2 text-mute">{failed ? "Couldn’t load timer choices. Close and reopen to try again." : "Loading timer choices…"}</p>
          )}
        </div>
      </div>
    </div>
  );
}
