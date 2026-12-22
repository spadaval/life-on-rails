// The phone's inbox captures: a Note sent twice is kept once.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { captureNote, handleNoteRequest } from "../../src/server/noteCapture.js";
import { readPage } from "../../src/server/memory/pages.js";
import { hasDb } from "./setup.js";

const check = (operation: string) => captureNote(sql, { protocol: 1, action: "check", operation_id: operation }) as Promise<{ inbox_id: string; instance_id: string; receipt: unknown }>;
async function note(operation: string, text: string) {
  const { inbox_id, instance_id } = await check(operation);
  return { protocol: 1, action: "save", operation_id: operation, inbox_id, instance_id, text, device: "fictional-phone" };
}
const times = async (text: string) => (await readPage(sql, "inbox")).body.split(text).length - 1;

describe.skipIf(!hasDb)("phone note receipts", () => {
  it("answers a retry with the first receipt, also when both arrive together", async () => {
    const op = randomUUID();
    const body = await note(op, "Buy rope é 🛤️");
    const [a, b] = await Promise.all([captureNote(sql, body), captureNote(sql, body)]);
    expect(a).toEqual(b);
    expect(await captureNote(sql, body)).toEqual(a);
    expect(await times("Buy rope")).toBe(1);
    expect((await check(op)).receipt).toMatchObject({ operation_id: op });
  });

  it("refuses other text under the same id, an old server's instance and a replaced inbox", async () => {
    const op = randomUUID();
    const body = await note(op, "Buy rope");
    await expect(captureNote(sql, { ...body, instance_id: randomUUID() })).rejects.toMatchObject({ code: "instance-changed" });
    await expect(captureNote(sql, { ...body, inbox_id: randomUUID() })).rejects.toMatchObject({ code: "inbox-changed" });
    await captureNote(sql, body);
    await expect(captureNote(sql, { ...body, text: "Buy sails" })).rejects.toMatchObject({ code: "operation-conflict" });
    expect(await times("Buy")).toBe(1);
    expect(await sql`SELECT 1 FROM note_receipt`).toHaveLength(1);
  });

  it("answers over HTTP without echoing the text", async () => {
    const post = (body: unknown) => handleNoteRequest(new Request("http://127.0.0.1/device/notes/v1", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), sql);
    const saved = await post(await note(randomUUID(), "private words"));
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("no-store");
    expect(await saved.text()).not.toContain("private words");
    expect((await post({ text: "private words" })).status).toBe(400);
  });
});
