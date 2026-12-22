// Search everything, and act on what it finds (lor-uh4l): notes, people, goals and tasks, and the
// record. A result offers what it can do (Start, Log, Open); under the results, Add makes the words
// a task, New note opens an unsaved Notebook draft and Ask Agent puts them in the agent's queue.
// Typing and Enter only search: nothing is written, sent or started until a button is pressed.
import { type ReactNode, useState } from "react";
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { longDate } from "../components/format.js";
import { TimeThis } from "../components/TimerControl.js";
import { Empty, Notice, PageHead, Panel } from "../components/ui.js";
import { announceAssistantChanged, postAssistantSubmission } from "../components/assistantClient.js";
import { SubmissionFeedback, submissionButtonLabel, useSubmissionComposer } from "../components/SubmissionControls.js";
import { canSubmitDraft } from "../shared/submissionComposer.js";
import { habitFn, saveIntentFn } from "../server/functions/graph.js";
import { findFn } from "../server/functions/memory.js";
import type { FindHit, Found } from "../server/find.js";
import { GlobalActions } from "./__root.js";

export const Route = createFileRoute("/search")({
  validateSearch: (search) => z.object({ q: z.string().optional() }).parse(search),
  loaderDeps: ({ search }) => ({ q: search.q ?? "" }),
  loader: ({ deps, context }) => context.reads.load("search", deps.q, () => findFn({ data: { q: deps.q } })),
  component: SearchPage,
});

const KIND: Record<FindHit["kind"], string> = {
  goal: "goal", project: "project", habit: "habit", task: "task", metric: "metric", person: "person", note: "note", record: "record",
};

function SearchPage() {
  const found = Route.useLoaderData();
  const { reads } = Route.useRouteContext();
  reads.seed("search", Route.useLoaderDeps().q, found);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setNotice(done);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
    await router.invalidate();
  };

  const hits = (
    <Panel title={found.choices ? `Which one? ${found.hits.length} can ${found.verb}` : found.hits.length === 0 ? "Nothing found" : !found.fits ? `Nothing to ${found.verb}; ${found.hits.length} found` : `${found.hits.length} found`}>
      {found.hits.length === 0 ? <Empty>Try fewer words, or another spelling.</Empty> : null}
      <ul className="grid gap-x-8 lg:grid-cols-2 [&>li:only-child]:col-span-full" aria-label="Found">
        {found.hits.map((h) => (
          <HitRow key={`${h.kind}:${h.id}`} hit={h} busy={busy} act={act} />
        ))}
      </ul>
    </Panel>
  );
  const make = found.capture || found.ask ? <MakeNew found={found} busy={busy} act={act} /> : null;

  return (
    <div className="space-y-5 pb-4 [overflow-wrap:anywhere]">
      <PageHead title="Search">
        <GlobalActions showSearch={false} />
      </PageHead>
      <Notice text={notice} onClose={() => setNotice(null)} />
      {found.readError ? <p role="alert">Search could not refresh. Showing the last results. <button className="btn btn-secondary" onClick={() => void router.invalidate()}>Retry search</button></p> : null}
      <form
        className="flex max-w-[640px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const q = new FormData(e.currentTarget).get("q") as string;
          setNotice(null);
          void navigate({ search: { q: q.trim() || undefined } });
        }}
      >
        <input key={search.q} type="search" name="q" className="input min-w-0 max-sm:min-h-11" placeholder="Notes, people, tasks, messages, mail…" defaultValue={search.q} aria-label="Search" autoFocus />
        <button className="btn btn-secondary" type="submit">
          Search
        </button>
      </form>
      {search.q ? (
        // Asked to add or ask, what that would make comes first.
        found.verb === "add" || found.verb === "ask" ? <>{make}{hits}</> : <>{hits}{make}</>
      ) : (
        <p className="max-w-[640px] text-small text-mute">
          Start with a word to act: <i>start</i> a project or task, <i>log</i> a habit, <i>open</i> anything, <i>add</i> a task (“add call the dentist friday”) or <i>ask</i> the agent. Nothing happens until you press its button.
        </p>
      )}
    </div>
  );
}

const sub = (h: FindHit) => (h.sub.startsWith(h.kind) ? h.sub.slice(h.kind.length).replace(/^ · /, "") : h.sub);

