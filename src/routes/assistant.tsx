// Personal messages first. Queue links still open the requested work directly.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AssistantInbox } from "../components/AssistantInbox.js";
import {
  type AssistantAction,
  announceAssistantChanged,
  assistantTab,
  partitionWork,
  postAssistant,
  useAssistantData,
} from "../components/assistantClient.js";
import { AssistantWorkCard } from "../components/AssistantWorkCard.js";
import { Empty, Notice, PageHead, Panel } from "../components/ui.js";
import { GlobalActions, Route as RootRoute } from "./__root.js";

const Search = z.object({
  tab: z.enum(["queue", "inbox"]).optional(),
  view: z.enum(["active", "needs_you", "proposed", "runnable", "later", "closed"]).optional(),
  item: z.string().optional(),
  reply: z.string().optional(),
});

type QueueView = NonNullable<z.infer<typeof Search>["view"]>;

export const Route = createFileRoute("/assistant")({
  validateSearch: (search) => Search.parse(search),
  component: AssistantPage,
});

function AssistantPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/assistant" });
  const shell = RootRoute.useLoaderData();
  const { data, loading, error, busy, refresh, act } = useAssistantData({ pollMs: 60_000 });
  const [notice, setNotice] = useState<string | null>(null);
  const activeTab = assistantTab(search);

  const partitioned = useMemo(() => partitionWork(data?.work ?? []), [data]);
  const counts = partitioned.counts;
  const unread = data?.unread ?? 0;

  // If a link targets a specific item in Later or Closed and no view is forced, open that view.
  const effectiveView: QueueView = useMemo(() => {
    if (search.view) return search.view;
    if (search.item && data) {
      const target = data.work.find((w) => w.id === search.item);
      if (target?.state === "later") return "later";
      if (target?.state === "done" || target?.state === "dismissed") return "closed";
    }
    return "active";
  }, [search.view, search.item, data]);

  const setSearch = (patch: Partial<z.infer<typeof Search>>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const handleWorkAction = useCallback(
    async (payload: AssistantAction, doneMessage: string): Promise<boolean> => {
      const res = await act(payload);
      if (res.ok) {
        setNotice(doneMessage);
        return true;
      }
      setNotice(res.error);
      return false;
    },
    [act],
  );

  const handleSendMessage = useCallback(
    async (text: string, replyTo?: string): Promise<boolean> => {
      const payload: AssistantAction = replyTo
        ? { action: "send", text, reply_to: replyTo }
        : { action: "send", text };
      const res = await act(payload);
      if (res.ok) {
        setNotice(replyTo ? "Reply sent." : "Message sent.");
        return true;
      }
      setNotice(res.error);
      return false;
    },
    [act],
  );

  // Silent read acknowledgement so background mark-read never locks queue buttons.
  const handleMarkRead = useCallback(
    async (latestId: string): Promise<void> => {
      try {
        await postAssistant({ action: "read", id: latestId });
        announceAssistantChanged();
        await refresh();
      } catch (err) {
        setNotice(err instanceof Error ? err.message : String(err));
      }
    },
    [refresh],
  );

  const filters: { id: QueueView; label: string; count: number }[] = [
    { id: "active", label: "Active", count: counts.active },
    { id: "needs_you", label: "Needs you", count: counts.needsYou },
    { id: "proposed", label: "Proposed", count: counts.proposed },
    { id: "runnable", label: "In progress", count: counts.runnable },
    { id: "later", label: "Later", count: counts.later },
    { id: "closed", label: "Closed", count: counts.closed },
  ];

  const queueContent = (
    <div className="min-w-0 space-y-5" data-assistant-queue>
      {/* Queue filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg [&>button]:min-h-11" role="group" aria-label="Filter work queue">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={effectiveView === f.id}
              onClick={() => setSearch({ tab: "queue", view: f.id, item: undefined })}
            >
              {f.label}
              <span className="ml-1.5 text-small text-dim tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>
      </div>

      {effectiveView === "active" ? (
        <>
          {counts.active === 0 ? (
            <Panel title="Work queue" aside="clear">
              <Empty>
                Nothing needs attention. The next overnight review will pick up unfinished work from T3.
              </Empty>
              {counts.later > 0 || counts.closed > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {counts.later > 0 ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSearch({ view: "later" })}
                    >
                      View {counts.later} in Later
                    </button>
                  ) : null}
                  {counts.closed > 0 ? (
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm"
                      onClick={() => setSearch({ view: "closed" })}
                    >
                      View {counts.closed} closed
                    </button>
                  ) : null}
                </div>
              ) : null}
            </Panel>
          ) : (
            <>
              {/* 1. Owner actions (needs_you): framed to call out live decisions blocking execution */}
              {partitioned.needsYou.length > 0 ? (
                <Panel
                  framed
                  title="Needs your answer"
                  aside={`${partitioned.needsYou.length} · blocked until you decide`}
                >
                  <div data-work-section="needs_you">
                    {partitioned.needsYou.map((w) => (
                      <AssistantWorkCard
                        key={w.id}
                        work={w}
                        busy={busy}
                        highlighted={search.item === w.id}
                        onAction={handleWorkAction}
                      />
                    ))}
                  </div>
                </Panel>
              ) : null}

              {/* 2. Proposed: clearly separated from runnable work — cannot dispatch without Approve */}
              {partitioned.proposed.length > 0 ? (
                <Panel
                  title="Proposed"
                  aside={`${partitioned.proposed.length} · approve to queue`}
                >
                  <div data-work-section="proposed">
                    {partitioned.proposed.map((w) => (
                      <AssistantWorkCard
                        key={w.id}
                        work={w}
                        busy={busy}
                        highlighted={search.item === w.id}
                        onAction={handleWorkAction}
                      />
                    ))}
                  </div>
                </Panel>
              ) : null}

              {/* 3. Ready and running: approved or bounded automatic work */}
              {partitioned.runnable.length > 0 ? (
                <Panel
                  title="Ready and running"
                  aside={
                    [
                      counts.running > 0 ? `${counts.running} running` : null,
                      counts.ready > 0 ? `${counts.ready} ready` : null,
                      "starts automatically",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  }
                >
                  <div data-work-section="runnable">
                    {partitioned.runnable.map((w) => (
                      <AssistantWorkCard
                        key={w.id}
                        work={w}
                        busy={busy}
                        highlighted={search.item === w.id}
                        onAction={handleWorkAction}
                      />
                    ))}
                  </div>
                </Panel>
              ) : null}

              {counts.later > 0 || counts.closed > 0 ? (
                <div className="flex flex-wrap items-center gap-3 text-small text-mute">
                  {counts.later > 0 ? (
                    <button
                      type="button"
                      className="link text-small"
                      onClick={() => setSearch({ view: "later" })}
                    >
                      {counts.later} deferred in Later
                    </button>
                  ) : null}
                  {counts.closed > 0 ? (
                    <button
                      type="button"
                      className="link text-small"
                      onClick={() => setSearch({ view: "closed" })}
                    >
                      {counts.closed} completed or dismissed
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </>
      ) : effectiveView === "needs_you" ? (
        <Panel
          framed={partitioned.needsYou.length > 0}
          title="Needs your answer"
          aside="blocked until you answer · answers queue the work"
        >
          {partitioned.needsYou.length === 0 ? (
            <Empty>Nothing waiting on your decision.</Empty>
          ) : (
            <div data-work-section="needs_you">
              {partitioned.needsYou.map((w) => (
                <AssistantWorkCard
                  key={w.id}
                  work={w}
                  busy={busy}
                  highlighted={search.item === w.id}
                  onAction={handleWorkAction}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : effectiveView === "proposed" ? (
        <Panel
          title="Proposed"
          aside="suggestions from nightly triage · cannot run without approval"
        >
          {partitioned.proposed.length === 0 ? (
            <Empty>No pending proposals.</Empty>
          ) : (
            <div data-work-section="proposed">
              {partitioned.proposed.map((w) => (
                <AssistantWorkCard
                  key={w.id}
                  work={w}
                  busy={busy}
                  highlighted={search.item === w.id}
                  onAction={handleWorkAction}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : effectiveView === "runnable" ? (
        <Panel
          title="Ready and running"
          aside="approved and bounded automatic work"
        >
          {partitioned.runnable.length === 0 ? (
            <Empty>Nothing running or queued to run.</Empty>
          ) : (
            <div data-work-section="runnable">
              {partitioned.runnable.map((w) => (
                <AssistantWorkCard
                  key={w.id}
                  work={w}
                  busy={busy}
                  highlighted={search.item === w.id}
                  onAction={handleWorkAction}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : effectiveView === "later" ? (
        <Panel
          title="Later"
          aside="deferred · approve to bring back to runnable"
        >
          {partitioned.later.length === 0 ? (
            <Empty>Nothing deferred for later.</Empty>
          ) : (
            <div data-work-section="later">
              {partitioned.later.map((w) => (
                <AssistantWorkCard
                  key={w.id}
                  work={w}
                  busy={busy}
                  highlighted={search.item === w.id}
                  onAction={handleWorkAction}
                />
              ))}
            </div>
          )}
        </Panel>
      ) : (
        <Panel
          title="Closed"
          aside={`${counts.done} done · ${counts.dismissed} dismissed`}
        >
          {partitioned.closed.length === 0 ? (
            <Empty>No completed or dismissed work yet.</Empty>
          ) : (
            <div data-work-section="closed">
              {partitioned.closed.map((w) => (
                <AssistantWorkCard
                  key={w.id}
                  work={w}
                  busy={busy}
                  highlighted={search.item === w.id}
                  onAction={handleWorkAction}
                />
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );

  // Linked items can be below the fold even in their own group.
  const target = activeTab === "queue" && data?.work.find((work) => work.id === search.item);
  const targetId = target ? target.id : null;
  useEffect(() => {
    if (!targetId) return;
    document.querySelector(`[data-work-id="${CSS.escape(targetId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [targetId, effectiveView]);

  const question = partitioned.needsYou[0];
  return (
    <div className="space-y-4 pb-4" data-assistant-page>
      <PageHead title="Assistant">
        <GlobalActions />
      </PageHead>
      <div className="flex max-w-4xl flex-wrap items-center justify-between gap-2">
        <div className="seg [&>button]:min-h-11" role="group" aria-label="Assistant view">
          <button type="button" aria-pressed={activeTab === "inbox"} onClick={() => setSearch({ tab: "inbox" })}>
            Inbox
            {unread > 0 && <span className="ml-2 text-or">{unread} unread</span>}
          </button>
          <button type="button" aria-pressed={activeTab === "queue"} onClick={() => setSearch({ tab: "queue" })}>
            Work queue
          </button>
        </div>
        <button type="button" className="btn btn-quiet min-h-11" disabled={loading || busy} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>

      <Notice text={notice} onClose={() => setNotice(null)} />
      {error && (
        <p role="alert" className="text-bad [overflow-wrap:anywhere]">
          {data ? "Showing the last available messages and work." : "Could not load Assistant."} {error}
          <button className="btn btn-secondary ml-3 min-h-11" onClick={() => void refresh()}>Retry</button>
        </p>
      )}
      {!data && loading && <p role="status" className="text-mute">Loading Assistant…</p>}
      {data && (
        <>
          {/* Keep both drafts mounted. Only the visible inbox can acknowledge messages. */}
          <div hidden={activeTab !== "inbox"} className="max-w-4xl space-y-3">
            {question && (
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-3 border-y border-line py-2 text-left hover:bg-raised"
                onClick={() => setSearch({ tab: "queue", view: "needs_you", item: undefined })}
              >
                <span className="shrink-0 font-medium text-or">Needs you ({counts.needsYou})</span>
                <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{question.result || question.why || question.title}</span>
                <span className="ml-auto shrink-0 text-small text-mute">Review</span>
              </button>
            )}
            <AssistantInbox
              messages={data.messages}
              unread={unread}
              busy={busy}
              viewed={activeTab === "inbox"}
              initialReplyTo={search.reply ?? null}
              timezone={shell.timezone}
              onSend={handleSendMessage}
              onMarkRead={handleMarkRead}
            />
          </div>
          <div hidden={activeTab !== "queue"} className="max-w-4xl">
            {queueContent}
          </div>
        </>
      )}
    </div>
  );
}
