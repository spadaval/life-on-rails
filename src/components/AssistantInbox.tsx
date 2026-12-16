// Two-way in-app Assistant inbox (lor-112k): messages oldest first, replies via reply_to,
// unread indicator, and automatic mark-read when the inbox is actually viewed.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNow } from "./clock.js";
import {
  type AssistantMessage,
  formatMessageTime,
  latestUnreadMessageId,
  shortThreadLabel,
  threadHref,
} from "./assistantClient.js";
import { Empty, Panel } from "./ui.js";

export interface AssistantInboxProps {
  messages: readonly AssistantMessage[];
  unread: number;
  busy: boolean;
  viewed: boolean;
  initialReplyTo?: string | null;
  timezone?: string;
  onSend: (text: string, replyTo?: string) => Promise<boolean>;
  onMarkRead: (latestId: string) => Promise<void>;
}

export function AssistantInbox({
  messages,
  unread,
  busy,
  viewed,
  initialReplyTo = null,
  timezone,
  onSend,
  onMarkRead,
}: AssistantInboxProps) {
  const now = useNow(60_000);
  const [text, setText] = useState("");
  const [replyToId, setReplyToId] = useState<string | null>(initialReplyTo);
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );
  // Keep the first unread message id from this visit so the "New" divider stays put while reading.
  const [sessionUnreadFirst, setSessionUnreadFirst] = useState<string | null>(null);
  const markedRef = useRef<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const newestId = messages.at(-1)?.id;

  useEffect(() => {
    if (initialReplyTo) setReplyToId(initialReplyTo);
  }, [initialReplyTo]);

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const unreadTargetId = useMemo(
    () => latestUnreadMessageId(messages, unread),
    [messages, unread],
  );

  // Capture the first unread message in view before marking it read.
  useEffect(() => {
    if (!unreadTargetId) return;
    const first = messages.find((m) => m.direction === "out" && !m.read)?.id ?? null;
    if (first && !sessionUnreadFirst) setSessionUnreadFirst(first);
  }, [messages, unreadTargetId, sessionUnreadFirst]);

  // Mark read once viewed and visible, never re-posting for the same latest message ID.
  useEffect(() => {
    if (!viewed || !visible || !unreadTargetId) return;
    if (markedRef.current === unreadTargetId) return;
    markedRef.current = unreadTargetId;
    void onMarkRead(unreadTargetId);
  }, [viewed, visible, unreadTargetId, onMarkRead]);

  // The inbox is a moving window. A new message can replace the oldest
  // one without changing the length, and the mobile tab may start hidden.
  useEffect(() => {
    const el = listRef.current;
    if (viewed && el && newestId) el.scrollTop = el.scrollHeight;
  }, [newestId, viewed]);

  const replyTarget = useMemo(
    () => (replyToId ? messages.find((m) => m.id === replyToId) ?? null : null),
    [messages, replyToId],
  );

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const ok = await onSend(trimmed, replyTarget?.id);
    if (ok) {
      // A handoff can take long enough to start writing the next reply.
      setText((current) => current === text ? "" : current);
      setReplyToId((current) => current === replyToId ? null : current);
    }
  };

  const aside = (
    <span className="inline-flex items-center gap-2">
      {unread > 0 ? (
        <>
          <span className="font-medium text-or tabular-nums">{unread} unread</span>
          {unreadTargetId ? (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={busy}
              onClick={() => {
                markedRef.current = unreadTargetId;
                void onMarkRead(unreadTargetId);
              }}
            >
              Mark read
            </button>
          ) : null}
        </>
      ) : (
        <span className="text-dim">{messages.length > 0 ? "Caught up" : "In-app primary"}</span>
      )}
    </span>
  );

  return (
    <Panel title="Inbox" aside={aside} className="min-w-0" bodyClass="gap-3">
      {messages.length === 0 ? (
        <Empty>
          No messages yet. Your morning brief and replies will appear here.
        </Empty>
      ) : (
        <ol
          ref={listRef}
          aria-label="Assistant messages"
          data-assistant-messages
          className="max-h-[58vh] space-y-2.5 overflow-y-auto pr-1"
        >
          {messages.map((m) => {
            const isOut = m.direction === "out";
            const tLink = threadHref(m.thread);
            const showDivider = sessionUnreadFirst === m.id;
            const isUnread = isOut && !m.read;
            const selectedReply = replyTarget?.id === m.id;
            return (
              <li key={m.id} data-message-id={m.id} data-direction={m.direction} data-read={String(m.read)}>
                {showDivider ? (
                  <div className="my-2 flex items-center gap-2" data-unread-divider>
                    <span className="h-px flex-1 bg-or/45" />
                    <span className="cond text-small font-medium text-or">New</span>
                    <span className="h-px flex-1 bg-or/45" />
                  </div>
                ) : null}
                <div
                  className={`rounded-sm border-l-2 px-3 py-2.5 ${
                    selectedReply
                      ? "row-sel border-or"
                      : isOut
                        ? "border-cy/65 bg-well"
                        : "border-or/55 bg-raised/70"
                  }`}
                >
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-small">
                    <span className={`font-medium ${isOut ? "text-cy/85" : "text-or"}`}>
                      {isOut ? "Assistant" : "You"}
                    </span>
                    <time className="text-dim tabular-nums" dateTime={m.t} suppressHydrationWarning>
                      {formatMessageTime(m.t, now, timezone)}
                    </time>
                    {isUnread ? (
                      <span className="inline-flex items-center gap-1 text-or" data-unread-badge>
                        <span className="inline-block size-1.5 rounded-full bg-or" aria-hidden="true" />
                        unread
                      </span>
                    ) : null}
                    {tLink ? (
                      <a
                        href={tLink.href}
                        target={tLink.external ? "_blank" : undefined}
                        rel={tLink.external ? "noreferrer" : undefined}
                        className="text-cy hover:underline"
                        title={m.thread ?? undefined}
                      >
                        Thread {shortThreadLabel(m.thread!)}
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm ml-auto"
                      onClick={() => {
                        setReplyToId(m.id);
                        setTimeout(() => inputRef.current?.focus(), 0);
                      }}
                    >
                      Reply
                    </button>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-body text-txt [overflow-wrap:anywhere]">{m.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Composer */}
      <form
        className="space-y-2 border-t border-line pt-3"
        data-inbox-composer
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {replyTarget ? (
          <div
            data-reply-context
            className="row-sel flex items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-small"
          >
            <span className="min-w-0 truncate text-mute">
              <span className="font-medium text-txt">
                Replying to {replyTarget.direction === "out" ? "Assistant" : "You"}:
              </span>{" "}
              {replyTarget.text}
            </span>
            <button
              type="button"
              className="btn btn-quiet btn-sm shrink-0"
              onClick={() => setReplyToId(null)}
            >
              Cancel
            </button>
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="input min-h-[72px] resize-y"
          placeholder={
            replyTarget
              ? "Write your reply…"
              : "Message the assistant, or reply to an update…"
          }
          aria-label="Message the assistant"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-small text-dim">
            Replies stay in LoR.
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !text.trim()}
          >
            {replyTarget ? "Send reply" : "Send"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
