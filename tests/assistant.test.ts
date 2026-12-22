// UI and contract tests for the Assistant web client (lor-112k):
// fetch layer, contract state guards, priority/grouping, unread read-marking,
// safe origin/thread links, and rendered component markup.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FixedClockProvider } from "../src/components/clock.js";
import {
  ASSISTANT_ENDPOINT,
  type AssistantMessage,
  type Work,
  type WorkState,
  assistantTab,
  canAnswer,
  canApprove,
  canDefer,
  canDismiss,
  canReprioritize,
  fetchAssistant,
  latestUnreadMessageId,
  partitionWork,
  postAssistant,
  postAssistantSubmission,
  safeHref,
  sourceLinkLabel,
  threadHref,
} from "../src/components/assistantClient.js";
import { AssistantInbox } from "../src/components/AssistantInbox.js";
import { AssistantWorkCard } from "../src/components/AssistantWorkCard.js";

const NOW = "2026-12-16T15:00:00Z";

function makeWork(overrides: Partial<Work> = {}): Work {
  return {
    id: "w-1",
    title: "Follow up on flight reimbursement",
    state: "proposed",
    priority: "normal",
    why: "Found an open T3 thread asking whether the receipt was uploaded.",
    source_thread: "thread-src-12345678",
    source_link: "https://example.com/threads/123",
    project: "Travel",
    result: null,
    worker_thread: null,
    updated_at: "2026-12-16T14:30:00Z",
    version: 3,
    ...overrides,
  };
}

function makeMessage(overrides: Partial<AssistantMessage> = {}): AssistantMessage {
  return {
    id: "m-1",
    t: "2026-12-16T14:00:00Z",
    direction: "out",
    text: "Morning brief is ready.",
    thread: null,
    read: true,
    ...overrides,
  };
}

function renderWithClock(node: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(createElement(FixedClockProvider, { value: NOW }, node));
}

describe("assistant contract state rules", () => {
  const states: WorkState[] = ["proposed", "ready", "running", "needs_you", "later", "done", "dismissed"];

  it("enforces approve only on proposed and later", () => {
    expect(states.filter(canApprove)).toEqual(["proposed", "later"]);
  });

  it("enforces later only on proposed, ready and needs_you", () => {
    expect(states.filter(canDefer)).toEqual(["proposed", "ready", "needs_you"]);
  });

  it("enforces dismiss only on proposed, ready, needs_you and later", () => {
    expect(states.filter(canDismiss)).toEqual(["proposed", "ready", "needs_you", "later"]);
  });

  it("enforces priority on open work excluding running", () => {
    expect(states.filter(canReprioritize)).toEqual(["proposed", "ready", "needs_you", "later"]);
  });

  it("enforces answer only on needs_you", () => {
    expect(states.filter(canAnswer)).toEqual(["needs_you"]);
  });
});

describe("assistant queue partitioning and priority order", () => {
  it("separates owner actions, proposals, runnable/running, later and closed by priority", () => {
    const items: Work[] = [
      makeWork({ id: "p-low", state: "proposed", priority: "low" }),
      makeWork({ id: "p-high", state: "proposed", priority: "high" }),
      makeWork({ id: "r-ready-high", state: "ready", priority: "high" }),
      makeWork({ id: "r-running-low", state: "running", priority: "low" }),
      makeWork({ id: "r-ready-low", state: "ready", priority: "low" }),
      makeWork({ id: "n-norm", state: "needs_you", priority: "normal" }),
      makeWork({ id: "n-high", state: "needs_you", priority: "high" }),
      makeWork({ id: "l-1", state: "later", priority: "normal" }),
      makeWork({ id: "d-old", state: "done", updated_at: "2026-12-15T10:00:00Z" }),
      makeWork({ id: "d-new", state: "dismissed", updated_at: "2026-12-16T10:00:00Z" }),
    ];

    const p = partitionWork(items);
    expect(p.needsYou.map((w) => w.id)).toEqual(["n-high", "n-norm"]);
    expect(p.proposed.map((w) => w.id)).toEqual(["p-high", "p-low"]);
    // Running sits ahead of ready; ready items sort by priority.
    expect(p.runnable.map((w) => w.id)).toEqual(["r-running-low", "r-ready-high", "r-ready-low"]);
    expect(p.later.map((w) => w.id)).toEqual(["l-1"]);
    expect(p.closed.map((w) => w.id)).toEqual(["d-new", "d-old"]);
    expect(p.counts).toEqual({
      needsYou: 2,
      proposed: 2,
      running: 1,
      ready: 2,
      runnable: 3,
      later: 1,
      done: 1,
      dismissed: 1,
      closed: 2,
      open: 8,
      active: 7,
    });
  });
});

