import {
  parseSubmissionResult, submissionSchema,
  type AssistantSubmission, type SubmissionRequest,
} from "./assistantSubmission.js";

export type SubmissionContext = { origin: "dashboard"; about: string } | { origin: "app" };
export type ComposerPhase = "draft" | "sending" | "accepted";
export interface ComposerState {
  text: string;
  replyTo: string | null;
  phase: ComposerPhase;
  /** The message being sent, kept until LoR confirms it so that Send repeats it under the same id. */
  submission: AssistantSubmission | null;
  notice: string | null;
}

export const UNCONFIRMED = "LoR didn't confirm this message. Press Send again. It can't arrive twice.";

function candidate(state: ComposerState, context: SubmissionContext, id: string) {
  return context.origin === "dashboard"
    ? { id, ...context, text: state.text }
    : { id, ...context, text: state.text, reply_to: state.replyTo };
}

export function canSubmitDraft(state: ComposerState, context: SubmissionContext, quoteAvailable = true): boolean {
  if (state.phase !== "draft") return false;
  // A retry repeats what was already accepted for sending, quote included.
  if (state.submission) return true;
  return quoteAvailable && submissionSchema.safeParse(candidate(state, context, "00000000-0000-4000-8000-000000000000")).success;
}

/** In-memory state for one mounted composer. */
export class SubmissionComposer {
  private state: ComposerState;
  private listeners = new Set<() => void>();
  constructor(text = "", replyTo: string | null = null, private clearOnAccepted = true) {
    this.state = { text, replyTo, phase: "draft", submission: null, notice: null };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(change: Partial<ComposerState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
  /** Changed words or a changed quote make another message, with its own id. */
  edit(text: string, replyTo = this.state.replyTo) {
    if (text === this.state.text && replyTo === this.state.replyTo) return;
    this.update({ text, replyTo, phase: "draft", submission: null, notice: null });
  }
  dismissNotice() { this.update({ notice: null }); }

  async attempt(
    context: SubmissionContext,
    transport: (request: SubmissionRequest) => Promise<unknown>,
    quoteAvailable = true,
    newId: () => string = () => crypto.randomUUID(),
  ): Promise<boolean> {
    if (!canSubmitDraft(this.state, context, quoteAvailable)) return false;
    const submission = this.state.submission ?? submissionSchema.parse(candidate(this.state, context, newId()));
    this.update({ submission, phase: "sending", notice: null });
    const raw = await transport({ version: 1, action: "submission-submit", submission }).catch(() => null);
    // Edited while sending: the answer is about the earlier message, not this draft.
    if (this.state.submission !== submission) return false;
    const result = parseSubmissionResult(raw, submission.id);
    switch (result?.outcome) {
      case "accepted":
        // Search keeps its query, so its button stays at Sent instead of offering a repeat.
        this.update(this.clearOnAccepted
          ? { text: "", replyTo: null, submission: null, phase: "draft", notice: "Sent. Replies arrive in Assistant." }
          : { phase: "accepted", notice: "Sent. Replies arrive in Assistant." });
        return true;
      case "refused":
        this.update({ phase: "draft", submission: null, notice: result.code === "quote-missing"
          ? "Not sent. The message you're replying to is gone. Remove the quote or choose another."
          : "Not sent. The assistant is unavailable right now. Try again in a minute." });
        return false;
      case "conflict":
        this.update({ phase: "draft", submission: null, notice: "Not sent. Press Send again." });
        return false;
      default:
        this.update({ phase: "draft", notice: UNCONFIRMED });
        return false;
    }
  }
}
