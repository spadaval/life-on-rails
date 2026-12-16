// One work item in the Assistant queue (lor-112k): clear separation between owner-action,
// proposed (not runnable), runnable/running, deferred, and closed work, with origin/why/result.
import { useState } from "react";
import { Ago } from "./Ago.js";
import {
  type AssistantAction,
  PRIORITIES,
  type Work,
  type WorkPriority,
  type WorkState,
  canAnswer,
  canApprove,
  canDefer,
  canDismiss,
  canReprioritize,
  safeHref,
  shortThreadLabel,
  sourceLinkLabel,
  threadHref,
} from "./assistantClient.js";
import { Star } from "./ui.js";

const STATE_BADGE: Record<WorkState, { label: string; className: string }> = {
  needs_you: { label: "Needs your answer", className: "border-or/60 text-or" },
  proposed: { label: "Awaiting approval", className: "border-cy/55 text-cy" },
  running: { label: "Running in T3", className: "border-or/60 text-or" },
  ready: { label: "Ready to run", className: "border-edge text-txt" },
  later: { label: "Later", className: "border-line text-dim" },
  done: { label: "Done", className: "border-cy/35 text-cy/85" },
  dismissed: { label: "Dismissed", className: "border-line text-dim" },
};

const PRIORITY_LABEL: Record<WorkPriority, { label: string; className: string }> = {
  high: { label: "High", className: "text-or font-medium" },
  normal: { label: "Normal", className: "text-mute" },
  low: { label: "Low", className: "text-dim" },
};

export interface AssistantWorkCardProps {
  work: Work;
  busy: boolean;
  highlighted?: boolean;
  compact?: boolean;
  onAction: (payload: AssistantAction, doneMessage: string) => Promise<boolean>;
}

