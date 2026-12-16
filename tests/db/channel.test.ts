import { beforeEach, expect, it, vi } from "vitest";
import { sql } from "../../src/db/client.js";

vi.mock("../../src/server/env.js", async (original) => {
  const real = await original<typeof import("../../src/server/env.js")>();
  return { ...real, env: { ...real.env, LOR_CHANNEL_KEY: "key", LOR_CHANNEL_THREAD: "main-thread", LOR_CHANNEL_DIR: "/tmp/lor-channel-test" } };
});

const { env } = await import("../../src/server/env.js");
const { withClock } = await import("../../src/server/clock.js");
const {
  askFromDashboard, markInboxRead, messageHistory, pendingFlags, pollOnce, postInbox, readInbox, replyInbox, sendFlags, sendMessage,
} = await import("../../src/server/channel/channel.js");
const { createIntent, flagTask, needsOwner } = await import("../../src/server/intents.js");
const { handleApi } = await import("../../src/server/api/v1.js");
import { BadInput, NotFound, Refused } from "../../src/server/errors.js";
import type { ChannelPort, InboundMessage, Outbound } from "../../src/server/channel/client.js";
import { dbDescribe } from "./helpers.js";

function text(id: string, body: string, ts = 1_793_000_000): InboundMessage {
  return { from: "user:1", id, timestamp: String(ts), type: "text", text: { body } };
}

function fake() {
  const sent: { to: string; m: Outbound }[] = [];
  const handed: string[] = [];
  const offsets: number[] = [];
  let queue: { messages: InboundMessage[]; nextOffset: number } | null = null;
  const port: ChannelPort = {
    updates: async (offset) => {
      offsets.push(offset);
      const q = queue;
      queue = null;
      return q;
    },
    send: async (to, m) => {
      sent.push({ to, m });
      return `wamid.out${sent.length}`;
    },
    markRead: async () => {},
    upload: async () => "media-1",
    download: async () => new Uint8Array([1, 2, 3]),
  };
  return { port, sent, handed, offsets, handoff: async (t: string) => void handed.push(t), arrive: (messages: InboundMessage[], nextOffset: number) => { queue = { messages, nextOffset }; } };
}

