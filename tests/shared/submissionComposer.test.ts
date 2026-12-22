import { describe, expect, it, vi } from "vitest";
import {
  SubmissionComposer, canSubmitDraft, NEW_SUBMISSION_WARNING,
  submissionNeedsCheck,
} from "../../src/shared/submissionComposer.js";
import type { SubmissionRequest } from "../../src/shared/assistantSubmission.js";
import fixtures from "../../android/fixtures/assistant-submission-v1.json";

const id = "10000000-0000-4000-8000-000000000001";
const nextId = "10000000-0000-4000-8000-000000000002";
const quote = "10000000-0000-8000-8000-000000000003";
const app = { origin: "app" as const };
const today = { origin: "dashboard" as const, about: "Today, 2026-12-22" };
const tomorrow = { origin: "dashboard" as const, about: "Today, 2026-12-23" };
const result = (outcome: string, submission_id = id) => ({ version: 1, submission_id, outcome,
  ...(outcome === "accepted" ? { observation_id: quote } : {}),
  ...(outcome === "refused" ? { phase: "preflight", code: "assistant-unavailable" } : {}),
});
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>(r => { resolve = r; });
  return { promise, resolve };
}

describe("the web submission lifecycle", () => {
  it("freezes the trimmed request and checks that same ID and day after midnight", async () => {
    const composer = new SubmissionComposer("  Fictional question.  ");
    const send = vi.fn(async (_request: SubmissionRequest) => { throw new Error("lost response"); });
    await composer.attempt(today, send, true, () => id);
    expect(send.mock.calls[0]).toEqual([{ version: 1, action: "submission-submit", submission: {
      id, origin: "dashboard", text: "Fictional question.", about: today.about,
    } }]);
    composer.dismissNotice();
    expect(submissionNeedsCheck(composer.getSnapshot())).toBe(true);
    const check = vi.fn(async (_request: SubmissionRequest) => result("accepted"));
    expect(await composer.attempt(tomorrow, check, true, () => nextId)).toBe(true);
    expect(check.mock.calls[0]).toEqual([{ ...send.mock.calls[0]![0], action: "submission-check" }]);
    expect(composer.getSnapshot()).toMatchObject({ phase: "accepted", text: "", submission: null });
    composer.edit("Fictional question.");
    const next = vi.fn(async (_request: SubmissionRequest) => result("accepted", nextId));
    await composer.attempt(tomorrow, next, true, () => nextId);
    expect(next.mock.calls[0]![0].submission).toMatchObject({ id: nextId, about: tomorrow.about });
  });

  it("blocks multiple clicks synchronously, and never automatically sends after an edit", async () => {
    const composer = new SubmissionComposer("Fictional question.");
    const response = deferred();
    const send = vi.fn(() => response.promise);
    const sending = composer.attempt(app, send, true, () => id);
    expect(composer.getSnapshot().phase).toBe("sending");
    expect(await composer.attempt(app, send, true, () => id)).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    composer.edit("A newer question.", quote);
    response.resolve(result("accepted"));
    expect(await sending).toBe(false);
    expect(composer.getSnapshot()).toMatchObject({ text: "A newer question.", replyTo: quote, phase: "draft", submission: null });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("preserves a same-text replacement and quote against a late acceptance", async () => {
    const composer = new SubmissionComposer("Same words", quote);
    const response = deferred();
    const sending = composer.attempt(app, () => response.promise, true, () => id);
    composer.edit("");
    composer.edit("Same words");
    expect(composer.getSnapshot().notice).toBe(NEW_SUBMISSION_WARNING);
    response.resolve(result("accepted"));
    await sending;
    expect(composer.getSnapshot()).toMatchObject({ text: "Same words", replyTo: quote, phase: "draft", submission: null,
      notice: NEW_SUBMISSION_WARNING });
  });

  it("applies out-of-order results only to their original draft", async () => {
    const composer = new SubmissionComposer("First");
    const old = deferred();
    const pending = composer.attempt(app, () => old.promise, true, () => id);
    composer.edit("Second");
    await composer.attempt(app, async () => result("uncertain", nextId), true, () => nextId);
    old.resolve(result("accepted"));
    await pending;
    expect(composer.getSnapshot()).toMatchObject({ text: "Second", phase: "uncertain", submission: { id: nextId } });
  });

  it.each([null, nextId])("warns when a quote change abandons an uncertain submission (%#)", async replyTo => {
    const composer = new SubmissionComposer("Reply", quote);
    const send = vi.fn(async () => result("uncertain"));
    await composer.attempt(app, send, true, () => id);
    composer.dismissNotice();
    composer.edit("Reply", replyTo);
    expect(send).toHaveBeenCalledTimes(1);
    expect(composer.getSnapshot()).toMatchObject({
      text: "Reply", replyTo, phase: "draft", submission: null, notice: NEW_SUBMISSION_WARNING,
    });
    composer.edit("Reply again");
    expect(composer.getSnapshot().notice).toBe(NEW_SUBMISSION_WARNING);
    composer.dismissNotice();
    expect(composer.getSnapshot().notice).toBeNull();
  });

  it("checks the original quote when a submission evicts it from the inbox window", async () => {
    const composer = new SubmissionComposer("Fictional reply", quote);
    const send = vi.fn(async (_request: SubmissionRequest) => result("uncertain"));
    await composer.attempt(app, send, true, () => id);
    expect(canSubmitDraft(composer.getSnapshot(), app, false)).toBe(true);
    const check = vi.fn(async (_request: SubmissionRequest) => result("accepted"));
    await composer.attempt(app, check, false);
    expect(check.mock.calls[0]).toEqual([{ version: 1, action: "submission-check", submission: {
      id, origin: "app", text: "Fictional reply", reply_to: quote,
    } }]);
  });

  it("requires a visible quote for a fresh reply, including after explicitly starting over", async () => {
    const composer = new SubmissionComposer("Reply", quote);
    await composer.attempt(app, async () => result("uncertain"), true, () => id);
    composer.startNew();
    expect(composer.getSnapshot().notice).toBe(NEW_SUBMISSION_WARNING);
    const send = vi.fn();
    expect(await composer.attempt(app, send, false)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    composer.edit("Reply", null);
    await composer.attempt(app, send, true, () => nextId);
    expect(send.mock.calls[0]![0].submission.reply_to).toBe(null);
  });

  it("makes quote changes a new draft and keeps them on delayed results", async () => {
    const composer = new SubmissionComposer("Reply", quote);
    const response = deferred();
    const sending = composer.attempt(app, () => response.promise, true, () => id);
    composer.edit("Reply", nextId);
    expect(composer.getSnapshot().notice).toBe(NEW_SUBMISSION_WARNING);
    response.resolve(result("accepted"));
    await sending;
    expect(composer.getSnapshot()).toMatchObject({ text: "Reply", replyTo: nextId, phase: "draft" });
  });

  it.each(["uncertain", "conflict"])("starting over after %s sends nothing and preserves fixed Search words", async outcome => {
    const composer = new SubmissionComposer("Same Search words", null, false);
    const send = vi.fn(async (_request: SubmissionRequest) => result(outcome));
    await composer.attempt(app, send, true, () => id);
    composer.dismissNotice();
    expect(canSubmitDraft(composer.getSnapshot(), app)).toBe(true);
    composer.startNew();
    expect(send).toHaveBeenCalledTimes(1);
    expect(composer.getSnapshot()).toMatchObject({ text: "Same Search words", phase: "draft", submission: null, notice: NEW_SUBMISSION_WARNING });
    const newSend = vi.fn(async (_request: SubmissionRequest) => result("accepted", nextId));
    await composer.attempt(app, newSend, true, () => nextId);
    expect(newSend.mock.calls[0]![0]).toMatchObject({ action: "submission-submit", submission: { id: nextId, text: "Same Search words" } });
  });

  it("releases the quoted submission when the inbox clears on acceptance", async () => {
    const composer = new SubmissionComposer("First reply", id);
    await composer.attempt(app, async () => result("accepted", nextId), true, () => nextId);
    expect(composer.getSnapshot()).toMatchObject({ phase: "accepted", submission: null, replyTo: null, text: "" });
  });

  it("requires a separate new-send click for an intentional identical Search repeat", async () => {
    const composer = new SubmissionComposer("Same Search words", null, false);
    const send = vi.fn(async (request: SubmissionRequest) => result("accepted", request.submission.id));
    await composer.attempt(app, send, true, () => id);
    expect(composer.getSnapshot()).toMatchObject({ phase: "accepted", submission: { id } });
    await composer.attempt(app, send, true, () => nextId);
    expect(send).toHaveBeenCalledTimes(1);
    expect(composer.getSnapshot().text).toBe("Same Search words");
    composer.startNew();
    expect(send).toHaveBeenCalledTimes(1);
    await composer.attempt(app, send, true, () => nextId);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls.map(([request]) => request.submission.id)).toEqual([id, nextId]);
  });

  it("accepts a missing-quote refusal only for a quoted app submission", async () => {
    const refusal = async () => ({ ...result("refused"), code: "quote-missing" });
    for (const context of [app, today]) {
      const draft = new SubmissionComposer("Question");
      await draft.attempt(context, refusal, true, () => id);
      expect(draft.getSnapshot().phase).toBe("uncertain");
      const check = vi.fn(async (_request: SubmissionRequest) => result("accepted"));
      await draft.attempt(context, check);
      expect(check.mock.calls[0]![0].action).toBe("submission-check");
    }
    const quoted = new SubmissionComposer("Question", quote);
    await quoted.attempt(app, refusal, true, () => id);
    expect(quoted.getSnapshot()).toMatchObject({ phase: "refused", replyTo: quote });
  });

  it("only a submit can authorize retry after a typed preflight refusal", async () => {
    const composer = new SubmissionComposer("Question");
    await composer.attempt(app, async () => result("refused"), true, () => id);
    expect(composer.getSnapshot().phase).toBe("refused");
    const send = vi.fn(async (_request: SubmissionRequest) => result("uncertain", nextId));
    await composer.attempt(app, send, true, () => nextId);
    expect(send.mock.calls[0]![0].action).toBe("submission-submit");
    await composer.attempt(app, async () => result("refused", nextId));
    expect(composer.getSnapshot().phase).toBe("uncertain");
    const check = vi.fn(async (_request: SubmissionRequest) => result("accepted", nextId));
    await composer.attempt(app, check);
    expect(check.mock.calls[0]![0].action).toBe("submission-check");
  });

  it.each([{}, { ok: true }, { error: "old server" }, result("accepted", nextId),
    { ...result("accepted"), observation_id: "bad" }, { ...result("accepted"), extra: true },
    { ...result("refused"), code: "unknown" }, { ...result("accepted"), version: 2 }, null,
  ])("treats an ambiguous result as uncertainty: %j", async raw => {
    const composer = new SubmissionComposer("Question");
    await composer.attempt(app, async () => raw, true, () => id);
    expect(composer.getSnapshot()).toMatchObject({ phase: "uncertain", text: "Question", submission: { id } });
    const check = vi.fn(async (_request: SubmissionRequest) => raw);
    await composer.attempt(app, check);
    expect(check.mock.calls[0]![0].action).toBe("submission-check");
  });

  it.each(["", "  ", "\u0000", "bad\u0000input", "\ud800", "\udfff", "x".repeat(16001)])("never starts an operation for invalid text (%#)", async text => {
    const composer = new SubmissionComposer(text);
    const send = vi.fn();
    const allocate = vi.fn(() => id);
    expect(canSubmitDraft(composer.getSnapshot(), app)).toBe(false);
    await composer.attempt(app, send, true, allocate);
    expect(send).not.toHaveBeenCalled();
    expect(allocate).not.toHaveBeenCalled();
    expect(composer.getSnapshot().submission).toBeNull();
  });

  it("uses the shared UTF-16 boundary fixtures before creating an operation", async () => {
    for (const fixture of fixtures.text_boundaries) {
      const text = fixture.unit.repeat(fixture.repeat) + fixture.suffix;
      const composer = new SubmissionComposer(text);
      expect(canSubmitDraft(composer.getSnapshot(), app), fixture.name).toBe(fixture.valid);
    }
  });

  it("rejects an invalid date before starting a dashboard submission", async () => {
    const composer = new SubmissionComposer("Question");
    const send = vi.fn();
    await composer.attempt({ origin: "dashboard", about: "Today, 2026-02-30" }, send);
    expect(send).not.toHaveBeenCalled();
  });
});