export function AssistantWorkCard({
  work: w,
  busy,
  highlighted = false,
  compact = false,
  onAction,
}: AssistantWorkCardProps) {
  const [answering, setAnswering] = useState(highlighted && canAnswer(w.state));
  const [answerText, setAnswerText] = useState("");
  const badge = STATE_BADGE[w.state];
  const prio = PRIORITY_LABEL[w.priority];
  const srcLink = safeHref(w.source_link);
  const srcThread = threadHref(w.source_thread);
  const workerThread = threadHref(w.worker_thread);
  const showDistinctSourceThread =
    !!w.source_thread &&
    (!srcLink || (srcThread?.href !== srcLink.href && !srcLink.href.includes(w.source_thread.trim())));

  const submitAnswer = async () => {
    const trimmed = answerText.trim();
    if (!trimmed || busy) return;
    const ok = await onAction(
      { action: "answer", id: w.id, version: w.version, text: trimmed },
      `Answered “${w.title}” and queued it to run.`,
    );
    if (ok) {
      setAnswerText("");
      setAnswering(false);
    }
  };

  const closed = w.state === "done" || w.state === "dismissed";

  return (
    <article
      data-work-id={w.id}
      data-work-state={w.state}
      data-work-priority={w.priority}
      className={`border-t border-line py-3.5 first:border-t-0 ${highlighted ? "row-sel -mx-3 rounded-sm px-3" : ""} ${w.state === "dismissed" ? "opacity-65" : ""}`}
    >
      {/* Top line: state marker, title, state chip, project, timestamp */}
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="flex min-w-0 flex-[1_1_16rem] items-baseline gap-2">
          {w.state === "needs_you" ? (
            <Star size={9} className="translate-y-[-1px] text-or" />
          ) : w.state === "running" ? (
            <span className="inline-block size-1.5 shrink-0 translate-y-[-2px] rounded-full bg-or" aria-hidden="true" />
          ) : null}
          <h3 className={`min-w-0 font-medium [overflow-wrap:anywhere] ${closed ? "text-mute" : "text-txt"}`}>
            {w.title}
          </h3>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-small [overflow-wrap:anywhere]">
          <span className={`chip ${badge.className}`}>{badge.label}</span>
          {w.project ? <span className="chip">{w.project}</span> : null}
          {!canReprioritize(w.state) || compact ? (
            <span className={`text-small ${prio.className}`}>{prio.label} priority</span>
          ) : null}
          <span className="text-small text-dim">
            <Ago iso={w.updated_at} />
          </span>
        </span>
      </div>

      {/* Rationale (why) */}
      {w.why ? (
        <p className={`mt-1.5 text-mute [overflow-wrap:anywhere] ${compact ? "line-clamp-2 text-small" : "text-body"}`}>
          {w.why}
        </p>
      ) : null}

      {/* Origin & thread links */}
      {srcLink || showDistinctSourceThread || workerThread ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-mute">
          {srcLink ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="cond text-small text-dim">Origin</span>
              <a
                href={srcLink.href}
                target={srcLink.external ? "_blank" : undefined}
                rel={srcLink.external ? "noreferrer" : undefined}
                className="text-cy hover:underline"
                title={w.source_link ?? undefined}
              >
                {sourceLinkLabel(w.source_link!)}
              </a>
            </span>
          ) : null}
          {showDistinctSourceThread ? (
            <span className="inline-flex items-center gap-1.5">
              {!srcLink ? <span className="cond text-small text-dim">Origin</span> : null}
              {srcThread ? (
                <a
                  href={srcThread.href}
                  target={srcThread.external ? "_blank" : undefined}
                  rel={srcThread.external ? "noreferrer" : undefined}
                  className="text-cy hover:underline"
                  title={w.source_thread ?? undefined}
                >
                  Source thread {shortThreadLabel(w.source_thread!)}
                </a>
              ) : (
                <span className="text-mute">{w.source_thread}</span>
              )}
            </span>
          ) : null}
          {workerThread ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="cond text-small text-dim">Worker</span>
              <a
                href={workerThread.href}
                target={workerThread.external ? "_blank" : undefined}
                rel={workerThread.external ? "noreferrer" : undefined}
                className="text-cy hover:underline"
                title={w.worker_thread ?? undefined}
              >
                Thread {shortThreadLabel(w.worker_thread!)}
              </a>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Result / latest output */}
      {w.result && !compact ? (
        <div
          data-work-result
          className={`mt-2.5 rounded-sm border-l-2 bg-well px-3 py-2 ${w.state === "needs_you" ? "border-or/60" : w.state === "done" || w.state === "running" ? "border-cy/55" : "border-edge"}`}
        >
          <p className="cond text-small font-medium text-dim">
            {w.state === "needs_you" ? "Question / context" : "Result"}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap text-body text-txt [overflow-wrap:anywhere]">{w.result}</p>
        </div>
      ) : null}

      {/* Inline answer composer for needs_you */}
      {canAnswer(w.state) && answering ? (
        <form
          className="mt-3 space-y-2 rounded-sm border border-frame bg-well p-3"
          data-answer-form
          onSubmit={(e) => {
            e.preventDefault();
            void submitAnswer();
          }}
        >
          <label className="cond block text-small font-medium text-or" htmlFor={`answer-${w.id}`}>
            Your answer (answers and queues to run)
          </label>
          <textarea
            id={`answer-${w.id}`}
            className="input min-h-[76px] resize-y"
            placeholder="Write your decision or clarification…"
            disabled={busy}
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void submitAnswer();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy || !answerText.trim()}
            >
              Answer &amp; queue
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={busy}
              onClick={() => setAnswering(false)}
            >
              Cancel
            </button>
            <span className="ml-auto text-small text-dim">Moves straight to ready once sent.</span>
          </div>
        </form>
      ) : null}

      {/* Action bar */}
      {w.state === "running" ? (
        <p className="mt-2.5 text-small text-mute">
          Running in T3 now. Queue changes pause while this run is active.
        </p>
      ) : !closed ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canAnswer(w.state) && !answering ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => setAnswering(true)}
            >
              Answer
            </button>
          ) : null}

          {canApprove(w.state) ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() =>
                void onAction(
                  { action: "approve", id: w.id, version: w.version },
                  w.state === "later"
                    ? `Brought “${w.title}” back to the active queue.`
                    : `Updated “${w.title}”.`,
                )
              }
            >
              Approve
            </button>
          ) : null}

          {canDefer(w.state) ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() =>
                void onAction(
                  { action: "later", id: w.id, version: w.version },
                  `Deferred “${w.title}” to Later.`,
                )
              }
            >
              Later
            </button>
          ) : null}

          {canDismiss(w.state) ? (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={busy}
              onClick={() =>
                void onAction(
                  { action: "dismiss", id: w.id, version: w.version },
                  `Dismissed “${w.title}”.`,
                )
              }
            >
              Dismiss
            </button>
          ) : null}

          {canReprioritize(w.state) && !compact ? (
            <div className="ml-auto flex items-center gap-2">
              <span className="cond text-small text-dim">Priority</span>
              <span className="seg seg-sm" role="group" aria-label={`Priority for ${w.title}`}>
                {PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={busy}
                    aria-pressed={w.priority === p}
                    onClick={() => {
                      if (w.priority === p) return;
                      void onAction(
                        { action: "priority", id: w.id, version: w.version, priority: p },
                        `Priority for “${w.title}” set to ${p}.`,
                      );
                    }}
                  >
                    {PRIORITY_LABEL[p].label}
                  </button>
                ))}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
