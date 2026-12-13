// One task, open: its title, status, date, what it counts toward, whose it is, and its notes.
// Every field saves as it changes. Opens beside Goals when a task is picked.
import { type ReactNode, useState } from "react";
import { Ago } from "./Ago.js";
import { type GraphNode, TaskCheck } from "./IntentEditor.js";
import { Panel, Star } from "./ui.js";
import { bulkTasksFn, deleteIntentFn, saveIntentFn, taskDoneFn, unflagFn } from "../server/functions/graph.js";
import { addDays } from "../shared/localTime.js";

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<unknown>;

const QUICK_DATES = (today: string) => [
  { label: "Today", ymd: today },
  { label: "Tomorrow", ymd: addDays(today, 1) },
  { label: "Next week", ymd: addDays(today, ((8 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7) || 7) },
];

/** Who made a task, in words. */
function madeBy(n: GraphNode): string {
  if (n.via === "agent") return /^(claude|codex):/.test(n.source_ref ?? "") ? "Added by the agent in an unattended run" : "Added by the agent in a T3 thread";
  if (n.via === "ui") return "Added by you";
  return "Added by LoR";
}

export function TaskPanel({ node: n, parents, entities, today, act, onClose }: {
  node: GraphNode; parents: GraphNode[]; entities: { id: string; name: string }[]; today: string; act: Act; onClose: () => void;
}) {
  const done = n.status === "done";
  const [title, setTitle] = useState(n.title);
  const [notes, setNotes] = useState(n.description ?? "");
  const save = (patch: Record<string, unknown>, said?: string) => act(() => saveIntentFn({ data: { id: n.id, type: "task", ...patch } }), said);
  const later = n.status === "later" || n.status === "paused";

  return (
    <Panel framed title="Task" aside={<button className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>}>
      <div className="mt-1 flex items-start gap-3">
        <TaskCheck id={n.id} title={n.title} done={done} act={act} className="mt-[9px] size-[16px]" />
        <textarea
          className="min-h-0 w-full resize-none border border-transparent bg-transparent px-1 py-1 text-lead leading-snug font-medium text-txt hover:border-edge focus:border-or/70 focus:outline-none disabled:hover:border-transparent"
          rows={Math.max(1, Math.ceil(title.length / 34))}
          value={title}
          aria-label="Title"
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
          onBlur={() => title.trim() && title !== n.title && void save({ title: title.trim() })}
        />
      </div>

      {n.flagged_at ? (
        <div className="mt-3 border-l-2 border-or bg-or/5 px-3 py-2 text-body">
          <p className="mb-1 flex items-center gap-1.5 text-small text-or">
            <Star size={9} /> The agent flagged this for you <span className="text-dim">· <Ago iso={n.flagged_at} /></span>
          </p>
          {n.flag_note ? <p className="text-mute">{n.flag_note}</p> : null}
          <button className="btn btn-secondary btn-sm mt-2" onClick={() => act(() => unflagFn({ data: { id: n.id } }), "Marked seen.")}>
            Seen
          </button>
        </div>
      ) : null}

      <dl className="mt-4 grid grid-cols-[96px_1fr] items-center gap-x-3 gap-y-2 text-body">
        <Prop label="Status">
          {done ? (
            <span className="text-mute">Done</span>
          ) : (
            <select
              className="input py-1"
              value={later ? "later" : n.status}
              onChange={(e) => save({ status: e.target.value })}
            >
              <option value="active">Open</option>
              <option value="waiting">Waiting</option>
              <option value="later">Later</option>
            </select>
          )}
        </Prop>
        {later ? (
          <Prop label="Back on">
            <input
              className="input py-1"
              type="date"
              value={n.snoozed_until ? n.snoozed_until.slice(0, 10) : ""}
              onChange={(e) => act(() => bulkTasksFn({ data: { ids: [n.id], action: { op: "later", until: e.target.value || null } } }))}
            />
          </Prop>
        ) : null}
        <Prop label="Due">
          <span className="flex flex-wrap items-center gap-1.5">
            <input className="input w-[150px] py-1" type="date" value={n.due_local ?? ""} onChange={(e) => save({ dueAt: e.target.value || null })} aria-label="Due" />
            {QUICK_DATES(today).map((d) => (
              <button key={d.label} className="btn btn-quiet btn-sm" onClick={() => save({ dueAt: d.ymd })}>
                {d.label}
              </button>
            ))}
          </span>
        </Prop>
        <Prop label="For">
          <select
            className="input py-1"
            value={n.parents[0]?.id ?? ""}
            onChange={(e) => act(() => bulkTasksFn({ data: { ids: [n.id], action: { op: "parent", parentId: e.target.value || null } } }))}
          >
            <option value="">Nothing</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.type})
              </option>
            ))}
          </select>
          {n.parents.length > 1 ? <span className="mt-1 block text-small text-dim">Also: {n.parents.slice(1).map((p) => p.title).join(", ")}</span> : null}
        </Prop>
        <Prop label="Whose">
          <span className="seg flex">
            {(["owner", "agent"] as const).map((a) => (
              <button
                key={a}
                aria-pressed={n.assignee === a}
                className="flex-1 text-small"
                onClick={() => n.assignee !== a && act(() => bulkTasksFn({ data: { ids: [n.id], action: { op: "assign", assignee: a } } }))}
              >
                {a === "owner" ? "Mine" : "The agent's"}
              </button>
            ))}
          </span>
        </Prop>
        <Prop label="Waiting on">
          <select
            className="input py-1"
            value={n.waiting_on_entity_id ?? ""}
            onChange={(e) =>
              save({
                waitingOnEntityId: e.target.value || null,
                status: e.target.value ? "waiting" : n.status === "waiting" ? "active" : n.status,
              })
            }
          >
            <option value="">Nobody</option>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </Prop>
      </dl>

      <label className="mt-4 block text-small text-mute">
        <span className="mb-1 block">Notes</span>
        <textarea
          className="input leading-relaxed"
          rows={Math.min(14, Math.max(4, notes.split("\n").length + Math.ceil(notes.length / 60)))}
          value={notes}
          placeholder="Anything worth remembering about it"
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== (n.description ?? "") && void save({ description: notes || null })}
        />
      </label>

      <ul className="mt-4 space-y-0.5 border-t border-line pt-3 text-small text-dim">
        <li>
          {madeBy(n)} · <Ago iso={n.created_at} />
        </li>
        {n.updated_at !== n.created_at ? <li>Last changed <Ago iso={n.updated_at} /></li> : null}
        {n.status === "waiting" && n.waiting_since ? <li>Waiting since <Ago iso={n.waiting_since} /></li> : null}
        {n.thread_ref ? <li>Worked on in thread {n.thread_ref}</li> : null}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        {done ? (
          <button className="btn btn-secondary" onClick={() => act(() => taskDoneFn({ data: { id: n.id, done: false } }), "Reopened.")}>
            Reopen
          </button>
        ) : null}
        <button
          className="btn btn-secondary btn-danger ml-auto"
          onClick={() =>
            confirm(`Delete “${n.title}”?`) &&
            act(async () => {
              const r = await deleteIntentFn({ data: { id: n.id } });
              onClose();
              return r;
            }, `Deleted “${n.title}”.`)
          }
        >
          Delete
        </button>
      </div>
    </Panel>
  );
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="cond text-small font-medium text-dim">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
