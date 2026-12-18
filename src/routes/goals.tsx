// Goals: what the time is for, and the work under it. Each goal with its week's hours and a card for
// every project: the outcome, the last concrete change, the one next action, the hours this week.
// Tasks under no project are a plain list, One-offs / Admin. There is no separate Tasks screen:
// a task opens beside this one, and `q` adds one from anywhere.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { Ago } from "../components/Ago.js";
import { type GraphNode, IntentEditor, TaskCheck, numOrNull, parentChoices } from "../components/IntentEditor.js";
import { dueLabel, shortDate, weekHoursLabel } from "../components/format.js";
import { byRef } from "../components/links.js";
import { typing } from "../components/QuickAdd.js";
import { TaskPanel } from "../components/TaskPanel.js";
import { Empty, Meter, Notice, PageHead, Panel, Star } from "../components/ui.js";
import {
  assignFn, bulkTasksFn, getGraphFn, habitFn, intentHistoryFn, projectStepsFn, resetVisibilityFn, saveIntentFn, stepDoneFn, taskDoneFn, unflagFn,
} from "../server/functions/graph.js";
import { TimeThis } from "../components/TimerControl.js";
import { GlobalActions } from "./__root.js";
import { GoalHistoryView, HabitHistoryView } from "../components/History.js";
import { ManageTasks } from "../components/ManageTasks.js";

const Search = z.object({
  /** A goal, project, habit or task by id or title. It opens beside the list. */
  id: z.coerce.string().optional(),
  /** Also show what is later, paused or done. */
  done: z.boolean().optional(),
  /** Opens the selected one's editor, by link. */
  edit: z.coerce.boolean().optional(),
  /** Manage tasks (lor-uh4l): every task in one list, to change many at once; the rest are its view and filters. */
  manage: z.coerce.boolean().optional(),
  view: z.enum(["open", "waiting", "agent", "later", "done"]).optional(),
  for: z.string().optional(),
  due: z.enum(["overdue", "today", "week", "dated", "none"]).optional(),
  from: z.enum(["you", "agent", "lor"]).optional(),
  recent: z.coerce.boolean().optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/goals")({
  validateSearch: (search) => Search.parse(search),
  loaderDeps: ({ search }) => ({ id: search.id }),
  // The open goal, project or habit brings its four weeks with it.
  loader: async ({ deps }) => {
    const graph = await getGraphFn();
    const open = byRef(graph.nodes.filter((n) => n.status !== "archived"), deps.id, (n) => n.title);
    const history = open && (open.type === "goal" || open.type === "project" || open.type === "habit") ? await intentHistoryFn({ data: { id: open.id } }) : null;
    return { ...graph, history };
  },
  component: Goals,
});

type Data = Awaited<ReturnType<typeof getGraphFn>> & { history: Awaited<ReturnType<typeof intentHistoryFn>> | null };
type Card = Data["cards"][string];
/** Run a write, say what it did (`done`, or the sentence the write itself returns), and reload. Returns true iff the write succeeded. */
type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
type IntentType = GraphNode["type"];

const TYPE_NAME: Record<IntentType, string> = { goal: "Goal", project: "Project", habit: "Habit", task: "Task", metric: "Metric" };
const round1 = (n: number) => String(Math.round(n * 10) / 10);
const isOpen = (n: GraphNode) => n.status === "active" || n.status === "waiting";
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** " · 1.2h over" when the week's hours passed the target, else nothing. */
const overBy = (hours: number, target: number | null) => (target && hours - target >= 0.05 ? ` · ${round1(hours - target)}h over` : "");

/**
 * The week's committed hours as a fact. No hours reads "No data yet", never 0 against a target:
 * an empty week is as likely a silent phone as a missed goal.
 */
const weekHours = (hours: number, target: number | null): string =>
  hours > 0
    ? `${weekHoursLabel(hours, target, " this week")}${overBy(hours, target)}`
    : weekHoursLabel(hours, target);

/** Tasks by due date, undated last, then by title. */
const byDue = (a: GraphNode, b: GraphNode) => (a.due_local ?? "9999").localeCompare(b.due_local ?? "9999") || a.title.localeCompare(b.title);

interface Ctx {
  byId: Map<string, GraphNode>;
  cards: Data["cards"];
  today: string;
  selected: string | null;
  onSelect: (id: string) => void;
  act: Act;
}

