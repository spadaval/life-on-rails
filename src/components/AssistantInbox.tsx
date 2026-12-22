// Two-way in-app Assistant inbox (lor-112k): messages oldest first, replies via reply_to,
// unread indicator, and automatic mark-read when the inbox is actually viewed.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNow } from "./clock.js";
import {
  type AssistantMessage,
  formatMessageTime,
  latestUnreadMessageId,
  announceAssistantChanged,
  postAssistantSubmission,
  threadHref,
} from "./assistantClient.js";
import { Empty, Panel } from "./ui.js";
import { SubmissionFeedback, submissionButtonLabel, useSubmissionComposer } from "./SubmissionControls.js";
import { canSubmitDraft, submissionNeedsCheck, submissionBusy } from "../shared/submissionComposer.js";

export interface AssistantInboxProps {
  messages: readonly AssistantMessage[];
  unread: number;
  busy: boolean;
  viewed: boolean;
  initialReplyTo?: string | null;
  timezone?: string;
  onAccepted: () => void;
  onMarkRead: (latestId: string) => Promise<void>;
}

export function AssistantInbox({
  messages,
  unread,
  busy,
  viewed,
  initialReplyTo = null,
  timezone,
  onAccepted,
  onMarkRead,
}: AssistantInboxProps) {
  const now = useNow(60_000);
  const { composer, state } = useSubmissionComposer("", initialReplyTo);
  const { text, replyTo: replyToId } = state;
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
    if (initialReplyTo) composer.edit(composer.getSnapshot().text, initialReplyTo);
  }, [initialReplyTo, composer]);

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

  const missingReply = !!replyToId && !replyTarget;
  const context = { origin: "app" as const };
  const submit = async () => {
    if (busy) return;
    if (await composer.attempt(context, postAssistantSubmission, !missingReply)) {
      announceAssistantChanged();
      onAccepted();
    }
  };

  return (
    <Panel className="min-w-0" bodyClass="gap-3">
      {unreadTargetId && (
        <div className="flex items-center justify-between text-small text-or">
          {unread} unread
          <button
            type="button"
            className="btn btn-quiet min-h-11"
            disabled={busy}
            onClick={() => {
              markedRef.current = unreadTargetId;
              void onMarkRead(unreadTargetId);
            }}
          >
            Mark read
          </button>
        </div>
      )}
      {messages.length === 0 ? (
        <Empty>
          No messages yet. Ask a question to start the conversation.
        </Empty>
      ) : (
        <ol
          ref={listRef}
          aria-label="Assistant messages"
          data-assistant-messages
          className="max-h-[clamp(10rem,calc(100dvh-29rem),42rem)] divide-y divide-line overflow-y-auto pr-1 lg:max-h-[clamp(12rem,calc(100dvh-26rem),44rem)]"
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
                <div className={`rounded-sm px-2 pb-3 ${selectedReply ? "row-sel" : ""}`}>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-small">
                    <span className={`font-medium ${isOut ? "text-cy" : "text-or"}`}>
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
                        className="inline-flex min-h-11 items-center text-mute hover:underline"
                        title={m.thread ?? undefined}
                      >
                        Open thread
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-quiet ml-auto min-h-11"
                      onClick={() => {
                        composer.edit(composer.getSnapshot().text, m.id);
                        inputRef.current?.focus();
                      }}
                    >
                      Reply
                    </button>
                  </div>
                  <p className="max-w-[72ch] whitespace-pre-wrap text-body text-txt [overflow-wrap:anywhere]">{m.text}</p>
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
        {replyToId ? (
          <div
            data-reply-context
            className="row-sel flex items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-small"
          >
            {replyTarget ? (
              <span className="line-clamp-2 min-w-0 text-mute [overflow-wrap:anywhere]">
                <span className="font-medium text-txt">
                  Replying to {replyTarget.direction === "out" ? "Assistant" : "You"}:
                </span>{" "}
                {replyTarget.text}
              </span>
            ) : (
              <span role="status">That message is no longer in the inbox. {submissionNeedsCheck(state) || submissionBusy(state) ? "The original submission keeps its quote. Check its acceptance without sending again." : "Remove the quote or choose a visible message before sending."}</span>
            )}
            <button
              type="button"
              className="btn btn-quiet min-h-11 shrink-0"
              onClick={() => composer.edit(text, null)}
            >
              Remove quote
            </button>
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="input min-h-[72px] resize-y"
          placeholder={
            replyToId
              ? "Write your reply…"
              : "Ask about your day or send a message…"
          }
          aria-label="Message the assistant"
          value={text}
          onChange={(e) => composer.edit(e.target.value)}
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
            className="btn btn-primary min-h-11"
            disabled={busy || !canSubmitDraft(state, context, !missingReply)}
          >
            {submissionButtonLabel(state, replyToId ? "Send reply" : "Send")}
          </button>
        </div>
        <SubmissionFeedback composer={composer} state={state} />
      </form>
    </Panel>
  );
}
