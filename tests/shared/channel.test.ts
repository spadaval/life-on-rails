import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_CHARS, splitMessage, wrapInbound } from "../../src/shared/channel.js";

describe("splitMessage", () => {
  it("leaves a short message alone", () => {
    expect(splitMessage(" hello ")).toEqual(["hello"]);
  });
  it("cuts at a paragraph, and no part is over the limit", () => {
    const a = "a".repeat(3000);
    const b = "b".repeat(3000);
    expect(splitMessage(`${a}\n\n${b}`)).toEqual([a, b]);
    const parts = splitMessage("x".repeat(MAX_MESSAGE_CHARS * 2 + 5));
    expect(parts).toHaveLength(3);
    expect(parts.every((p) => p.length <= MAX_MESSAGE_CHARS)).toBe(true);
  });
});

describe("wrapInbound", () => {
  const base = { at: "2026-10-31 14:02", via: "WhatsApp", text: "yes", sent: [] };
  it("instructs lor message --whatsapp only when replying to WhatsApp", () => {
    const out = wrapInbound(base);
    expect(out).toContain("He is not reading this thread");
    expect(out).toContain("`lor message --whatsapp`");
    expect(out).toContain("only to reply to WhatsApp");
    expect(out).toContain("`lor message`");
    expect(out).toContain("`lor message history`");
    expect(out.endsWith("yes")).toBe(true);
  });
  it("keeps in-app and dashboard replies in LoR without sending to WhatsApp", () => {
    const app = wrapInbound({ ...base, via: "the app" });
    expect(app).toContain("He is not reading this thread");
    expect(app).toContain("only `lor message` reaches him in his LoR inbox");
    expect(app).toContain("do not send to WhatsApp unless he explicitly asks");
    expect(app).not.toContain("`lor message --whatsapp`");

    const dash = wrapInbound({ ...base, via: "the dashboard", about: "person: Priya" });
    expect(dash).toContain("He is looking at: person: Priya");
    expect(dash).not.toContain("`lor message --whatsapp`");
  });
  it("quotes the referenced message when replying in-app", () => {
    const out = wrapInbound({
      ...base,
      via: "the app",
      text: "book Thursday",
      replyTo: {
        id: "019b2600-0000-7000-8000-000000000001",
        at: "2026-10-31 09:00",
        direction: "out",
        thread: "lor:flag",
        intentId: "task-42",
        text: "Needs you: Dentist\nPick Thursday or Friday?",
      },
    });
    expect(out).toContain("In reply to message 019b2600-0000-7000-8000-000000000001 (2026-10-31 09:00, assistant (lor:flag), task task-42):");
    expect(out).toContain("> Needs you: Dentist\n> Pick Thursday or Friday?");
    expect(out.endsWith("book Thursday")).toBe(true);
  });
  it("carries what other runs sent, so a one-word reply means something", () => {
    const out = wrapInbound({ ...base, sent: [{ at: "09:12", from: "claude:abc", text: "Draft the notice?", intentId: "t-1" }] });
    expect(out).toContain("09:12, claude:abc (task t-1): Draft the notice?");
  });
  it("points at a voice note", () => {
    const out = wrapInbound({ ...base, text: "", file: { kind: "audio", path: "/x/a.ogg", voice: true } });
    expect(out).toContain("transcribe");
    expect(out).toContain("/x/a.ogg");
  });
});
