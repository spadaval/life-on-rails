// Goals' Manage tasks (lor-uh4l): every task in one list, to change many at once. A view (Open,
// Waiting, With the agent, Later, Done), filters (what it counts toward, due, where it came from,
// recent, words), several selected at once and changed together (done, due, later, moved, given
// to the agent or taken back, deleted), and the keyboard throughout. It is a mode of Goals, opened
// from the open-task count in Goals' head or with `m`; Goals' own view gains no control for it.
import { useEffect, useRef, useState } from "react";
import { dueLabel } from "./format.js";
import { type GraphNode, TaskCheck } from "./IntentEditor.js";
import { Key, typing } from "./QuickAdd.js";
import { Empty, Star } from "./ui.js";
import { bulkTasksFn, taskDoneFn } from "../server/functions/graph.js";
import { DUE, type DueFilter, FROM, type Filters, type FromFilter, VIEWS, type View, countsToward, filterTasks, inView, quickDates } from "../shared/manageTasks.js";

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;

export interface ManageSearch {
  view?: View;
  for?: string;
  due?: DueFilter;
  from?: FromFilter;
  recent?: boolean;
  q?: string;
}

type BulkAction =
  | { op: "done" } | { op: "due"; due: string | null } | { op: "later"; until: string | null } | { op: "active" }
  | { op: "assign"; assignee: "owner" | "agent" } | { op: "parent"; parentId: string | null } | { op: "delete" };

