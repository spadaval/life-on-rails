// Integrated Assistant summary on Today (lor-112k): top actionable queue items
// (owner actions, proposals, runnable) and recent inbox preview linking into /assistant.
import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useNow } from "./clock.js";
import {
  type AssistantAction,
  formatMessageTime,
  partitionWork,
  useAssistantData,
} from "./assistantClient.js";
import { AssistantWorkCard } from "./AssistantWorkCard.js";
import { Empty, Panel } from "./ui.js";

export function TodayAssistant({
  timezone,
  onNotice,
}: {
  timezone: string;
  onNotice: (text: string) => void;
}) {
  const { data, loading, busy, act } = useAssistantData({ pollMs: 60_000, silent: true });
  const now = useNow(60_000);

  const partitioned = useMemo(() => (data ? partitionWork(data.work) : null), [data]);

  const handleAction = async (payload: AssistantAction, doneMessage: string): Promise<boolean> => {
    const res = await act(payload);
    if (res.ok) {
      onNotice(doneMessage);
      return true;
    }
    onNotice(res.error);
    return false;
  };

  const counts = partitioned?.counts;
  const unread = data?.unread ?? 0;

  const summaryParts = counts
    ? [
        counts.needsYou > 0 ? `${counts.needsYou} waiting` : null,
        counts.proposed > 0 ? `${counts.proposed} proposed` : null,
        counts.running > 0 ? `${counts.running} running` : null,
        counts.ready > 0 ? `${counts.ready} ready` : null,
        unread > 0 ? `${unread} unread` : null,
      ].filter(Boolean)
    : [];

  const featured = partitioned
    ? [...partitioned.needsYou, ...partitioned.proposed, ...partitioned.runnable].slice(0, 4)
    : [];
  const totalActive = counts?.active ?? 0;
  const recentMessages = data ? data.messages.slice(-3) : [];

  return (
    <Panel
      title="Assistant"
      aside={
        <span className="inline-flex flex-wrap items-center gap-2.5">
          {summaryParts.length > 0 ? <span>{summaryParts.join(" · ")}</span> : null}
          <Link to="/assistant" className="link">
            Open Assistant
          </Link>
        </span>
      }
    >
      {loading && !data ? (
        <p className="py-2 text-small text-dim">Loading assistant queue…</p>
      ) : !data ? (
        <Empty>
          Assistant queue and inbox are on the{" "}
          <Link to="/assistant" className="link">
            Assistant
          </Link>{" "}
          page.
        </Empty>
      ) : totalActive === 0 && recentMessages.length === 0 ? (
        <Empty>
          Nothing queued and no messages yet. Ask above, or open{" "}
          <Link to="/assistant" className="link">
            Assistant
          </Link>
          .
        </Empty>
      ) : (
        <div
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
          data-today-assistant
        >
          {/* Queue snapshot */}
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
              <span className="cond text-small font-semibold text-mute">Work queue</span>
              <span className="text-small text-dim">
                Proposed waits for approval · Ready runs automatically
              </span>
            </div>
            {featured.length === 0 ? (
              <p className="py-2 text-small text-dim">
                Queue is clear.
                {counts && counts.later > 0 ? (
                  <>
                    {" "}
                    <Link to="/assistant" search={{ view: "later" }} className="link">
                      {counts.later} deferred
                    </Link>
                    .
                  </>
                ) : null}
              </p>
            ) : (
              <div>
                {featured.map((w) => (
                  <AssistantWorkCard
                    key={w.id}
                    work={w}
                    busy={busy}
                    compact
                    onAction={handleAction}
                  />
                ))}
                {totalActive > featured.length ? (
                  <p className="border-t border-line pt-2 text-small">
                    <Link to="/assistant" className="text-or hover:underline">
                      View all {totalActive} active items in Assistant
                    </Link>
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {/* Inbox preview */}
          <div className="min-w-0 lg:border-l lg:border-line lg:pl-6">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="cond text-small font-semibold text-mute">
                Inbox
                {unread > 0 ? <span className="ml-2 font-sans text-or normal-case">{unread} unread</span> : null}
              </span>
              <Link to="/assistant" search={{ tab: "inbox" }} className="text-small text-cy hover:underline">
                {unread > 0 ? "Read & reply" : "Open inbox"}
              </Link>
            </div>
            {recentMessages.length === 0 ? (
              <p className="py-1 text-small text-dim">
                No messages yet. Your morning brief and replies will appear here.
              </p>
            ) : (
              <ol className="space-y-2">
                {recentMessages.map((m) => {
                  const isOut = m.direction === "out";
                  return (
                    <li
                      key={m.id}
                      className={`rounded-sm border-l-2 px-2.5 py-2 ${isOut ? "border-cy/65 bg-well" : "border-or/55 bg-raised/65"}`}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-small">
                        <span className={isOut ? "font-medium text-cy/85" : "font-medium text-or"}>
                          {isOut ? "Assistant" : "You"}
                          {isOut && !m.read ? (
                            <span className="ml-1.5 inline-block size-1.5 rounded-full bg-or align-[1px]" aria-label="unread" />
                          ) : null}
                        </span>
                        <time className="text-dim tabular-nums" dateTime={m.t} suppressHydrationWarning>
                          {formatMessageTime(m.t, now, timezone)}
                        </time>
                      </div>
                      <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-small text-txt [overflow-wrap:anywhere]">
                        {m.text}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