describe("assistant unread target & link helpers", () => {
  it("picks the latest unread assistant message id when messages are oldest first", () => {
    const msgs = [
      makeMessage({ id: "m1", direction: "out", read: true }),
      makeMessage({ id: "m2", direction: "out", read: false }),
      makeMessage({ id: "m3", direction: "out", read: false }),
      makeMessage({ id: "m4", direction: "in", read: true }),
    ];
    expect(latestUnreadMessageId(msgs, 2)).toBe("m3");
    expect(latestUnreadMessageId([makeMessage({ id: "m1", read: true })], 0)).toBeNull();
  });

  it("allows only safe href schemes and normalizes T3 thread links", () => {
    expect(safeHref("https://example.com/a")).toEqual({ href: "https://example.com/a", external: true });
    expect(safeHref("t3-thread://v1/abc")).toEqual({ href: "t3-thread://v1/abc", external: false });
    expect(safeHref("/goals?id=1")).toEqual({ href: "/goals?id=1", external: false });
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(threadHref("dd41cf15-b0b5")).toEqual({ href: "t3-thread://v1/dd41cf15-b0b5", external: false });
    expect(sourceLinkLabel("https://www.github.com/org/repo")).toBe("github.com");
  });
});

describe("assistant fetch client", () => {
  it("loads snapshot from GET /device/assistant", async () => {
    const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(url).toBe(ASSISTANT_ENDPOINT);
      expect(init?.method).toBe("GET");
      return new Response(
        JSON.stringify({
          work: [makeWork()],
          messages: [makeMessage({ read: false })],
          unread: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const snap = await fetchAssistant(mockFetch);
    expect(snap.work).toHaveLength(1);
    expect(snap.messages).toHaveLength(1);
    expect(snap.unread).toBe(1);
  });

  it("posts contract payloads to POST /device/assistant and surfaces server error messages", async () => {
    const calls: unknown[] = [];
    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(url).toBe(ASSISTANT_ENDPOINT);
      expect(init?.method).toBe("POST");
      calls.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    await postAssistant({ action: "approve", id: "w-1", version: 2 }, okFetch);
    await postAssistant({ action: "priority", id: "w-1", version: 3, priority: "high" }, okFetch);
    await postAssistant({ action: "answer", id: "w-2", version: 4, text: "Go ahead" }, okFetch);
    await postAssistant({ action: "send", text: "Thanks", reply_to: "m-9" }, okFetch);
    await postAssistant({ action: "read", id: "m-9" }, okFetch);

    expect(calls).toEqual([
      { action: "approve", id: "w-1", version: 2 },
      { action: "priority", id: "w-1", version: 3, priority: "high" },
      { action: "answer", id: "w-2", version: 4, text: "Go ahead" },
      { action: "send", text: "Thanks", reply_to: "m-9" },
      { action: "read", id: "m-9" },
    ]);

    const errFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "Work item changed; reload and retry." } }), {
        status: 409,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    await expect(postAssistant({ action: "dismiss", id: "w-1", version: 1 }, errFetch)).rejects.toThrow(
      "Work item changed; reload and retry.",
    );
  });

  it("rejects repeated fields before a reply can acknowledge a message or authorize a retry", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const request = { version: 1 as const, action: "submission-submit" as const,
      submission: { id, origin: "app" as const, text: "Fictional question", reply_to: null } };
    for (const [status, body] of [
      [200, '{"version":1,"outcome":"uncertain","outcome":"accepted","observation_id":"' + id + '","submission_id":"' + id + '"}'],
      [409, '{"version":1,"outcome":"conflict","\\u006futcome":"refused","phase":"preflight","code":"assistant-unavailable","submission_id":"' + id + '"}'],
    ] as const) {
      expect(await postAssistantSubmission(request, async () => new Response(body, { status }))).toBeNull();
    }
  });

  it("keeps submission HTTP results separate from legacy and work success", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const request = { version: 1 as const, action: "submission-submit" as const,
      submission: { id, origin: "app" as const, text: "Fictional question", reply_to: null } };
    const accepted = { version: 1, submission_id: id, outcome: "accepted", observation_id: id };
    const refused = { version: 1, submission_id: id, outcome: "refused", phase: "preflight", code: "assistant-unavailable" };
    const conflict = { version: 1, submission_id: id, outcome: "conflict" };
    const uncertain = { version: 1, submission_id: id, outcome: "uncertain" };
    for (const [status, body, expected] of [
      [200, accepted, accepted], [202, uncertain, uncertain],
      [409, refused, refused], [409, conflict, conflict],
      [200, { ok: true }, null], [409, { error: "unavailable" }, null],
      [503, refused, null], [409, accepted, null], [200, refused, null],
      [200, { ...accepted, diagnostic: "extra" }, null],
    ] as const) {
      const stub = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        expect(JSON.parse(String(init?.body))).toEqual(request);
        return new Response(JSON.stringify(body), { status });
      });
      expect(await postAssistantSubmission(request, stub as typeof fetch)).toEqual(expected);
      expect(stub).toHaveBeenCalledTimes(1);
    }
  });
});

