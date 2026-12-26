// LOR_CARDS_READ_ONLY: once the cards have moved to Atelier, a client that still points at LoR is told
// so and leaves nothing behind, while everything already here can still be read.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleApi } from "../../src/server/api/v1.js";
import { cardsToken, loadCardsToken } from "../../src/server/cardsToken.js";
import { env } from "../../src/server/env.js";
import { dbDescribe } from "./helpers.js";

const AGENT = "test-agent-token-000";
const REPLY = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const NO_CARD = "6fa459ea-ee8a-4ca4-894e-db77e160355e";
const NEW = { kind: "decide", subject: "Ship it?", project: { name: "Astromech" } };
const MOVED = { status: 409, body: { error: { code: "cards-moved", message: expect.stringContaining("`atelier card`") } } };

const send = async (method: string, at: string, body?: string, token: string | null = AGENT) => {
  const res = await handleApi(new Request(`http://127.0.0.1:3847/api/v1${at}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body }));
  return { status: res.status, body: (await res.json()) as any };
};
const post = (at: string, body: unknown, token?: string | null) => send("POST", at, JSON.stringify(body), token);
const rows = () => sql`SELECT * FROM follow_up_card ORDER BY id`;
/** Every write there is, in an order where each succeeds on an open card whose reply is REPLY. */
const writes = (id: string): [string, unknown][] => [
  ["/cards", NEW],
  ["/cards", { ...NEW, origin_key: "k" }],
  [`/cards/${id}/snooze`, { until: "2099-01-01T00:00:00Z" }],
  [`/cards/${id}/delivered`, { reply_id: REPLY, thread_id: "t" }],
  [`/cards/${id}/state`, { state: "open" }],
  [`/cards/${id}/reply`, { reply_id: NO_CARD, text: "No" }],
  [`/cards/${id}/state`, { state: "settled" }],
];

dbDescribe("with LOR_CARDS_READ_ONLY on", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "lor-cards-ro-"));
  let open: string;
  let settled: string;
  beforeAll(() => loadCardsToken(path.join(dir, "cards-token")));
  afterAll(() => { loadCardsToken(path.join(dir, "none", "none")); rmSync(dir, { recursive: true }); });
  beforeEach(async () => {
    open = (await post("/cards", { ...NEW, origin_key: "k" })).body.card.id;
    settled = (await post("/cards", NEW)).body.card.id;
    await post(`/cards/${open}/reply`, { reply_id: REPLY, text: "Yes" });
    await post(`/cards/${settled}/state`, { state: "settled" });
  });
  afterEach(() => { env.LOR_CARDS_READ_ONLY = false; });

  it("refuses every write, with either token, and changes nothing", async () => {
    const before = await rows();
    env.LOR_CARDS_READ_ONLY = true;
    for (const token of [AGENT, cardsToken()]) {
      for (const [at, body] of writes(open)) expect([at, await post(at, body, token)]).toMatchObject([at, MOVED]);
    }
    expect(await rows()).toEqual(before);
    env.LOR_CARDS_READ_ONLY = false;
    // The same writes go through once it is off, so it was the setting that refused them.
    for (const [at, body] of writes(open)) expect([at, (await post(at, body)).status]).toEqual([at, 200]);
  });

  it("checks the token first, and neither the body nor the card", async () => {
    expect((await post(`/cards/${NO_CARD}/state`, { state: "settled" })).status).toBe(404);
    env.LOR_CARDS_READ_ONLY = true;
    for (const [at, body] of writes(NO_CARD)) {
      for (const token of [null, "wrong"]) expect([at, (await post(at, body, token)).status]).toEqual([at, 401]);
      expect([at, await post(at, body)]).toMatchObject([at, MOVED]);
      for (const bad of ["{}", "not JSON", undefined]) expect([at, await send("POST", at, bad)]).toMatchObject([at, MOVED]);
    }
  });

  it("answers every read as it does with the setting off", async () => {
    const reads = ["/cards", "/cards?state=all", "/cards?replied=1", "/cards?state=all&replied=1", "/cards?state=x", `/cards/${open}`, `/cards/${settled}`, `/cards/${NO_CARD}`];
    const all = () => Promise.all(reads.map((at) => send("GET", at)));
    const off = await all();
    expect(off.map((r) => r.status)).toEqual([200, 200, 200, 200, 400, 200, 200, 404]);
    env.LOR_CARDS_READ_ONLY = true;
    expect(await all()).toEqual(off);
  });

  it("leaves other writes alone", async () => {
    env.LOR_CARDS_READ_ONLY = true;
    expect((await post("/log", { text: "x", thread: "t" })).status).toBe(200);
  });

  it("reaches the terminal through lor, which exits 6; list and show still work", async () => {
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const answer = await handleApi(new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers: { authorization: req.headers.authorization ?? "" }, body: chunks.length ? Buffer.concat(chunks) : undefined }));
      res.writeHead(answer.status).end(await answer.text());
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const lor = (...args: string[]) => new Promise<{ code: unknown; out: string; err: string }>((done) => {
      execFile(process.execPath, ["cli/lor.mjs", "card", ...args], { env: { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_URL: url, LOR_AGENT_TOKEN: AGENT, LOR_THREAD: "t" } },
        (e, out, err) => done({ code: e ? e.code : 0, out, err }));
    });
    try {
      env.LOR_CARDS_READ_ONLY = true;
      const { message } = (await post("/cards", NEW)).body.error;
      for (const args of [["add", "--kind", "look", "--subject", "x"], ["settle", open], ["reopen", settled]]) {
        expect([args, await lor(...args)]).toEqual([args, { code: 6, out: "", err: `lor: cards-moved: ${message}\n` }]);
      }
      expect(await lor("list", "--all")).toMatchObject({ code: 0, out: expect.stringContaining(settled) });
      expect(await lor("show", open)).toMatchObject({ code: 0, out: expect.stringContaining(open) });
    } finally {
      server.close();
    }
  });
});
