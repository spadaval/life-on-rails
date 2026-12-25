// Follow-up cards through /api/v1/cards, as T3's sidebar and `lor card` use them. Both retry, so most of
// this is about a repeat: it must not make a second card, lose a reply, or settle a card twice.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import type { Card } from "../../src/server/cards.js";
import { cardsToken, loadCardsToken } from "../../src/server/cardsToken.js";
import { dbDescribe } from "./helpers.js";

const AGENT = "test-agent-token-000";
const call = (method: string, at: string, body?: unknown, token: string | null = AGENT) =>
  handleApi(new Request(`http://127.0.0.1:3847/api/v1${at}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
interface Reply { card: Card; cards: Card[]; created: boolean; error: { code: string } }
const ask = async (method: string, at: string, body?: unknown, token?: string) => {
  const res = await call(method, at, body, token);
  return { status: res.status, ...((await res.json()) as Reply) };
};

const base = { kind: "decide", subject: "Ship it?", body: "Two options.\n", project: { name: "Astromech" } };
const add = async (more: object = {}) => (await ask("POST", "/cards", { ...base, ...more })).card;
const A = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const B = "6fa459ea-ee8a-4ca4-894e-db77e160355e";

dbDescribe("follow-up cards", () => {
  it("round-trips the contract's shape, from T3 without a thread header and with ids that are not UUIDs", async () => {
    const sent = {
      ...base, kind: "look", links: [{ label: "Draft", url: "https://example.com/d" }],
      project: { name: "Astromech", root: "/srv/astromech", t3_environment_id: "env-1", t3_project_id: "p-1" },
      thread: { t3_environment_id: "env-1", id: "mcp:launch:a85abf1a", title: "Ship Astromech" },
      origin_key: "settle:env-1:mcp:launch:a85abf1a:m-1", source: "settle", created_by: "t3-frontend",
    };
    const made = await ask("POST", "/cards", sent);
    expect(made).toMatchObject({ status: 200, created: true });
    expect(made.card).toEqual({
      ...sent, id: expect.any(String), state: "open", snoozed_until: null, reply: null,
      created_at: expect.stringMatching(/Z$/), updated_at: made.card.created_at, settled_at: null,
    });
    expect((await ask("GET", `/cards/${made.card.id}`)).card).toEqual(made.card);
    expect(await add()).toMatchObject({ thread: null, links: [], project: { root: null, t3_environment_id: null }, source: "agent", created_by: null });
  });

  it("makes one card for one origin_key, whether the repeat comes later or at the same moment", async () => {
    const [x, y] = await Promise.all([1, 2].map(() => ask("POST", "/cards", { ...base, origin_key: "k" })));
    expect([x!.created, y!.created].sort()).toEqual([false, true]);
    expect(x!.card.id).toBe(y!.card.id);
    await ask("POST", `/cards/${x!.card.id}/state`, { state: "settled" });
    const later = await ask("POST", "/cards", { ...base, subject: "Changed", origin_key: "k" });
    expect(later).toMatchObject({ status: 200, created: false, card: { id: x!.card.id, subject: "Ship it?", state: "settled" } });
    expect(await sql`SELECT id FROM follow_up_card`).toHaveLength(1);
  });

  it("refuses a card that breaks the contract, and stores nothing", async () => {
    const bad = [
      { ...base, kind: "done" }, { ...base, subject: "two\nlines" }, { ...base, subject: "x".repeat(201) }, { ...base, project: {} },
      { ...base, body: "x".repeat(64_001) }, { ...base, links: Array(21).fill({ label: "a", url: "https://a" }) },
      { ...base, project: { name: "A", t3_environment_id: "one" }, thread: { id: "t", t3_environment_id: "two" } },
    ];
    for (const b of bad) expect(await ask("POST", "/cards", b)).toMatchObject({ status: 400, error: { code: "bad-input" } });
    expect(await sql`SELECT id FROM follow_up_card`).toHaveLength(0);
    for (const id of ["nope", A]) expect(await ask("GET", `/cards/${id}`)).toMatchObject({ status: 404, error: { code: "not-found" } });
  });

  it("settles, reopens, snoozes and wakes, each harmless to repeat", async () => {
    const at = `/cards/${(await add()).id}`;
    const twice = async (verb: string, body: object) => {
      const first = await ask("POST", `${at}/${verb}`, body);
      expect(first.status).toBe(200);
      expect(await ask("POST", `${at}/${verb}`, body)).toEqual(first);
      return first.card;
    };
    const until = "2099-01-01T09:00:00.000Z";
    expect(await twice("snooze", { until })).toMatchObject({ snoozed_until: until, state: "open" });
    expect(await twice("snooze", { until: null })).toMatchObject({ snoozed_until: null });
    await twice("snooze", { until });
    expect(await twice("state", { state: "settled" })).toMatchObject({ state: "settled", snoozed_until: null, settled_at: expect.any(String) });
    for (const u of [until, null]) expect((await ask("POST", `${at}/snooze`, { until: u })).status).toBe(409);
    expect(await twice("state", { state: "open" })).toMatchObject({ state: "open", settled_at: null });
  });

  it("keeps one reply until it is delivered, then settles the card", async () => {
    const at = `/cards/${(await add()).id}`;
    const reply = (reply_id: string, text: string) => ask("POST", `${at}/reply`, { reply_id, text });
    const delivered = (reply_id: string, thread_id = "t-1") => ask("POST", `${at}/delivered`, { reply_id, thread_id });

    const first = await reply(A, "Yes");
    expect(first.card).toMatchObject({ state: "open", reply: { id: A, text: "Yes", delivered_at: null, thread_id: null } });
    expect(await reply(A, "Yes")).toEqual(first);
    expect((await reply(B, "No")).card).toMatchObject({ state: "open", reply: { id: B, text: "No" } });
    expect(await delivered(A)).toMatchObject({ status: 409, error: { code: "reply-mismatch" } });
    expect((await ask("GET", at)).card).toMatchObject({ state: "open", reply: { id: B, delivered_at: null } });

    const done = await delivered(B);
    expect(done.card).toMatchObject({ state: "settled", settled_at: expect.any(String), reply: { id: B, delivered_at: expect.any(String), thread_id: "t-1" } });
    expect(await delivered(B)).toEqual(done);
    expect(await reply(A, "Late")).toMatchObject({ status: 409, error: { code: "already-replied" } });

    // Reopened: the old reply stays as history, a late repeat of its delivery leaves the card open, and a new reply is taken.
    expect((await ask("POST", `${at}/state`, { state: "open" })).card).toMatchObject({ state: "open", reply: done.card.reply });
    expect((await delivered(B)).card.state).toBe("open");
    expect((await reply(A, "Actually, no")).card).toMatchObject({ state: "open", reply: { id: A, text: "Actually, no", delivered_at: null, thread_id: null } });
  });

  it("lists open cards oldest first, snoozed ones too, and settled ones only when asked", async () => {
    const [one, two, three, four] = [await add(), await add(), await add(), await add()].map((c) => c.id);
    await ask("POST", `/cards/${two}/snooze`, { until: "2099-01-01T00:00:00Z" });
    await ask("POST", `/cards/${four}/state`, { state: "settled" });
    await ask("POST", `/cards/${three}/reply`, { reply_id: A, text: "Yes" });
    await ask("POST", `/cards/${three}/delivered`, { reply_id: A, thread_id: "t" });
    await ask("POST", `/cards/${one}/reply`, { reply_id: B, text: "Soon" });
    const ids = async (query: string) => (await ask("GET", `/cards${query}`)).cards.map((c) => c.id);
    expect(await ids("")).toEqual([one, two]);
    expect(await ids("?state=all")).toEqual([one, two, three, four]);
    expect(await ids("?replied=1")).toEqual([one]);
    expect(await ids("?state=all&replied=1")).toEqual([one, three]);
    expect((await ask("GET", "/cards?state=settled")).status).toBe(400);
  });
});

dbDescribe("the cards token", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lor-cards-"));
  const file = path.join(dir, "cards-token");
  beforeAll(() => loadCardsToken(file));
  afterAll(() => { loadCardsToken(path.join(dir, "none", "none")); rmSync(dir, { recursive: true }); });

  it("is made once, private, and kept", () => {
    const made = readFileSync(file, "utf8");
    expect(made).toMatch(/^[0-9a-f]{64}\n$/);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    loadCardsToken(file);
    expect(readFileSync(file, "utf8")).toBe(made);
    expect(cardsToken()).toBe(made.trim());
  });

  it("opens the cards and nothing else, however the path is spelled", async () => {
    const card = (await ask("POST", "/cards", base, cardsToken())).card;
    for (const at of ["/cards", "/cards?state=all", `/cards/${card.id}`]) expect((await call("GET", at, undefined, cardsToken())).status).toBe(200);
    expect((await call("POST", `/cards/${card.id}/state`, { state: "settled" }, cardsToken())).status).toBe(200);
    expect((await call("GET", "/cards", undefined, null)).status).toBe(401);

    const none = await call("GET", "/rules", undefined, null);
    const refused = await none.text();
    for (const at of [
      "/rules", "/graph", "/pages/me", "/", "/cards/../rules", "/cards/%2e%2e/rules", "/cards/.%2E/rules", "/cards\\..\\rules", "//cards", "//rules", "/cardsx", "/cards.", "/cards%2f..%2frules",
      "/%63ards", "/Cards", "/rules/cards", "/rules?x=/cards", "/rules#/cards", "/pages/cards", "/../v1/rules",
    ]) {
      const res = await call("GET", at, undefined, cardsToken());
      expect([at, res.status, await res.text()]).toEqual([at, 401, refused]);
    }
    // These stay under /cards as routed, so the token is taken, and there is no such card or route to reach.
    for (const at of ["/cards/", "/cards//rules", "/cards/..%2frules", "/cards/%2e%2e%2frules", "/cards/x/../../cards//pages/me"]) {
      expect([at, (await call("GET", at, undefined, cardsToken())).status]).toEqual([at, 404]);
    }
  });

  it("opens nothing when its file is unusable, and a wrong or empty bearer never does", async () => {
    const spoiled = path.join(dir, "spoiled");
    writeFileSync(spoiled, "\n");
    loadCardsToken(spoiled);
    for (const t of ["", "x", "0".repeat(64)]) expect((await call("GET", "/cards", undefined, t)).status).toBe(401);
    expect(readFileSync(spoiled, "utf8")).toBe("\n");
    expect((await call("GET", "/cards")).status).toBe(200);
    loadCardsToken(file);
  });
});

dbDescribe("every /api/v1 response", () => {
  it("says how long its JSON is, in bytes, errors included", async () => {
    await add({ subject: "Naïve — ✓" });
    for (const [at, token, status] of [["/cards", AGENT, 200], [`/cards/${A}`, AGENT, 404], ["/nothing", AGENT, 404], ["/cards?state=x", AGENT, 400], ["/cards", null, 401]] as const) {
      const res = await call("GET", at, undefined, token);
      const bytes = Buffer.from(await res.arrayBuffer());
      expect([at, res.status, res.headers.get("content-length"), res.headers.get("content-type")]).toEqual([at, status, String(bytes.length), "application/json"]);
      JSON.parse(bytes.toString());
    }
  });
});