export function ManageTasks({ nodes, parents, today, search, set, selected, onOpen, act, onExit }: {
  /** Everything live (not archived), so a task's goals can be found through its projects. */
  nodes: GraphNode[];
  /** What a task can be moved under. */
  parents: GraphNode[];
  today: string;
  search: ManageSearch;
  set: (patch: ManageSearch) => void;
  /** The task open beside the list. */
  selected: string | null;
  onOpen: (id: string | null) => void;
  act: Act;
  onExit: () => void;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [help, setHelp] = useState(false);
  const filterBox = useRef<HTMLInputElement>(null);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const tasks = nodes.filter((n) => n.type === "task");
  const ancestors = (n: GraphNode) => countsToward(n, byId);
  const view: View = search.view ?? "open";
  const filters: Filters = { view, for: search.for, due: search.due, from: search.from, recent: search.recent, q: search.q };
  const rows = filterTasks(tasks, filters, today, ancestors);
  const count = (v: View) => tasks.filter((n) => inView(v, n)).length;
  // A pick that left the list (done, moved to another view, filtered out) is no longer picked.
  const pickedIds = rows.filter((n) => picked.has(n.id)).map((n) => n.id);
  const filtering = !!(search.for || search.due || search.from || search.recent || search.q);
  const pick = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const pickAll = () => setPicked(pickedIds.length === rows.length ? new Set() : new Set(rows.map((n) => n.id)));
  const run = (ids: string[], action: BulkAction, said: string) =>
    act(async () => {
      const r = await bulkTasksFn({ data: { ids, action } });
      if (r.skipped) throw new Error(`${said}: ${r.changed}. ${r.skipped} skipped (not tasks).`);
    }, `${said}: ${ids.length === 1 ? `“${byId.get(ids[0]!)?.title ?? "1 task"}”` : `${ids.length} tasks`}.`).then((ok) => {
      if (ok) setPicked(new Set());
    });

  // Single keys, when no field has the focus: j and k (or the arrows) move, x selects, a selects
  // all, Enter opens, d marks done, l puts off to Later, / filters, ? lists the keys, Escape closes.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    const i = cursor ? rows.findIndex((n) => n.id === cursor) : -1;
    const at = i >= 0 ? rows[i] : undefined;
    const targets = pickedIds.length ? pickedIds : at ? [at.id] : [];
    const move = (d: number) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + d))];
      if (!next) return;
      setCursor(next.id);
      document.getElementById(`task-${next.id}`)?.scrollIntoView({ block: "nearest" });
      if (selected) onOpen(next.id);
    };
    const handled = () => e.preventDefault();
    if (e.key === "j" || e.key === "ArrowDown") (handled(), move(1));
    else if (e.key === "k" || e.key === "ArrowUp") (handled(), move(-1));
    else if ((e.key === "Enter" || e.key === "o") && at) (handled(), onOpen(at.id));
    else if (e.key === "x" && at) (handled(), pick(at.id));
    else if (e.key === "a") (handled(), pickAll());
    else if (e.key === "d" && targets.length) {
      handled();
      if (pickedIds.length) void run(pickedIds, { op: "done" }, "Done");
      else if (at) void act(() => taskDoneFn({ data: { id: at.id, done: at.status !== "done" } }), at.status === "done" ? `Open again: “${at.title}”.` : `Done: “${at.title}”.`);
    } else if (e.key === "l" && targets.length && view !== "later") (handled(), void run(targets, { op: "later", until: null }, "Moved to Later"));
    else if (e.key === "/") (handled(), filterBox.current?.focus());
    else if (e.key === "?") (handled(), setHelp((h) => !h));
    else if (e.key === "Escape") {
      if (help) setHelp(false);
      else if (selected) onOpen(null);
      else if (picked.size) setPicked(new Set());
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <section aria-label="Manage tasks" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="h-sec mr-auto">Manage tasks</h2>
        <button className="btn btn-quiet btn-sm" onClick={onExit}>
          Back to Goals
        </button>
      </div>

      <nav className="flex flex-wrap border-b border-line" aria-label="Which tasks">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => {
              setPicked(new Set());
              set({ view: v.id === "open" ? undefined : v.id });
            }}
            aria-current={view === v.id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3.5 py-2 text-body ${view === v.id ? "border-or text-txt" : "border-transparent text-mute hover:text-txt"}`}
          >
            {v.label}
            <span className="ml-1.5 text-small text-dim">{count(v.id)}</span>
          </button>
        ))}
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={filterBox}
          className="input w-auto max-w-[220px] min-w-[110px] grow basis-[110px] py-1"
          placeholder="Filter…  /"
          aria-label="Filter by words"
          value={search.q ?? ""}
          onChange={(e) => set({ q: e.target.value || undefined })}
          onKeyDown={(e) => e.key === "Escape" && (e.currentTarget.blur(), set({ q: undefined }))}
        />
        <Choice label="For" value={search.for} onChange={(v) => set({ for: v })} options={parents.map((p) => ({ id: p.id, label: p.title, hint: p.type }))} />
        <Choice label="Due" value={search.due} onChange={(v) => set({ due: v as DueFilter | undefined })} options={DUE.map((d) => ({ id: d.id, label: d.label }))} />
        <Choice label="From" value={search.from} onChange={(v) => set({ from: v as FromFilter | undefined })} options={FROM.map((d) => ({ id: d.id, label: d.label }))} />
        <button className={`btn btn-secondary btn-sm shrink-0 ${search.recent ? "" : "text-mute"}`} aria-pressed={!!search.recent} onClick={() => set({ recent: search.recent ? undefined : true })}>
          Last 7 days
        </button>
        {filtering ? (
          <button className="btn btn-quiet btn-sm shrink-0" onClick={() => set({ for: undefined, due: undefined, from: undefined, recent: undefined, q: undefined })}>
            Clear
          </button>
        ) : null}
      </div>

      {pickedIds.length ? (
        <BulkBar ids={pickedIds} view={view} parents={parents} today={today} run={run} onClear={() => setPicked(new Set())} />
      ) : null}

      {rows.length === 0 ? (
        <Empty>{filtering ? "Nothing matches these filters." : view === "open" ? "Nothing open. Press q to add a task." : "Nothing here."}</Empty>
      ) : (
        <div>
          <p className="mb-1 flex items-center gap-3 text-small text-dim">
            <span>{rows.length === 1 ? "1 task" : `${rows.length} tasks`}</span>
            <button className="btn btn-quiet btn-sm" onClick={pickAll}>
              {pickedIds.length === rows.length ? "Select none" : "Select all"}
            </button>
          </p>
          <ul className="border-t border-line" aria-label="Tasks">
            {rows.map((n) => (
              <ManageRow
                key={n.id}
                node={n}
                today={today}
                open={selected === n.id}
                cursor={cursor === n.id}
                picked={picked.has(n.id)}
                onOpen={() => {
                  setCursor(n.id);
                  onOpen(selected === n.id ? null : n.id);
                }}
                onPick={() => {
                  setCursor(n.id);
                  pick(n.id);
                }}
                act={act}
              />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-dim">
        <button
          className="btn btn-quiet btn-sm size-6 justify-center rounded-full border border-edge p-0"
          aria-label="Keyboard shortcuts"
          aria-expanded={help}
          aria-controls="task-keys"
          title="Keyboard shortcuts (?)"
          onClick={() => setHelp(!help)}
        >
          ?
        </button>
        {help ? (
          <span id="task-keys">
            <Key>j</Key> <Key>k</Key> move · <Key>Enter</Key> open · <Key>x</Key> select · <Key>a</Key> select all · <Key>d</Key> done · <Key>l</Key> later · <Key>/</Key> filter · <Key>q</Key> add · <Key>Esc</Key> close
          </span>
        ) : (
          <span>Select by a row's left edge, Shift-click or x.</span>
        )}
      </div>
    </section>
  );
}

/**
 * A filter's choice: a quiet button that opens a list, the chosen value on it. A long value is cut,
 * and the button's title has it whole.
 */
function Choice({ label, value, options, onChange, always = false }: {
  label: string;
  value: string | undefined;
  options: { id: string; label: string; hint?: string }[];
  onChange: (v: string | undefined) => void;
  /** An action rather than a filter: no "Any", and nothing shown as chosen. */
  always?: boolean;
}) {
  const current = always ? undefined : options.find((o) => o.id === value);
  return (
    <label
      className={`relative inline-flex shrink-0 items-center rounded-sm border text-small leading-6 ${current ? "border-or/70 text-txt" : "border-edge text-mute"} hover:border-or/70`}
      title={current ? `${label}: ${current.label}` : undefined}
    >
      <span className="pointer-events-none flex items-center gap-1.5 py-1 pr-6 pl-3 whitespace-nowrap">
        {label}
        {current ? <span className="max-w-[140px] truncate text-txt">{current.label}</span> : null}
      </span>
      <select className="absolute inset-0 cursor-pointer opacity-0" aria-label={label} value={always ? "" : value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{always ? `${label}…` : "Any"}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.hint ? `${o.label} (${o.hint})` : o.label}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-2 text-dim" width="8" height="5" viewBox="0 0 8 5" aria-hidden="true">
        <path d="M0 0h8L4 5z" fill="currentColor" />
      </svg>
    </label>
  );
}

function ManageRow({ node: n, today, open, cursor, picked, onOpen, onPick, act }: {
  node: GraphNode; today: string; open: boolean; cursor: boolean; picked: boolean; onOpen: () => void; onPick: () => void; act: Act;
}) {
  const done = n.status === "done";
  const past = !done && n.due_local !== null && n.due_local < today;
  return (
    <li id={`task-${n.id}`} data-task className={`group relative flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line py-[7px] pr-2 pl-4 ${open || picked ? "row-sel" : cursor ? "bg-raised" : "hover:bg-raised"}`}>
      <button
        className={`absolute inset-y-0 left-0 w-[9px] ${picked ? "bg-or" : cursor ? "bg-or/50" : "bg-line group-hover:bg-edge"}`}
        onClick={onPick}
        aria-label={picked ? `Unselect ${n.title}` : `Select ${n.title}`}
        aria-pressed={picked}
      />
      <TaskCheck id={n.id} title={n.title} done={done} act={act} className="size-[15px]" />
      <button className="flex min-w-[10rem] flex-1 basis-[12rem] items-center gap-2 text-left" onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey ? onPick() : onOpen())} aria-expanded={open}>
        {n.flagged_at ? <Star size={9} className="text-or" /> : null}
        <span className={`[overflow-wrap:anywhere] ${done ? "text-dim line-through" : ""}`}>{n.title}</span>
      </button>
      {/* What else there is to know about it; below the title when the row is too narrow for both. */}
      <span className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-2 text-small">
        {n.status === "waiting" ? <span className="min-w-0 [overflow-wrap:anywhere] text-mute">waiting on {n.waiting_on ?? "someone"}</span> : null}
        {n.assignee === "agent" && !done ? <span className="tag-agent">agent</span> : null}
        {n.parents[0] ? <span className="hidden max-w-[220px] truncate text-dim sm:block" title={n.parents[0].title}>{n.parents[0].title}</span> : null}
        {n.due_local ? <span className={`min-w-[68px] text-right ${n.due_local === today && !done ? "text-or" : past ? "text-txt" : "text-mute"}`}>{dueLabel(n.due_local, today)}</span> : null}
      </span>
    </li>
  );
}

/** What can be done to the selected tasks at once. */
function BulkBar({ ids, view, parents, today, run, onClear }: {
  ids: string[]; view: View; parents: GraphNode[]; today: string; run: (ids: string[], action: BulkAction, said: string) => Promise<void>; onClear: () => void;
}) {
  const dates = quickDates(today);
  return (
    <div role="toolbar" aria-label="Change the selected tasks" className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-sm border border-or/50 bg-panel px-3 py-2 text-small">
      <span className="mr-1 font-medium">{ids.length} selected</span>
      {view !== "done" ? (
        <button className="btn btn-primary btn-sm" onClick={() => run(ids, { op: "done" }, "Done")}>
          Done
        </button>
      ) : null}
      <Choice label="Due" always onChange={(v) => v && run(ids, { op: "due", due: v === "none" ? null : v }, "Rescheduled")} options={[...dates.map((d) => ({ id: d.ymd, label: d.label })), { id: "none", label: "No date" }]} value={undefined} />
      <DueOn onSet={(due) => run(ids, { op: "due", due }, "Rescheduled")} />
      {view === "later" || view === "done" ? (
        <button className="btn btn-secondary btn-sm" onClick={() => run(ids, { op: "active" }, "Brought back")}>
          Bring back
        </button>
      ) : (
        <Choice label="Later" always onChange={(v) => v && run(ids, { op: "later", until: v === "none" ? null : v }, "Moved to Later")} options={[...dates.slice(1).map((d) => ({ id: d.ymd, label: `until ${d.label.toLowerCase()}` })), { id: "none", label: "until I bring it back" }]} value={undefined} />
      )}
      <Choice label="Move to" always onChange={(v) => v && run(ids, { op: "parent", parentId: v === "none" ? null : v }, "Moved")} options={[...parents.map((p) => ({ id: p.id, label: p.title, hint: p.type })), { id: "none", label: "Nothing (one-off)" }]} value={undefined} />
      {view === "agent" ? (
        <button className="btn btn-secondary btn-sm" onClick={() => run(ids, { op: "assign", assignee: "owner" }, "Taken back")}>
          Take back
        </button>
      ) : view === "open" || view === "waiting" ? (
        // Only an active or waiting task can go to the agent's queue; Later's and Done's can't.
        <button className="btn btn-secondary btn-sm" onClick={() => run(ids, { op: "assign", assignee: "agent" }, "Given to the agent")}>
          Give to the agent
        </button>
      ) : null}
      <button className="btn btn-secondary btn-danger btn-sm" onClick={() => confirm(`Delete ${ids.length === 1 ? "this task" : `${ids.length} tasks`}? This can't be undone.`) && run(ids, { op: "delete" }, "Deleted")}>
        Delete
      </button>
      <button className="btn btn-quiet btn-sm ml-auto" onClick={onClear}>
        Clear
      </button>
    </div>
  );
}

/**
 * A due date typed or picked for the whole selection. The date input changes as each part is typed
 * (the year's first digit is already a valid date, year 2), so nothing is written until Set, or
 * Enter, applies the date as it stands once complete.
 */
function DueOn({ onSet }: { onSet: (due: string) => void }) {
  const [draft, setDraft] = useState("");
  const ready = /^[12]\d{3}-\d{2}-\d{2}$/.test(draft);
  const apply = () => ready && onSet(draft);
  return (
    <span className="flex items-center gap-1 text-mute">
      on
      <input
        type="date"
        className="input w-[150px] py-0.5"
        aria-label="Due on a date"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && apply()}
      />
      <button className="btn btn-secondary btn-sm" disabled={!ready} onClick={apply}>
        Set
      </button>
    </span>
  );
}
