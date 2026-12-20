import { expect, it } from "vitest";
import vectors from "./note-capture/digest-vectors.json";
import { NoteRequest, noteDigest } from "../src/server/noteProtocol.js";

const base = { protocol: 1, action: "save", operation_id: "00000000-0000-4000-8000-000000000001",
  instance_id: "00000000-0000-4000-8000-000000000002", ...vectors[0]!.request };
it("matches the published UTF-8 length framing vectors", () => {
  for (const vector of vectors) {
    expect(noteDigest(vector.request)).toBe(vector.digest);
    expect(NoteRequest.parse({ ...base, ...vector.request })).toMatchObject(vector.request);
  }
});
it("requires frozen canonical strings and refuses malformed Unicode without changing old capture limits", () => {
  for (const text of ["", " ", " leading", "trailing\n", "\uFEFFleading", "x\0y", "\uD800", "x\uDC00", "x".repeat(8001)]) {
    expect(NoteRequest.safeParse({ ...base, text }).success).toBe(false);
  }
  expect(NoteRequest.safeParse({ ...base, text: "🛤".repeat(4000) }).success).toBe(true);
  expect(NoteRequest.safeParse({ ...base, text: "🛤".repeat(4001) }).success).toBe(false);
  expect(NoteRequest.safeParse({ ...base, text: "a\u200Bb\r\n雪" }).success).toBe(true);
  for (const device of ["", "Fiction", " fictional", "fiction_1", "é", "x".repeat(65)])
    expect(NoteRequest.safeParse({ ...base, device }).success).toBe(false);
  for (const patch of [{ protocol: 2 }, { action: "unknown" }, { operation_id: "bad" },
    { inbox_id: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA" }, { instance_id: null }, { extra: true }, { digest: "x" }])
    expect(NoteRequest.safeParse({ ...base, ...patch }).success).toBe(false);
  expect(NoteRequest.safeParse({ protocol: 1, action: "check", operation_id: base.operation_id, text: "secret" }).success).toBe(false);
});