function Goals() {
  const { nodes, cards, entities, today, history } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/goals" });
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const showDone = search.done ?? false;

  const act: Act = async (fn, done) => {
    let ok = false;
    try {
      const said = await fn();
      setNotice(done ?? (typeof said === "string" ? said : null));
      ok = true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
    await router.invalidate();
    return ok;
  };
  const set = (patch: Partial<z.infer<typeof Search>>) => void navigate({ search: (s) => ({ ...s, ...patch }), replace: true });

  const live = nodes.filter((n) => n.status !== "archived");
  const byId = new Map(live.map((n) => [n.id, n]));
  // Everything but tasks: the goals, and the projects, habits and metrics hung under them.
  const shown = live.filter((n) => n.type !== "task" && (showDone || isOpen(n) || n.status === "paused"));
  const ids = new Set(shown.map((n) => n.id));
  const top = shown.filter((n) => !n.parents.some((p) => ids.has(p.id)));
  const goals = top.filter((n) => n.type === "goal").sort((a, b) => (b.weekly_hour_target ?? 0) - (a.weekly_hour_target ?? 0) || a.title.localeCompare(b.title));
  const loose = top.filter((n) => n.type !== "goal");
  /** Everything shown under these, at any depth, each once. */
  const under = (roots: GraphNode[]): GraphNode[] => {
    const seen = new Set(roots.map((r) => r.id));
    const out: GraphNode[] = [];
    const stack = [...roots];
    while (stack.length) {
      const at = stack.pop()!;
      for (const k of shown) {
        if (seen.has(k.id) || !k.parents.some((p) => p.id === at.id)) continue;
        seen.add(k.id);
        out.push(k);
        stack.push(k);
      }
    }
    return out;
  };

  const tasks = live.filter((n) => n.type === "task");
  const open = tasks.filter(isOpen);
  // A task has a home on a card when a project that is shown holds it; the rest are one-offs.
  const housed = new Set(shown.filter((n) => n.type === "project").flatMap((p) => cards[p.id]?.tasks ?? []));
  const needsYou = open.filter((t) => t.flagged_at).sort((a, b) => a.flagged_at!.localeCompare(b.flagged_at!));
  const withAgent = open.filter((t) => t.assignee === "agent").sort(byDue);
  const oneOffs = open.filter((t) => t.assignee !== "agent" && !housed.has(t.id)).sort((a, b) => Number(a.status === "waiting") - Number(b.status === "waiting") || byDue(a, b));
  const later = tasks.filter((t) => t.status === "later" || t.status === "paused").sort(byDue);
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 20);

  const selected = byRef(live, search.id, (n) => n.title);
  const select = (id: string) => set({ id: selected?.id === id ? undefined : id, edit: undefined });
  const close = () => set({ id: undefined, edit: undefined });
  const count = (t: IntentType) => live.filter((n) => n.type === t && isOpen(n)).length;
  const ctx: Ctx = { byId, cards, today, selected: selected?.id ?? null, onSelect: select, act };

  const manage = !!search.manage;
  const toManage = (on: boolean) =>
    set(on ? { manage: true, id: selected?.type === "task" ? selected.id : undefined, edit: undefined } : { manage: undefined, view: undefined, for: undefined, due: undefined, from: undefined, recent: undefined, q: undefined });

  // Escape closes what is open beside the list, unless a field has the key; `m` opens Manage tasks.
  // In Manage tasks, its own keys take over.
  useEffect(() => {
    if (manage) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && selected) close();
      else if (e.key === "m") (e.preventDefault(), toManage(true));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="flex flex-col gap-4 pb-4">
      <PageHead
        title="Goals"
        sub={
          <>
            {plural(count("goal"), "goal")} · {plural(count("project"), "project")} ·{" "}
            {/* The count is the way into Manage tasks, so Goals' own view gains no control (lor-uh4l). */}
            <button className="link" onClick={() => toManage(!manage)} title="Manage tasks (m)" aria-pressed={manage}>
              {plural(open.length, "open task")}
            </button>
          </>
        }
      >
        <GlobalActions />
      </PageHead>
      <Notice text={notice} onClose={() => setNotice(null)} />

      {/* The second column exists only while something is open in it. */}
      <div className={`grid items-start gap-[22px] ${selected ? "xl:grid-cols-[minmax(0,1fr)_420px]" : ""}`}>
        {manage ? (
          <ManageTasks
            nodes={live}
            parents={parentChoices(live)}
            today={today}
            search={search}
            set={set}
            selected={selected?.type === "task" ? selected.id : null}
            onOpen={(id) => set({ id: id ?? undefined, edit: undefined })}
            act={act}
            onExit={() => toManage(false)}
          />
        ) : (
        <div className="flex min-w-0 flex-col gap-[22px]">
          {needsYou.length > 0 ? <NeedsYou rows={needsYou} ctx={ctx} /> : null}

          {goals.length === 0 && loose.length === 0 ? (
            <Panel title="No goals yet">
              <Empty>Add a goal, give it hours a week, and put projects and habits under it.</Empty>
            </Panel>
          ) : null}
          {goals.map((g) => (
            <GoalSection key={g.id} goal={g} kids={under([g])} wide={!selected} ctx={ctx} />
          ))}
          {loose.length > 0 ? (
            <section aria-label="Not under a goal" className="flex flex-col gap-3">
              <h2 className="h-sec text-mute">Not under a goal</h2>
              <Under rows={[...loose, ...under(loose)]} wide={!selected} ctx={ctx} />
            </section>
          ) : null}

          <div className={`grid items-start gap-[22px] ${withAgent.length > 0 ? "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" : ""}`}>
            <Panel title="One-offs / Admin" aside={oneOffs.length || undefined}>
              {oneOffs.length === 0 ? <Empty>Nothing loose. A task with no project lands here.</Empty> : null}
              <ul>
                {oneOffs.map((t) => (
                  <TaskLine key={t.id} task={t} ctx={ctx} showParent />
                ))}
              </ul>
              <AddTask parentId={null} label="One-off" act={act} />
            </Panel>
            {withAgent.length > 0 ? (
              <Panel title="With the agent" aside={withAgent.length}>
                <ul>
                  {withAgent.map((t) => (
                    <li key={t.id} className={`flex items-baseline gap-2.5 border-t border-line py-[7px] first:border-t-0 ${ctx.selected === t.id ? "row-sel" : ""}`}>
                      <span className="tag-agent">agent</span>
                      <button className="min-w-0 flex-1 text-left [overflow-wrap:anywhere] hover:text-or" onClick={() => select(t.id)}>
                        {t.title}
                      </button>
                      {t.parents[0] ? <span className="max-w-[40%] truncate text-small text-dim" title={t.parents[0].title}>{t.parents[0].title}</span> : null}
                      <button className="btn btn-quiet btn-sm" onClick={() => act(() => assignFn({ data: { id: t.id, assignee: "owner" } }), `“${t.title}” is yours again.`)}>
                        Take back
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
          </div>

          {showDone ? (
            <div className="grid items-start gap-[22px] lg:grid-cols-2">
              <Panel title="Later" aside={later.length || undefined}>
                {later.length === 0 ? <Empty>Nothing put off.</Empty> : null}
                <ul>
                  {later.map((t) => (
                    <li key={t.id} className={`flex items-baseline gap-2.5 border-t border-line py-[7px] first:border-t-0 ${ctx.selected === t.id ? "row-sel" : ""}`}>
                      <button className="min-w-0 flex-1 text-left text-mute [overflow-wrap:anywhere] hover:text-or" onClick={() => select(t.id)}>
                        {t.title}
                      </button>
                      {t.snoozed_until ? <span className="shrink-0 text-small text-dim">back {shortDate(t.snoozed_until.slice(0, 10))}</span> : null}
                      <button className="btn btn-secondary btn-sm" onClick={() => act(() => bulkTasksFn({ data: { ids: [t.id], action: { op: "active" } } }), `Brought back “${t.title}”.`)}>
                        Bring back
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title="Done lately" aside={done.length || undefined}>
                {done.length === 0 ? <Empty>Nothing finished yet.</Empty> : null}
                <ul>
                  {done.map((t) => (
                    <TaskLine key={t.id} task={t} ctx={ctx} showParent />
                  ))}
                </ul>
              </Panel>
            </div>
          ) : null}

          {adding ? <NewIntent nodes={live} defaultParent={selected} onDone={() => setAdding(false)} act={act} /> : null}
          <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-dim">
            <button className="btn btn-secondary btn-sm" onClick={() => setAdding((v) => !v)}>
              {adding ? "Close" : "New goal, project or habit"}
            </button>
            <label className="flex items-center gap-2 text-mute">
              <input type="checkbox" checked={showDone} onChange={(e) => set({ done: e.target.checked || undefined })} />
              Show later, paused and done
            </label>
            <span className="ml-auto">
              Too much?{" "}
              <button
                className="btn btn-quiet btn-sm"
                onClick={() =>
                  act(async () => {
                    const r = await resetVisibilityFn({ data: {} });
                    return r.moved === 0 ? "Nothing past due to clear." : `Moved ${r.moved} past due to Later. Nothing was deleted.`;
                  })
                }
              >
                Reset visibility
              </button>
            </span>
          </footer>
        </div>
        )}

        {selected ? (
          <aside className="xl:sticky xl:top-4">
            {selected.type === "task" ? (
              <TaskPanel key={selected.id + selected.updated_at} node={selected} parents={parentChoices(live)} entities={entities} today={today} act={act} onClose={close} />
            ) : (
              <Details key={selected.id + selected.updated_at} node={selected} history={history?.id === selected.id ? history : null} edit={!!search.edit} nodes={live} entities={entities} ctx={ctx} onClose={close} />
            )}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** What the agent flagged for the owner. Calm: a star, the reason, and two ways to answer. */
function NeedsYou({ rows, ctx }: { rows: GraphNode[]; ctx: Ctx }) {
  return (
    <Panel title="Flagged for you" aside={rows.length}>
      <ul>
        {rows.map((t) => (
          <li key={t.id} className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line py-2 first:border-t-0 ${ctx.selected === t.id ? "row-sel" : ""}`}>
            <span className="flex min-w-[14rem] flex-1 items-baseline gap-2">
              <Star size={9} className="translate-y-px text-or" />
              <span className="min-w-0">
                <button className="text-left [overflow-wrap:anywhere] hover:text-or" onClick={() => ctx.onSelect(t.id)}>
                  {t.title}
                </button>
                {t.flag_note ? <span className="block text-small text-mute">{t.flag_note}</span> : null}
              </span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button className="btn btn-primary btn-sm" onClick={() => ctx.act(() => taskDoneFn({ data: { id: t.id, done: true } }), `Done: “${t.title}”.`)}>
                Done
              </button>
              <button className="btn btn-quiet btn-sm" onClick={() => ctx.act(() => unflagFn({ data: { id: t.id } }), "Marked seen.")}>
                Seen
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** One goal: its week's hours, then everything under it. */
function GoalSection({ goal: g, kids, wide, ctx }: { goal: GraphNode; kids: GraphNode[]; wide: boolean; ctx: Ctx }) {
  return (
    <section aria-label={g.title} className="flex flex-col gap-3">
      <header>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="h-sec">
            <button className={`flex items-center gap-2 text-left uppercase hover:text-or ${ctx.selected === g.id ? "text-or" : ""}`} onClick={() => ctx.onSelect(g.id)}>
              <Star size={11} className={g.week_hours ? "text-or" : "text-dim"} />
              {g.title}
              {isOpen(g) ? null : <span className="font-sans text-small font-normal tracking-normal text-dim normal-case">{g.status}</span>}
            </button>
          </h2>
          {isOpen(g) ? <TimeThis id={g.id} label={g.title} /> : null}
          <span className={`text-small whitespace-nowrap ${g.week_hours ? "text-mute" : "text-dim"}`}>{weekHours(g.week_hours, g.weekly_hour_target)}</span>
        </div>
        {g.weekly_hour_target && g.week_hours ? (
          <div className="mt-1.5">
            <Meter value={g.week_hours} target={g.weekly_hour_target} />
          </div>
        ) : (
          <div className="mt-1.5 h-px bg-line" />
        )}
      </header>
      {kids.length === 0 ? <Empty>Nothing under this goal yet.</Empty> : <Under rows={kids} wide={wide} ctx={ctx} />}
    </section>
  );
}

/** Projects as cards, then habits, metrics and goals under goals as rows. */
function Under({ rows, wide, ctx }: { rows: GraphNode[]; wide: boolean; ctx: Ctx }) {
  const projects = rows.filter((n) => n.type === "project").sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || a.title.localeCompare(b.title));
  const rest = rows.filter((n) => n.type !== "project").sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
  return (
    <>
      {projects.length > 0 ? (
        // Cards in a row stretch to the tallest, so every row starts level.
        <div className={`grid gap-[22px] md:grid-cols-2 ${wide ? "2xl:grid-cols-3" : ""}`}>
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} card={ctx.cards[p.id]} ctx={ctx} />
          ))}
        </div>
      ) : null}
      {rest.length > 0 ? (
        <ul>
          {rest.map((n) => (
            <Row key={n.id} n={n} ctx={ctx} />
          ))}
        </ul>
      ) : null}
    </>
  );
}

/**
 * A project in four facts: what it is for (its page's first paragraph), what last changed, the one
 * thing to do next, and the hours it got this week. No count of tasks done: a project that finds
 * a new task has not gone backwards.
 */
function ProjectCard({ project: p, card, ctx }: { project: GraphNode; card: Card | undefined; ctx: Ctx }) {
  const [editing, setEditing] = useState(false);
  const next = card?.next_step ?? null;
  const task = next?.task_id ? ctx.byId.get(next.task_id) : undefined;
  const more = (card?.tasks.length ?? 0) - (task ? 1 : 0);
  const quiet = !isOpen(p);
  return (
    <section aria-label={p.title} data-project className={`panel ${ctx.selected === p.id ? "ring-1 ring-or/55 ring-inset" : ""}`}>
      <div className="face flex flex-col gap-2 px-5 py-4">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <h3 className="min-w-0">
            <button className={`text-left font-medium [overflow-wrap:anywhere] hover:text-or ${quiet ? "text-dim" : ""}`} onClick={() => ctx.onSelect(p.id)}>
              {p.title}
              {quiet ? <span className="ml-2 text-small font-normal">{p.status}</span> : null}
            </button>
          </h3>
          {!quiet ? <TimeThis id={p.id} label={p.title} /> : null}
          <span className={`shrink-0 text-small whitespace-nowrap ${p.week_hours ? "text-mute" : "text-dim"}`}>{weekHours(p.week_hours, p.weekly_hour_target)}</span>
        </header>
        {card?.outcome ? <p className="line-clamp-2 text-small text-mute">{card.outcome}</p> : null}

        {editing ? (
          <StepFields project={p} card={card} act={ctx.act} onDone={() => setEditing(false)} />
        ) : (
          <dl className="grid grid-cols-[38px_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5">
            <dt className="cond text-small font-medium text-dim">Last</dt>
            <dd className="min-w-0">
              {card?.last_change ? (
                <>
                  <span className="[overflow-wrap:anywhere]">{card.last_change.text}</span>
                  <span className="ml-2 text-small whitespace-nowrap text-dim">
                    <Ago iso={card.last_change.at} />
                  </span>
                </>
              ) : (
                <span className="text-dim">Nothing yet</span>
              )}
            </dd>
            <dt className="cond text-small font-medium text-dim">Next</dt>
            <dd className="min-w-0">
              {task ? (
                <NextTask task={task} ctx={ctx} />
              ) : next ? (
                <span className="flex items-baseline gap-2.5">
                  <input
                    type="checkbox"
                    className="translate-y-[2px]"
                    aria-label={`Done: ${next.text}`}
                    title="Done: it becomes the last change"
                    onChange={() => ctx.act(() => stepDoneFn({ data: { id: p.id, expectedText: next.text } }), `Done: “${next.text}”. It is now ${p.title}'s last change.`)}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{next.text}</span>
                </span>
              ) : (
                <span className="text-dim">No next action yet</span>
              )}
            </dd>
          </dl>
        )}

        <footer className="mt-auto flex flex-wrap items-center gap-x-1 pt-1">
          <AddTask parentId={p.id} label="Next action" act={ctx.act} />
          <span className="ml-auto flex items-center gap-1">
            {more > 0 ? (
              <button className="btn btn-quiet btn-sm" onClick={() => ctx.onSelect(p.id)} title="See them beside the list">
                {task ? `${more} more open` : plural(more, "open task")}
              </button>
            ) : null}
            {editing ? null : (
              <button className="btn btn-quiet btn-sm" onClick={() => setEditing(true)} aria-label={`Edit ${p.title}'s last change and next step`}>
                Edit
              </button>
            )}
          </span>
        </footer>
      </div>
    </section>
  );
}

/** The next action when it is a task: tick it off here, or open it. */
function NextTask({ task: t, ctx }: { task: GraphNode; ctx: Ctx }) {
  return (
    <span className="flex items-baseline gap-2.5">
      <TaskCheck id={t.id} title={t.title} done={t.status === "done"} act={ctx.act} className="size-[15px] translate-y-[2px]" />
      <button className="min-w-0 flex-1 text-left [overflow-wrap:anywhere] hover:text-or" onClick={() => ctx.onSelect(t.id)}>
        {t.flagged_at ? <Star size={9} className="mr-1.5 text-or" /> : null}
        {t.title}
      </button>
      {isOpen(t) && t.assignee !== "agent" ? <TimeThis id={t.id} label={t.title} /> : null}
      <TaskFacts task={t} today={ctx.today} />
    </span>
  );
}

/** What a task row says after its title: who it waits on, whether the agent has it, when it is due. Past due is plain, never red. */
function TaskFacts({ task: t, today }: { task: GraphNode; today: string }) {
  const done = t.status === "done";
  return (
    <span className="flex shrink-0 items-baseline gap-2 text-small">
      {t.status === "waiting" ? <span className="text-mute">waiting on {t.waiting_on ?? "someone"}</span> : null}
      {t.assignee === "agent" && !done ? <span className="tag-agent">agent</span> : null}
      {t.due_local && !done ? <span className={t.due_local === today ? "text-or" : "text-mute"}>{dueLabel(t.due_local, today)}</span> : null}
    </span>
  );
}

/** A task as a plain row: its checkbox, its title (which opens it), and its facts. */
function TaskLine({ task: t, ctx, showParent = false }: { task: GraphNode; ctx: Ctx; showParent?: boolean }) {
  const done = t.status === "done";
  return (
    <li className={`flex items-baseline gap-2.5 border-t border-line py-[7px] first:border-t-0 ${ctx.selected === t.id ? "row-sel" : ""}`} data-task>
      <TaskCheck id={t.id} title={t.title} done={done} act={ctx.act} className="size-[15px] translate-y-[2px]" />
      <button className={`min-w-0 flex-1 text-left [overflow-wrap:anywhere] hover:text-or ${done ? "text-dim line-through" : ""}`} onClick={() => ctx.onSelect(t.id)}>
        {t.flagged_at ? <Star size={9} className="mr-1.5 text-or" /> : null}
        {t.title}
      </button>
      {showParent && t.parents[0] ? <span className="hidden max-w-[35%] truncate text-small text-dim sm:block" title={t.parents[0].title}>{t.parents[0].title}</span> : null}
      {isOpen(t) && t.assignee !== "agent" ? <TimeThis id={t.id} label={t.title} /> : null}
      <TaskFacts task={t} today={ctx.today} />
    </li>
  );
}

/** "+ Next action": a quiet button that becomes one field. Enter adds the task where the button sits, and the field stays for the next one. */
function AddTask({ parentId, label, act }: { parentId: string | null; label: string; act: Act }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  if (!open) {
    return (
      <button className="btn btn-quiet btn-sm -ml-2 self-start" onClick={() => setOpen(true)}>
        + {label}
      </button>
    );
  }
  return (
    <form
      className="flex w-full items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t || pending.current) return;
        pending.current = true;
        setSaving(true);
        void act(() => saveIntentFn({ data: { type: "task", title: t, parentId, weight: 1 } }), `Added “${t}”.`)
          .then((ok) => {
            if (ok) setTitle((cur) => (cur.trim() === t ? "" : cur));
          })
          .finally(() => {
            pending.current = false;
            setSaving(false);
          });
      }}
    >
      <input
        className="input min-w-0 flex-1 py-0.5"
        autoFocus
        placeholder={label}
        aria-label={label}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setTitle(""), setOpen(false))}
        onBlur={() => !title.trim() && !pending.current && setOpen(false)}
      />
      <button className="btn btn-secondary btn-sm" type="submit" disabled={saving || !title.trim()}>
        Add
      </button>
    </form>
  );
}

/**
 * The card's two sentences, edited in place. Left empty, the card reads them from the tasks and the
 * tracked time instead, which the placeholders show.
 */
function StepFields({ project: p, card, act, onDone }: { project: GraphNode; card: Card | undefined; act: Act; onDone?: () => void }) {
  const [initial] = useState(() => ({ last: p.last_change_summary ?? "", next: p.next_step_summary ?? "" }));
  const [last, setLast] = useState(initial.last);
  const [next, setNext] = useState(initial.next);
  const [lastDirty, setLastDirty] = useState(false);
  const [nextDirty, setNextDirty] = useState(false);
  const lastChanged = lastDirty && last.trim() !== initial.last;
  const nextChanged = nextDirty && next.trim() !== initial.next;
  const changed = lastChanged || nextChanged;
  const fallback = (c: { text: string; from: string } | null | undefined, none: string) => (c && c.from !== "summary" ? `${c.text} (read from its ${c.from === "time" ? "tracked time" : "tasks"})` : none);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed) return;
        const data: { id: string; lastChange?: string; nextStep?: string } = { id: p.id };
        if (lastChanged) data.lastChange = last;
        if (nextChanged) data.nextStep = next;
        void act(() => projectStepsFn({ data }), "Saved.").then((ok) => {
          if (ok) onDone?.();
        });
      }}
    >
      <label className="block text-small text-mute">
        <span className="mb-1 block">Last change</span>
        <input
          className="input"
          value={last}
          onChange={(e) => {
            setLastDirty(true);
            setLast(e.target.value);
          }}
          placeholder={fallback(card?.last_change, "What last moved, in a sentence")}
        />
      </label>
      <label className="block text-small text-mute">
        <span className="mb-1 block">Next step</span>
        <input
          className="input"
          value={next}
          onChange={(e) => {
            setNextDirty(true);
            setNext(e.target.value);
          }}
          placeholder={fallback(card?.next_step, "The one thing to do next")}
        />
      </label>
      <span className="flex gap-2">
        <button className="btn btn-secondary btn-sm" type="submit" disabled={!changed}>
          Save
        </button>
        {onDone ? (
          <button className="btn btn-quiet btn-sm" type="button" onClick={onDone}>
            Cancel
          </button>
        ) : null}
      </span>
    </form>
  );
}

/** A habit, metric or goal under a goal: its kind, its name, and for a habit how often and Did it. */
function Row({ n, ctx }: { n: GraphNode; ctx: Ctx }) {
  const quiet = !isOpen(n);
  return (
    <li>
      {/* The name keeps at least 11rem and wraps rather than truncating; details that do not fit beside it wrap under it. */}
      <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-1.5 ${ctx.selected === n.id ? "row-sel" : "hover:bg-raised"}`}>
        <span className="flex min-w-[11rem] flex-1 items-baseline gap-2.5">
          <span className={`cond w-[54px] shrink-0 text-small tracking-[0.06em] uppercase ${n.type === "habit" ? "text-or-deep" : "text-dim"}`}>{TYPE_NAME[n.type]}</span>
          <button className={`min-w-0 flex-1 text-left [overflow-wrap:anywhere] ${quiet ? "text-dim" : ""}`} onClick={() => ctx.onSelect(n.id)}>
            {n.title}
            {quiet ? <span className="ml-2 text-small">{n.status}</span> : null}
          </button>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2.5">
          {n.type === "goal" ? <span className="text-small text-mute">{weekHours(n.week_hours, n.weekly_hour_target)}</span> : null}
          {n.type === "habit" && n.frequency ? <span className="text-small text-mute">{n.frequency} per {n.frequency_horizon ?? "day"}</span> : null}
          {n.type === "habit" ? (
            <button className="btn btn-primary btn-sm" onClick={() => ctx.act(() => habitFn({ data: { id: n.id } }), `Logged “${n.title}”.`)}>
              Did it
            </button>
          ) : null}
        </span>
      </div>
    </li>
  );
}

/** A goal, project or habit, open beside the list: its facts, its tasks, and its editor. */
function Details({ node: n, history, edit, nodes, entities, ctx, onClose }: {
  node: GraphNode; history: Data["history"]; edit: boolean; nodes: GraphNode[]; entities: { id: string; name: string }[]; ctx: Ctx; onClose: () => void;
}) {
  const [editing, setEditing] = useState(edit);
  const { act, onSelect } = ctx;
  const card = n.type === "project" ? ctx.cards[n.id] : undefined;
  const kids = nodes.filter((k) => k.type !== "task" && k.parents.some((p) => p.id === n.id) && isOpen(k));
  // A project lists every open task under it, the next one first; anything else lists the tasks hung straight on it.
  const tasks = card
    ? card.tasks.map((id) => ctx.byId.get(id)).filter((t): t is GraphNode => t !== undefined)
    : nodes.filter((t) => t.type === "task" && isOpen(t) && t.parents.some((p) => p.id === n.id)).sort(byDue);
  const facts: [string, ReactNode][] = [
    ["Kind", TYPE_NAME[n.type]],
    ...(n.type === "goal" || n.type === "project" || n.weekly_hour_target ? [["This week", weekHours(n.week_hours, n.weekly_hour_target)] as [string, string]] : []),
    ["Status", n.status],
    ...(n.due_local ? [["Due", shortDate(n.due_local)] as [string, string]] : []),
    ...(n.parents.length
      ? [["Counts toward", n.parents.map((p, i) => (
          <span key={p.id}>
            {i > 0 ? ", " : ""}
            <button className="link" onClick={() => onSelect(p.id)}>{p.title}</button>
          </span>
        ))] as [string, ReactNode]]
      : []),
    ...(n.type === "habit" && n.frequency ? [["How often", `${n.frequency} per ${n.frequency_horizon ?? "day"}`] as [string, string]] : []),
  ];

  return (
    <Panel framed title={n.title} aside={<button className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>}>
      {n.via === "agent" ? (
        <p className="mt-1.5">
          <span className="tag-agent">added by the agent</span>
        </p>
      ) : null}
      <dl className="mt-3 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-body">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="cond text-small font-medium text-dim">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {n.weekly_hour_target && n.week_hours ? (
        <div className="mt-2">
          <Meter value={n.week_hours} target={n.weekly_hour_target} />
        </div>
      ) : null}
      {card?.outcome ? <p className="mt-3 text-body text-mute">{card.outcome}</p> : null}
      {card?.page ? (
        <p className="mt-1 text-small">
          <Link to="/notes" search={{ slug: card.page }} className="link">
            Open its page
          </Link>
        </p>
      ) : null}
      {n.description ? <p className="mt-3 text-body whitespace-pre-line text-mute">{n.description}</p> : null}

      {n.type === "project" ? (
        <div className="mt-4 border-t border-line pt-3">
          <StepFields project={n} card={card} act={act} />
        </div>
      ) : null}

      {history?.kind === "goal" ? <GoalHistoryView h={history} onSelect={onSelect} /> : null}
      {history?.kind === "habit" ? <HabitHistoryView h={history} today={ctx.today} act={act} /> : null}

      {n.type !== "metric" ? (
        <section className="mt-5" aria-label="Open tasks">
          <h4 className="cond flex justify-between border-b border-line pb-1 text-small font-semibold text-mute">
            Open tasks
            <span className="font-sans text-small font-normal text-dim">{tasks.length}</span>
          </h4>
          <ul>
            {tasks.map((t) => (
              <TaskLine key={t.id} task={t} ctx={ctx} />
            ))}
          </ul>
          <div className="mt-1">
            <AddTask parentId={n.id} label={n.type === "project" ? "Next action" : "Task"} act={act} />
          </div>
        </section>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {n.type === "habit" && !history ? (
          <button className={`btn ${editing ? "btn-secondary" : "btn-primary"}`} onClick={() => act(() => habitFn({ data: { id: n.id } }), `Logged “${n.title}”.`)}>
            Did it
          </button>
        ) : null}
        <button className="btn btn-secondary" onClick={() => setEditing((v) => !v)}>
          {editing ? "Stop editing" : "Edit"}
        </button>
      </div>

      {editing ? (
        <div className="mt-4 border-t border-line pt-4">
          <IntentEditor node={n} nodes={nodes} entities={entities} act={act} />
        </div>
      ) : null}

      {kids.length > 0 ? (
        <section className="mt-5">
          <h4 className="cond flex justify-between border-b border-line pb-1 text-small font-semibold text-mute">
            Under it
            <span className="font-sans text-small font-normal text-dim">{kids.length}</span>
          </h4>
          <ul className="mt-1">
            {kids.map((k) => (
              <li key={k.id} className="flex items-baseline justify-between gap-2 py-1">
                <button className="text-left hover:text-or" onClick={() => onSelect(k.id)}>
                  {k.title}
                </button>
                <span className="text-small text-dim">{TYPE_NAME[k.type].toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Panel>
  );
}

function NewIntent({ nodes, defaultParent, onDone, act }: { nodes: GraphNode[]; defaultParent: GraphNode | null; onDone: () => void; act: Act }) {
  const [type, setType] = useState<IntentType>("project");
  const [title, setTitle] = useState("");
  const [parent, setParent] = useState(defaultParent && defaultParent.type !== "task" && defaultParent.type !== "metric" ? defaultParent.id : "");
  const [hours, setHours] = useState("");
  const [frequency, setFrequency] = useState("1");
  const [horizon, setHorizon] = useState<"day" | "week">("week");

  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-sm bg-panel p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        void act(
          () =>
            saveIntentFn({
              data: {
                type,
                title: title.trim(),
                parentId: type === "goal" ? null : parent || null,
                weeklyHourTarget: type === "goal" || type === "project" ? numOrNull(hours) : null,
                frequency: type === "habit" ? numOrNull(frequency) : null,
                frequencyHorizon: horizon,
                weight: 1,
              },
            }),
          `Added “${title.trim()}”.`,
        ).then(onDone);
      }}
    >
      <select className="input w-[120px]" value={type} onChange={(e) => setType(e.target.value as IntentType)} aria-label="Kind">
        {(["goal", "project", "habit", "metric"] as const).map((t) => (
          <option key={t} value={t}>
            {TYPE_NAME[t]}
          </option>
        ))}
      </select>
      <input className="input min-w-[220px] flex-1" placeholder={`New ${type}…`} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" autoFocus />
      {type !== "goal" ? (
        <select className="input w-[240px]" value={parent} onChange={(e) => setParent(e.target.value)} aria-label="Counts toward">
          <option value="">Counts toward nothing</option>
          {parentChoices(nodes).map((p) => (
            <option key={p.id} value={p.id}>
              {p.type}: {p.title}
            </option>
          ))}
        </select>
      ) : null}
      {type === "goal" || type === "project" ? (
        <input className="input w-[130px]" inputMode="decimal" placeholder="hours a week" value={hours} onChange={(e) => setHours(e.target.value)} aria-label="Hours a week" />
      ) : null}
      {type === "habit" ? (
        <>
          <input className="input w-16" inputMode="numeric" value={frequency} onChange={(e) => setFrequency(e.target.value)} aria-label="Times" />
          <select className="input w-[120px]" value={horizon} onChange={(e) => setHorizon(e.target.value as "day" | "week")} aria-label="Per">
            <option value="day">per day</option>
            <option value="week">per week</option>
          </select>
        </>
      ) : null}
      <button className="btn btn-primary" type="submit" disabled={!title.trim()}>
        Add
      </button>
    </form>
  );
}
