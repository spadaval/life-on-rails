import { useState, useSyncExternalStore } from "react";
import {
  SubmissionComposer, submissionBusy, submissionNeedsCheck,
  type ComposerState,
} from "../shared/submissionComposer.js";
import { Notice } from "./ui.js";

export function useSubmissionComposer(text = "", replyTo: string | null = null, clearOnAccepted = true) {
  const [composer] = useState(() => new SubmissionComposer(text, replyTo, clearOnAccepted));
  const state = useSyncExternalStore(composer.subscribe, composer.getSnapshot, composer.getSnapshot);
  return { composer, state };
}

export function submissionButtonLabel(state: ComposerState, send = "Send") {
  return state.phase === "checking" ? "Checking…" : state.phase === "sending" ? "Sending…"
    : submissionNeedsCheck(state) ? "Check submission" : state.phase === "accepted" ? "Sent" : send;
}

export function SubmissionFeedback({ composer, state }: { composer: SubmissionComposer; state: ComposerState }) {
  return (
    <div data-submission-phase={state.phase} className="space-y-2">
      <Notice text={state.notice} onClose={() => composer.dismissNotice()} />
      {state.submission && state.phase !== "refused" ? (
        <button type="button" className="btn btn-quiet min-h-11" disabled={submissionBusy(state)} onClick={() => composer.startNew()}>
          Start a new submission
        </button>
      ) : null}
    </div>
  );
}
