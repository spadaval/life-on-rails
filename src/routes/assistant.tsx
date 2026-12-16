// Assistant: prioritized work queue for nightly T3 follow-through and two-way in-app inbox (lor-112k).
// Keeps owner decisions (needs_you), proposals (not runnable yet), and runnable/running work distinct.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AssistantInbox } from "../components/AssistantInbox.js";
import {
  type AssistantAction,
  announceAssistantChanged,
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

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function AssistantPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/assistant" });
  const shell = RootRoute.useLoaderData();
  const { data, loading, error, busy, refresh, act } = useAssistantData({ pollMs: 60_000 });
  const [notice, setNotice] = useState<string | null>(null);
  const isDesktop = useIsDesktop();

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

  const activeTab: "queue" | "inbox" = search.tab ?? (search.reply ? "inbox" : "queue");
  const inboxViewed = isDesktop || activeTab === "inbox";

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

  const subParts = useMemo(() => {
    if (loading && !data) return ["Loading…"];
    const parts = [
      counts.needsYou > 0 ? `${counts.needsYou} waiting on you` : null,
      counts.proposed > 0 ? `${counts.proposed} proposed` : null,
      counts.running > 0 ? `${counts.running} running` : null,
      counts.ready > 0 ? `${counts.ready} ready` : null,
      unread > 0 ? `${unread} unread` : null,
    ].filter(Boolean) as string[];
    return parts.length > 0 ? parts : ["All caught up"];
  }, [loading, data, counts, unread]);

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
        <div className="seg" role="group" aria-label="Filter work queue">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={effectiveView === f.id}
              onClick={() => setSearch({ view: f.id === "active" ? undefined : f.id })}
            >
              {f.label}
              <span className="ml-1.5 text-small text-dim tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>
      </div>

      {error && !data ? (
        <Panel title="Could not load Assistant">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-body text-bad">
              <span className="inline-block size-1.5 shrink-0 rounded-full bg-bad" aria-hidden="true" />
              {error}
            </p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refresh()}>
              Retry
            </button>
          </div>
        </Panel>
      ) : loading && !data ? (
        <Panel title="Work queue">
          <p className="py-3 text-dim">Loading work queue…</p>
        </Panel>
      ) : effectiveView === "active" ? (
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

  const inboxContent = (
    <div className="min-w-0 lg:sticky lg:top-5">
      <AssistantInbox
        messages={data?.messages ?? []}
        unread={unread}
        busy={busy}
        viewed={inboxViewed}
        initialReplyTo={search.reply ?? null}
        timezone={shell.timezone}
        onSend={handleSendMessage}
        onMarkRead={handleMarkRead}
      />
    </div>
  );

  return (
    <div className="space-y-5 pb-4" data-assistant-page>
      <PageHead title="Assistant" sub={subParts.join(" · ")}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={loading || busy}
          onClick={() => void refresh()}
        >
          Refresh
        </button>
        <GlobalActions />
      </PageHead>

      <Notice text={notice ?? (data ? error : null)} onClose={() => setNotice(null)} />

      {/* Mobile/tablet destination switcher: desktop shows Queue and Inbox side by side */}
      <div className="lg:hidden">
        <div className="seg" role="group" aria-label="Assistant view">
          <button
            type="button"
            aria-pressed={activeTab === "queue"}
            onClick={() => setSearch({ tab: undefined })}
          >
            Queue
            <span className="ml-1.5 text-small text-dim tabular-nums">{counts.active}</span>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "inbox"}
            onClick={() => setSearch({ tab: "inbox" })}
          >
            Inbox
            {unread > 0 ? (
              <span className="ml-1.5 text-small font-semibold text-or tabular-nums">{unread}</span>
            ) : (
              <span className="ml-1.5 text-small text-dim tabular-nums">{data?.messages.length ?? 0}</span>
            )}
          </button>
        </div>
      </div>

      {/* Responsive cockpit grid: two columns on lg+, tabbed single column below lg */}
      <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
        <div className={activeTab === "queue" ? "min-w-0" : "hidden min-w-0 lg:block"}>
          {queueContent}
        </div>
        <div className={activeTab === "inbox" ? "min-w-0" : "hidden min-w-0 lg:block"}>
          {inboxContent}
        </div>
      </div>
    </div>
  );
}