dbDescribe("the channel", () => {
  beforeEach(async () => {
    env.LOR_CHANNEL_KEY = "key";
    env.LOR_CHANNEL_THREAD = "main-thread";
    await sql`DELETE FROM sync_cursor WHERE name LIKE 'channel_%'`;
  });

  it("hands a message to the thread once, even when the same position is read again", async () => {
    const f = fake();
    f.arrive([text("wamid.1", "remember the dentist")], 5);
    expect(await pollOnce(sql, f.port, f.handoff)).toBe(1);
    expect(f.handed[0]).toContain("remember the dentist");
    expect(f.handed[0]).toContain("He is not reading this thread");
    expect(f.handed[0]).toContain("`lor message --whatsapp`");
    expect(f.handed[0]).toContain("only to reply to WhatsApp");

    f.arrive([text("wamid.1", "remember the dentist")], 5);
    expect(await pollOnce(sql, f.port, f.handoff)).toBe(0);
    expect(f.handed).toHaveLength(1);
    expect(f.offsets).toEqual([0, 5]);
  });

  it("keeps the position when the handover fails, so nothing is lost", async () => {
    const f = fake();
    f.arrive([text("wamid.1", "hello")], 9);
    await expect(pollOnce(sql, f.port, async () => { throw new Error("t3 down"); })).rejects.toThrow("t3 down");
    f.arrive([text("wamid.1", "hello")], 9);
    expect(await pollOnce(sql, f.port, f.handoff)).toBe(1);
    expect(f.offsets).toEqual([0, 0]);
  });

  it("cannot send until he has messaged, and then uses his latest id", async () => {
    const f = fake();
    await expect(sendMessage(sql, f.port, { text: "hi", thread: "t" })).rejects.toThrow("message it once");
    f.arrive([text("wamid.1", "hi")], 1);
    await pollOnce(sql, f.port, f.handoff);
    f.arrive([{ ...text("wamid.2", "new phone"), from: "user:2" }], 2);
    await pollOnce(sql, f.port, f.handoff);
    await sendMessage(sql, f.port, { text: "hello", thread: "t" });
    expect(f.sent[0]!.to).toBe("user:2");
  });

  it("tells the thread what other runs sent since his last message, and only those", async () => {
    const f = fake();
    f.arrive([text("wamid.1", "hi", Math.floor(Date.now() / 1000) - 60)], 1);
    await pollOnce(sql, f.port, f.handoff);
    await sendMessage(sql, f.port, { text: "Draft the notice?", thread: "claude:mail-run" });
    await sendMessage(sql, f.port, { text: "looking now", thread: "main-thread" });
    f.arrive([text("wamid.2", "yes", Math.floor(Date.now() / 1000) + 1)], 2);
    await pollOnce(sql, f.port, f.handoff);
    expect(f.handed[1]).toContain("claude:mail-run: Draft the notice?");
    expect(f.handed[1]).not.toContain("looking now");
    f.arrive([text("wamid.3", "and?", Math.floor(Date.now() / 1000) + 2)], 3);
    await pollOnce(sql, f.port, f.handoff);
    expect(f.handed[2]).not.toContain("Draft the notice?");
  });

  it("posts a flag to the in-app inbox once without WhatsApp, and again when flagged with a new reason", async () => {
    env.LOR_CHANNEL_KEY = "";
    const task = await createIntent(sql, { type: "task", title: "Sign the lease" }, { via: "agent", sourceRef: "t" });
    await flagTask(sql, task.id, "Due Monday");
    expect(await sendFlags(sql)).toEqual({ sent: 1 });
    expect(await pendingFlags(sql)).toEqual([]);
    const inbox1 = await readInbox(sql);
    expect(inbox1.unread).toBe(1);
    expect(inbox1.messages).toMatchObject([
      { direction: "out", text: "Needs you: Sign the lease\nDue Monday", thread: "lor:flag", read: false },
    ]);
    await flagTask(sql, task.id, "Due tomorrow");
    expect(await sendFlags(sql)).toEqual({ sent: 1 });
    const inbox2 = await readInbox(sql);
    expect(inbox2.unread).toBe(2);
    expect(inbox2.messages.map((m) => m.text)).toEqual([
      "Needs you: Sign the lease\nDue Monday",
      "Needs you: Sign the lease\nDue tomorrow",
    ]);
  });

  // The morning brief is one message that already asks for its decisions (lor-i6wd): flagging
  // one must put it under Needs you without a second "Needs you: ..." message from lor:flag.
  it("a quiet flag shows under Needs you and is never sent, through the API as the brief writes it", async () => {
    const f = fake();
    f.arrive([text("wamid.1", "hi")], 1);
    await pollOnce(sql, f.port, f.handoff);
    const post = (path: string, body: unknown) =>
      handleApi(new Request(`http://127.0.0.1:3847/api/v1${path}`, {
        method: "POST", headers: { authorization: "Bearer test-agent-token-000", "content-type": "application/json" }, body: JSON.stringify(body),
      }));

    const existing = await createIntent(sql, { type: "task", title: "Renew the lease" }, { via: "agent", sourceRef: "t" });
    expect((await post(`/intents/${existing.id}/flag`, { note: "Renew or move out?", quiet: true, thread: "brief-1" })).status).toBe(200);
    const made = (await (await post("/intents", { type: "task", title: "Pick a dentist", flag: "Two options in the brief", quiet: true, thread: "brief-1" })).json()) as { id: string };
    await postInbox(sql, { text: "Sign the form. Two decisions: the lease, and a dentist.", thread: "brief-1" });

    expect((await needsOwner(sql)).map((n) => [n.title, n.flag_note])).toEqual([["Renew the lease", "Renew or move out?"], ["Pick a dentist", "Two options in the brief"]]);
    expect(await pendingFlags(sql)).toEqual([]);
    expect(await sendFlags(sql)).toEqual({ sent: 0 });
    expect(f.sent).toEqual([]);
    const sent = await sql<{ thread: string }[]>`SELECT payload->>'thread' AS thread FROM observation WHERE kind = 'channel' AND payload->>'direction' = 'out'`;
    expect(sent.map((r) => r.thread)).toEqual(["brief-1"]);

    // The same task flagged later with no --quiet is news, and goes to the in-app inbox once (never WhatsApp).
    await flagTask(sql, made.id, "The first one closes Friday");
    expect(await sendFlags(sql)).toEqual({ sent: 1 });
    expect(await sendFlags(sql)).toEqual({ sent: 0 });
    expect(f.sent).toEqual([]);
    // --quiet with nothing to flag is a mistake, not a silent no-op.
    expect((await post("/intents", { type: "task", title: "x", quiet: true, thread: "brief-1" })).status).toBe(400);
  });

  it("finds earlier messages by date, words, and around a hit", async () => {
    const f = fake();
    const base = Math.floor(Date.now() / 1000) - 1000;
    f.arrive([text("wamid.1", "the hawthorne notice", base), text("wamid.2", "something else", base + 1), text("wamid.3", "third", base + 2)], 3);
    await pollOnce(sql, f.port, f.handoff);
    const hits = await messageHistory(sql, { search: "hawthorne" });
    expect(hits.map((m) => m.text)).toEqual(["the hawthorne notice"]);
    expect((await messageHistory(sql, { limit: 2 })).map((m) => m.text)).toEqual(["something else", "third"]);
    expect((await messageHistory(sql, { around: hits[0]!.id, limit: 2 })).map((m) => m.text)).toEqual(["the hawthorne notice", "something else"]);
  });

  it("takes a question from the dashboard into the same conversation without WhatsApp", async () => {
    env.LOR_CHANNEL_KEY = "";
    const f = fake();
    await askFromDashboard(sql, f.handoff, "Who is this?", "person: Priya");
    expect(f.handed[0]).toContain("via the dashboard");
    expect(f.handed[0]).toContain("He is looking at: person: Priya");
    expect(f.handed[0]).not.toContain("`lor message --whatsapp`");
    expect((await messageHistory(sql, {})).map((m) => m.direction)).toEqual(["in"]);
  });

  it("posts to the in-app inbox without WhatsApp and rejects attachments without silent sends", async () => {
    env.LOR_CHANNEL_KEY = "";
    await expect(postInbox(sql, { text: "see attached", thread: "brief-1", attach: "/tmp/lease.pdf" })).rejects.toThrow(BadInput);
    expect((await readInbox(sql)).messages).toEqual([]);

    const posted = await postInbox(sql, { text: "Morning brief is ready.", thread: "brief-1" });
    expect(posted.parts).toBe(1);
    const inbox = await readInbox(sql);
    expect(inbox.unread).toBe(1);
    expect(inbox.messages).toHaveLength(1);
    expect(inbox.messages[0]).toEqual({
      id: posted.id,
      t: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      direction: "out",
      text: "Morning brief is ready.",
      thread: "brief-1",
      read: false,
    });
  });

  it("reads inbox oldest-first without flooding legacy WhatsApp messages as unread", async () => {
    const f = fake();
    const t0 = new Date("2026-12-15T10:00:00.000Z");
    const t1 = new Date("2026-12-15T10:01:00.000Z");
    const t2 = new Date("2026-12-15T10:02:00.000Z");
    const t3 = new Date("2026-12-15T10:03:00.000Z");

    // Legacy WhatsApp history before any in-app read marker exists.
    f.arrive([text("wamid.legacy", "old whatsapp question", Math.floor(t0.getTime() / 1000))], 1);
    await pollOnce(sql, f.port, f.handoff);
    await withClock(t1, () => sendMessage(sql, f.port, { text: "old whatsapp answer", thread: "main-thread" }));

    const beforeApp = await readInbox(sql);
    expect(beforeApp.unread).toBe(0);
    expect(beforeApp.messages.map((m) => [m.direction, m.text, m.read])).toEqual([
      ["in", "old whatsapp question", true],
      ["out", "old whatsapp answer", true],
    ]);

    // New in-app messages arrive with WhatsApp off.
    env.LOR_CHANNEL_KEY = "";
    const m1 = await withClock(t2, () => postInbox(sql, { text: "first in-app", thread: "worker-1" }));
    const m2 = await withClock(t3, () => postInbox(sql, { text: "second in-app", thread: "worker-2" }));

    const afterApp = await readInbox(sql);
    expect(afterApp.unread).toBe(2);
    expect(afterApp.messages.map((m) => [m.id, m.text, m.read])).toEqual([
      [beforeApp.messages[0]!.id, "old whatsapp question", true],
      [beforeApp.messages[1]!.id, "old whatsapp answer", true],
      [m1.id, "first in-app", false],
      [m2.id, "second in-app", false],
    ]);
  });

  it("retains unread messages even when newer replies fill the history window", async () => {
    const older = await postInbox(sql, { text: "Earlier alert", thread: "worker" });
    await replyInbox(sql, "Another question", null, async () => {});
    const inbox = await readInbox(sql, { limit: 1 });
    expect(inbox.unread).toBe(1);
    expect(inbox.messages.map(m => m.text)).toEqual(["Earlier alert", "Another question"]);
    await markInboxRead(sql, older.id);
    expect((await readInbox(sql, { limit: 1 })).messages).toHaveLength(1);
  });

  it("advances the inbox read marker durably and monotonically in sync_cursor", async () => {
    env.LOR_CHANNEL_KEY = "";
    const fixed = new Date("2026-12-15T12:00:00.000Z");
    // Even with identical t_start, sequential posts preserve monotonic order via (t_start, ingested_at, id).
    const m1 = await withClock(fixed, () => postInbox(sql, { text: "one", thread: "t1" }));
    const m2 = await withClock(fixed, () => postInbox(sql, { text: "two", thread: "t2" }));
    const m3 = await withClock(fixed, () => postInbox(sql, { text: "three", thread: "t3" }));

    await expect(markInboxRead(sql, "not-a-uuid")).rejects.toThrow(BadInput);
    await expect(markInboxRead(sql, "00000000-0000-7000-8000-000000000000")).rejects.toThrow(NotFound);

    await markInboxRead(sql, m2.id);
    let inbox = await readInbox(sql);
    expect(inbox.unread).toBe(1);
    expect(inbox.messages.map((m) => [m.text, m.read])).toEqual([
      ["one", true],
      ["two", true],
      ["three", false],
    ]);

    // Marking an older message does not move the cursor backward.
    await markInboxRead(sql, m1.id);
    inbox = await readInbox(sql);
    expect(inbox.unread).toBe(1);
    expect(inbox.messages.map((m) => [m.text, m.read])).toEqual([
      ["one", true],
      ["two", true],
      ["three", false],
    ]);

    await markInboxRead(sql, m3.id);
    inbox = await readInbox(sql);
    expect(inbox.unread).toBe(0);
    expect(inbox.messages.every((m) => m.read)).toBe(true);

    const [row] = await sql<{ token: string | null }[]>`SELECT token FROM sync_cursor WHERE name = 'channel_inbox_read'`;
    expect(row?.token).toBe(m3.id);
  });

  it("replies in-app without WhatsApp key, carrying referenced message context to the thread", async () => {
    env.LOR_CHANNEL_KEY = "";
    const f = fake();
    const task = await createIntent(sql, { type: "task", title: "Book dentist" }, { via: "agent", sourceRef: "t" });
    const flag = await postInbox(sql, { text: "Needs you: Book dentist\nThursday 2pm or Friday 10am?", thread: "lor:flag", intentId: task.id });

    const reply = await replyInbox(sql, "Thursday 2pm works.", flag.id, f.handoff);
    expect(f.handed).toHaveLength(1);
    expect(f.handed[0]).toContain("via the app");
    expect(f.handed[0]).toContain(`In reply to message ${flag.id}`);
    expect(f.handed[0]).toContain(`task ${task.id}`);
    expect(f.handed[0]).toContain("> Needs you: Book dentist\n> Thursday 2pm or Friday 10am?");
    expect(f.handed[0]).toContain("Thursday 2pm works.");
    expect(f.handed[0]).not.toContain("`lor message --whatsapp`");

    const inbox = await readInbox(sql);
    expect(inbox.messages.at(-1)).toMatchObject({
      id: reply.id,
      direction: "in",
      text: "Thursday 2pm works.",
      thread: null,
      read: true,
    });

    await expect(replyInbox(sql, "hi", "00000000-0000-7000-8000-000000000000", f.handoff)).rejects.toThrow(NotFound);
    await expect(replyInbox(sql, "hi", "bad-id", f.handoff)).rejects.toThrow(BadInput);
    await expect(replyInbox(sql, "   ", undefined, f.handoff)).rejects.toThrow(BadInput);

    env.LOR_CHANNEL_THREAD = "";
    await expect(replyInbox(sql, "hello")).rejects.toThrow(Refused);
  });
});
