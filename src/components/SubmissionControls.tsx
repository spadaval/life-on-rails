import { useState, useSyncExternalStore } from "react";
import { SubmissionComposer, type ComposerState } from "../shared/submissionComposer.js";

export function useSubmissionComposer(text = "", replyTo: string | null = null, clearOnAccepted = true) {
  const [composer] = useState(() => new SubmissionComposer(text, replyTo, clearOnAccepted));
  const state = useSyncExternalStore(composer.subscribe, composer.getSnapshot, composer.getSnapshot);
  return { composer, state };
}

export const submissionButtonLabel = (state: ComposerState, send = "Send") =>
  state.phase === "sending" ? "Sending…" : state.phase === "accepted" ? "Sent" : send;
