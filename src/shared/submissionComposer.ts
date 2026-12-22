import {
  parseSubmissionResult, submissionSchema,
  type AssistantSubmission, type SubmissionRequest,
} from "./assistantSubmission.js";

export type SubmissionContext = { origin: "dashboard"; about: string } | { origin: "app" };
export type ComposerPhase = "draft" | "sending" | "checking" | "uncertain" | "conflict" | "refused" | "accepted";
export interface ComposerState {
  text: string;
  replyTo: string | null;
  phase: ComposerPhase;
  submission: AssistantSubmission | null;
  notice: string | null;
}

export const UNCERTAIN_SUBMISSION = "Delivery is uncertain. Check the original inbox first. Sending again may duplicate this message.";
export const NEW_SUBMISSION_WARNING = "The earlier message may still arrive. Sending again may duplicate it.";
export const submissionBusy = (state: ComposerState) => state.phase === "sending" || state.phase === "checking";
export const submissionNeedsCheck = (state: ComposerState) => state.phase === "uncertain" || state.phase === "conflict";

function candidate(state: ComposerState, context: SubmissionContext, id: string) {
  return context.origin === "dashboard"
    ? { id, ...context, text: state.text }
    : { id, ...context, text: state.text, reply_to: state.replyTo };
}

/** Check the wire schema before allocating an ID or starting an operation. */
export function canSubmitDraft(state: ComposerState, context: SubmissionContext, quoteAvailable = true): boolean {
  if (submissionBusy(state) || state.phase === "accepted") return false;
  if (submissionNeedsCheck(state)) return true; // Only a fresh send needs its quote in the current window.
  return quoteAvailable && submissionSchema.safeParse(candidate(state, context, "00000000-0000-4000-8000-000000000000")).success;
}

/** In-memory state for one mounted composer. Reads and notices cannot authorize sends. */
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
  private update(state: ComposerState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  edit(text: string, replyTo = this.state.replyTo) {
    if (text === this.state.text && replyTo === this.state.replyTo) return;
    // A new object also distinguishes clear-and-retype from the old, identical prose.
    this.startNew(text, replyTo);
  }
  startNew(text = this.state.text, replyTo = this.state.replyTo) {
    const risk = submissionNeedsCheck(this.state) || submissionBusy(this.state) ||
      this.state.notice === NEW_SUBMISSION_WARNING;
    this.update({ text, replyTo, phase: "draft", submission: null, notice: risk ? NEW_SUBMISSION_WARNING : null });
  }
  dismissNotice() { this.update({ ...this.state, notice: null }); }

  async attempt(
    context: SubmissionContext,
    transport: (request: SubmissionRequest) => Promise<unknown>,
    quoteAvailable = true,
    newId: () => string = () => crypto.randomUUID(),
  ): Promise<boolean> {
    if (!canSubmitDraft(this.state, context, quoteAvailable)) return false;
    const checking = submissionNeedsCheck(this.state);
    const submission = checking ? this.state.submission!
      : Object.freeze(submissionSchema.parse(candidate(this.state, context, newId())));
    const action = checking ? "submission-check" : "submission-submit";
    const operation = { ...this.state, submission, phase: checking ? "checking" as const : "sending" as const, notice: null };
    // Install synchronously, before transport: repeated clicks cannot launch another request.
    this.update(operation);
    let raw: unknown;
    try { raw = await transport({ version: 1, action, submission }); }
    catch { raw = null; }
    // Dismissal can change the state object, but only editing or starting over changes the submission.
    if (this.state.submission !== submission) return false;
    const result = parseSubmissionResult(raw, submission.id);
    if (result?.outcome === "accepted") {
      this.update({ ...this.state, phase: "accepted",
        // Only a fixed Search query needs an explicit action to repeat it.
        ...(this.clearOnAccepted ? { text: "", replyTo: null, submission: null } : {}),
        notice: "Sent to Assistant. Check your inbox for a reply." });
      return true;
    }
    if (result?.outcome === "refused" && action === "submission-submit" &&
        (result.code === "assistant-unavailable" || (submission.origin === "app" && submission.reply_to !== null))) {
      this.update({ ...this.state, phase: "refused", notice: result.code === "quote-missing"
        ? "Not sent. That reply target is unavailable. Keep the draft or choose another message."
        : "Not sent. Assistant is unavailable. Keep the draft and try Send when it is available." });
    } else {
      this.update({ ...this.state, phase: result?.outcome === "conflict" ? "conflict" : "uncertain",
        notice: result?.outcome === "conflict" ? `This submission conflicts with an earlier request. ${UNCERTAIN_SUBMISSION}` : UNCERTAIN_SUBMISSION });
    }
    return false;
  }
}