function HitRow({ hit: h, busy, act }: { hit: FindHit; busy: boolean; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-line py-2">
      <span className="min-w-0 flex-[1_1_14rem]">
        <span className="chip mr-2">{KIND[h.kind]}</span>
        <HitLink hit={h} className="link font-medium [overflow-wrap:anywhere]">
          {h.title}
        </HitLink>
        {/* The chip says the kind, so the line under it starts after it. */}
        {sub(h) ? <span className="mt-0.5 line-clamp-2 block text-small text-mute">{sub(h)}</span> : null}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {h.actions.includes("start") ? <TimeThis id={h.id} label={h.title} /> : null}
        {h.actions.includes("log") ? (
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => habitFn({ data: { id: h.id } }), `Logged “${h.title}”.`)}>
            Log
          </button>
        ) : null}
        <HitLink hit={h} className="btn btn-quiet btn-sm max-sm:min-h-11" label={`Open ${h.title}`}>
          Open
        </HitLink>
      </span>
    </li>
  );
}

/** Where a hit opens: a goal, project, habit or task on Goals, a person on People, a note on Notes, a record on its day. */
function HitLink({ hit: h, className, label, children }: { hit: FindHit; className: string; label?: string; children: ReactNode }) {
  if (h.kind === "person") return <Link to="/people" search={{ id: h.id }} className={className} aria-label={label}>{children}</Link>;
  if (h.kind === "note") return <Link to="/notes" search={{ slug: h.id }} className={className} aria-label={label}>{children}</Link>;
  if (h.kind === "record") return <Link to="/" search={{ obs: h.id }} className={className} aria-label={label}>{children}</Link>;
  return <Link to="/goals" search={{ id: h.id }} className={className} aria-label={label}>{children}</Link>;
}

/** Keep the full query for a note, including any verb, date or @mention. */
function MakeNew({ found, busy, act }: { found: Found; busy: boolean; act: (fn: () => Promise<unknown>, done: string) => Promise<void> }) {
  const navigate = useNavigate();
  const c = found.capture;
  return (
    <Panel title="Or make it new">
      <ul>
        {c ? (
          <li className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-line py-2 first:border-t-0">
            <span className="min-w-0 flex-[1_1_14rem]">
              Task “<span className="font-medium">{c.title}</span>”
              <span className="text-small text-mute">
                {c.due ? ` · due ${longDate(c.due)}` : " · no date"}
                {c.parentName ? ` · for ${c.parentName}` : ""}
                {c.assignee === "agent" ? " · the agent's" : ""}
                {c.waitingOnName ? ` · waiting on ${c.waitingOnName}` : ""}
              </span>
            </span>
            <button
              className="btn btn-secondary btn-sm ml-auto max-sm:min-h-11"
              disabled={busy}
              onClick={() =>
                act(
                  () => saveIntentFn({ data: { type: "task", title: c.title, dueAt: c.due, parentId: c.parentId, assignee: c.assignee, waitingOnEntityId: c.waitingOnId, weight: 1 } }),
                  `Added “${c.title}”${c.due ? `, due ${longDate(c.due)}` : ""}.`,
                )
              }
            >
              Add task
            </button>
          </li>
        ) : null}
        <li className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-line py-2 first:border-t-0">
          <span className="min-w-0 flex-[1_1_14rem]">
            Notebook “<span className="font-medium">{found.query}</span>”
            <span className="text-small text-mute"> · edit before saving</span>
          </span>
          <button
            className="btn btn-secondary btn-sm ml-auto max-sm:min-h-11"
            disabled={busy}
            onClick={() => void navigate({ to: "/notes", state: { noteDraft: found.query } })}
          >
            New note
          </button>
        </li>
        {found.ask ? (
          <li className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-t border-line py-2 first:border-t-0">
            <span className="min-w-0 flex-[1_1_14rem]">
              Message Assistant “<span className="font-medium">{found.ask}</span>”
              <span className="text-small text-mute"> · replies in Assistant</span>
            </span>
            <SearchSubmission key={found.query} text={found.ask} busy={busy} />
          </li>
        ) : null}
      </ul>
    </Panel>
  );
}

function SearchSubmission({ text, busy }: { text: string; busy: boolean }) {
  const router = useRouter();
  const { composer, state } = useSubmissionComposer(text, null, false);
  const context = { origin: "app" as const };
  const send = async () => {
    if (busy) return;
    if (await composer.attempt(context, postAssistantSubmission)) {
      announceAssistantChanged();
      // The new inbox observation may itself match this search.
      void router.invalidate();
    }
  };
  return (
    <div className="ml-auto space-y-2" data-search-composer>
      <button className="btn btn-secondary btn-sm max-sm:min-h-11" disabled={busy || !canSubmitDraft(state, context)} onClick={() => void send()}>
        {submissionButtonLabel(state, "Ask Agent")}
      </button>
      <SubmissionFeedback composer={composer} state={state} />
    </div>
  );
}