describe("AssistantWorkCard markup", () => {
  const noop = async () => true;

  it("distinguishes proposed (not runnable) from ready, running, needs_you, later, and done", () => {
    const proposedHtml = renderWithClock(
      createElement(AssistantWorkCard, { work: makeWork({ state: "proposed" }), busy: false, onAction: noop }),
    );
    expect(proposedHtml).toContain("Awaiting approval");
    expect(proposedHtml).toContain("Approve");
    expect(proposedHtml).toContain("Later");
    expect(proposedHtml).toContain("Dismiss");
    expect(proposedHtml).toContain("Priority for Follow up on flight reimbursement");
    expect(proposedHtml).toContain("example.com");
    expect(proposedHtml).not.toContain(">Answer<");

    const v2LinkHtml = renderWithClock(
      createElement(AssistantWorkCard, {
        work: makeWork({
          state: "proposed",
          source_thread: "abc12345-6789",
          source_link: "t3-thread://v2/abc12345-6789",
        }),
        busy: false,
        onAction: noop,
      }),
    );
    expect(v2LinkHtml).toContain("t3-thread://v2/abc12345-6789");
    expect(v2LinkHtml).not.toContain("Source thread");

    const needsYouHtml = renderWithClock(
      createElement(AssistantWorkCard, {
        work: makeWork({ state: "needs_you", result: "Which card should I charge?" }),
        busy: false,
        highlighted: true,
        onAction: noop,
      }),
    );
    expect(needsYouHtml).toContain("Needs your answer");
    expect(needsYouHtml).toContain("Which card should I charge?");
    expect(needsYouHtml).toContain("Answer &amp; queue");
    expect(needsYouHtml).not.toContain(">Approve<");

    const readyHtml = renderWithClock(
      createElement(AssistantWorkCard, { work: makeWork({ state: "ready" }), busy: false, onAction: noop }),
    );
    expect(readyHtml).toContain("Ready to run");
    expect(readyHtml).toContain("Later");
    expect(readyHtml).toContain("Dismiss");
    expect(readyHtml).not.toContain(">Approve<");
    expect(readyHtml).not.toContain(">Answer<");

    const runningHtml = renderWithClock(
      createElement(AssistantWorkCard, {
        work: makeWork({ state: "running", worker_thread: "wk-99887766" }),
        busy: false,
        onAction: noop,
      }),
    );
    expect(runningHtml).toContain("Running in T3");
    expect(runningHtml).toContain("t3-thread://v1/wk-99887766");
    expect(runningHtml).not.toContain(">Approve<");
    expect(runningHtml).not.toContain(">Later<");
    expect(runningHtml).not.toContain(">Dismiss<");
    expect(runningHtml).not.toContain("Priority for ");

    const laterHtml = renderWithClock(
      createElement(AssistantWorkCard, { work: makeWork({ state: "later" }), busy: false, onAction: noop }),
    );
    expect(laterHtml).toContain(">Approve</button>");
    expect(laterHtml).toContain(">Dismiss</button>");
    expect(laterHtml).not.toContain(">Later</button>");

    const doneHtml = renderWithClock(
      createElement(AssistantWorkCard, {
        work: makeWork({ state: "done", result: "Submitted claim #4821." }),
        busy: false,
        onAction: noop,
      }),
    );
    expect(doneHtml).toContain("Submitted claim #4821.");
    expect(doneHtml).not.toContain(">Approve<");
    expect(doneHtml).not.toContain(">Dismiss<");
  });
});

