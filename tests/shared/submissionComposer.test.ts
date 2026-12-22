import { describe, expect, it, vi } from "vitest";
import { SubmissionComposer, UNCONFIRMED, canSubmitDraft } from "../../src/shared/submissionComposer.js";
import type { SubmissionRequest } from "../../src/shared/assistantSubmission.js";
import fixtures from "../../android/fixtures/assistant-submission-v1.json";

const quote = "10000000-0000-8000-8000-000000000003";
const app = { origin: "app" as const };
const today = { origin: "dashboard" as const, about: "Today, 2026-12-22" };
const answer = (outcome: string, extra = {}) => async (r: SubmissionRequest): Promise<unknown> =>
  ({ version: 1, submission_id: r.submission.id, outcome, ...(outcome === "accepted" ? { observation_id: quote } : {}), ...extra });
const lost = async () => { throw new Error("lost reply"); };

describe("writing to the assistant", () => {
  it("clears the draft once LoR has it, and sends the same words again as a new message", async () => {
    const c = new SubmissionComposer("  Paper moon  ", quote);
    const send = vi.fn(answer("accepted"));
    expect(await c.attempt(app, send)).toBe(true);
    expect(c.getSnapshot()).toMatchObject({ text: "", replyTo: null, submission: null, phase: "draft" });
    c.edit("Paper moon");
    await c.attempt(app, send);
    const [a, b] = send.mock.calls.map(([r]) => r.submission);
    expect(a).toMatchObject({ text: "Paper moon", reply_to: quote });
    expect(b!.id).not.toBe(a!.id);
  });

  it.each([["a lost reply", lost], ["uncertainty", answer("uncertain")], ["an unreadable reply", async () => ({ ok: true })]])(
    "after %s, Send repeats exactly the same message, even past midnight and without its quote", async (_name, first) => {
      const c = new SubmissionComposer("Paper moon");
      const send = vi.fn<(r: SubmissionRequest) => Promise<unknown>>(first);
      expect(await c.attempt(today, send)).toBe(false);
      expect(c.getSnapshot()).toMatchObject({ text: "Paper moon", phase: "draft", notice: UNCONFIRMED });
      c.dismissNotice();
      send.mockImplementation(answer("accepted"));
      expect(await c.attempt({ ...today, about: "Today, 2026-12-23" }, send, false)).toBe(true);
      expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
    });

  it("gives edited words or another quote a new id", async () => {
    for (const edit of [(c: SubmissionComposer) => c.edit("Other"), (c: SubmissionComposer) => c.edit("Paper moon", quote),
      (c: SubmissionComposer) => { c.edit(""); c.edit("Paper moon"); }]) {
      const c = new SubmissionComposer("Paper moon");
      const send = vi.fn(lost as (r: SubmissionRequest) => Promise<unknown>);
      await c.attempt(app, send);
      edit(c);
      expect(c.getSnapshot().notice).toBeNull();
      await c.attempt(app, send);
      expect(send.mock.calls[1]![0].submission.id).not.toBe(send.mock.calls[0]![0].submission.id);
    }
  });

  it("ignores a second click while sending, and an answer about words since changed", async () => {
    const c = new SubmissionComposer("Paper moon");
    let finish!: () => void;
    const gate = new Promise<void>((r) => { finish = r; });
    const send = vi.fn(async (r: SubmissionRequest) => { await gate; return answer("accepted")(r); });
    const first = c.attempt(app, send);
    expect(await c.attempt(app, send)).toBe(false);
    c.edit("New words");
    finish();
    expect(await first).toBe(false);
    expect(send).toHaveBeenCalledOnce();
    expect(c.getSnapshot()).toMatchObject({ text: "New words", phase: "draft", notice: null });
  });

  it("says why nothing was sent, keeps the words, and starts afresh", async () => {
    for (const [reply, words] of [
      [answer("refused", { phase: "preflight", code: "assistant-unavailable" }), "unavailable"],
      [answer("refused", { phase: "preflight", code: "quote-missing" }), "gone"], [answer("conflict"), "Not sent"]] as const) {
      const c = new SubmissionComposer("Paper moon");
      await c.attempt(app, reply);
      expect(c.getSnapshot()).toMatchObject({ text: "Paper moon", submission: null });
      expect(c.getSnapshot().notice).toContain(words);
    }
  });

  it("needs a visible quote and valid text for a first send", () => {
    const can = (text: string, quoteAvailable = true) => canSubmitDraft(new SubmissionComposer(text, quote).getSnapshot(), app, quoteAvailable);
    expect(can("Reply")).toBe(true);
    expect(can("Reply", false)).toBe(false);
    for (const { unit, repeat, suffix, valid } of fixtures.text_boundaries) expect(can(unit.repeat(repeat) + suffix)).toBe(valid);
    expect(canSubmitDraft(new SubmissionComposer("x").getSnapshot(), { ...today, about: "Today, 2026-02-29" })).toBe(false);
  });

  it("leaves Search's button at Sent", async () => {
    const c = new SubmissionComposer("Paper moon", null, false);
    await c.attempt(app, answer("accepted"));
    expect(c.getSnapshot()).toMatchObject({ text: "Paper moon", phase: "accepted" });
    expect(canSubmitDraft(c.getSnapshot(), app)).toBe(false);
  });
});