describe("Assistant destinations", () => {
  it("opens personal messages by default and preserves explicit switches and legacy links", () => {
    expect(assistantTab({})).toBe("inbox");
    expect(assistantTab({ reply: "m1" })).toBe("inbox");
    expect(assistantTab({ view: "active" })).toBe("queue");
    expect(assistantTab({ item: "w1" })).toBe("queue");
    expect(assistantTab({ tab: "queue", reply: "m1" })).toBe("queue");
    expect(assistantTab({ tab: "inbox", view: "later", item: "w1" })).toBe("inbox");
  });
});

describe("AssistantInbox markup & dashboard copy", () => {
  it("keeps a missing reply distinct from sending a new question", () => {
    const html = renderWithClock(createElement(AssistantInbox, {
      messages: [], unread: 0, busy: false, viewed: true, initialReplyTo: "missing",
      onAccepted: () => {}, onMarkRead: async () => {},
    }));
    expect(html).toContain("no longer in the inbox");
    expect(html).toContain(">Remove quote</button>");
    expect(html).toContain("Send reply");
  });

  it("renders messages oldest first with unread state, reply target, and primary-vs-backup copy", () => {
    const html = renderWithClock(
      createElement(AssistantInbox, {
        messages: [
          makeMessage({ id: "m1", direction: "out", text: "First update", read: true, t: "2026-12-16T09:00:00Z" }),
          makeMessage({ id: "m2", direction: "in", text: "Got it", read: true, t: "2026-12-16T09:05:00Z" }),
          makeMessage({
            id: "m3",
            direction: "out",
            text: "Ready for review",
            read: false,
            thread: "th-55443322",
            t: "2026-12-16T14:55:00Z",
          }),
        ],
        unread: 1,
        busy: false,
        viewed: true,
        initialReplyTo: "m3",
        timezone: "UTC",
        onAccepted: () => {},
        onMarkRead: async () => {},
      }),
    );
    expect(html.indexOf("First update")).toBeLessThan(html.indexOf("Got it"));
    expect(html.indexOf("Got it")).toBeLessThan(html.indexOf("Ready for review"));
    expect(html).toContain("1 unread");
    expect(html).toContain("Mark read");
    expect(html).toContain("Replying to Assistant:");
    expect(html).toContain("Send reply");
    expect(html).toContain("t3-thread://v1/th-55443322");
    expect(html).toContain("Replies stay in LoR.");
  });

  it("removes legacy WhatsApp-primary reply copy from Today", () => {
    const todaySrc = readFileSync(path.resolve(import.meta.dirname, "../src/routes/index.tsx"), "utf8");
    expect(todaySrc).not.toContain("The answer will come to WhatsApp");
  });
});
