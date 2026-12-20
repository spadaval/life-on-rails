import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import path from "node:path";
import { exportArchive, restoreArchive } from "../../scripts/page-archive.js";
import { importDraftKey, NotebookDrafts } from "../../src/shared/notebookDrafts.js";
import { archive, dispose, operational, prepare, reset, snapshot, urls, type Fixture } from "./remaining-wiki.fixture.js";

let f: Fixture;
let capture: typeof import("../../src/server/device.js").deviceCapture;
let pool: typeof import("../../src/db/client.js").sql;
beforeAll(async () => {
  f = await prepare();
  ({ deviceCapture: capture } = await import("../../src/server/device.js"));
  ({ sql: pool } = await import("../../src/db/client.js"));
});
beforeEach(async () => {
  vi.stubGlobal("fetch", () => { throw new Error("network disabled in capture rehearsal"); });
  await reset(f);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => { await pool?.end(); await dispose(f); });

// No listener or HTTP transport. Pass the phone's JSON through the real handler.
function request(kind: string, text: string) {
  return new Request("http://127.0.0.1/device/capture", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, text, device: "fictional-phone" }) });
}
async function submit(kind: string, text: string) { return capture(await request(kind, text).json()); }

it("preserves the legacy HTTP Note duplicate demonstration while the current phone uses durable Note recovery", async () => {
  const phone = await readFile("android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt", "utf8");
  const client = await readFile("android/app/src/main/java/com/spadaval/lor/net/LorClient.kt", "utf8");
  const sheet = await readFile("android/homecore/src/commonMain/kotlin/com/spadaval/lor/quicksend/SheetView.kt", "utf8");
  expect(sheet).toContain('NOTE("Note", "note"');
  expect(phone).toContain("if (mode != CaptureMode.TASK)");
  const entry = await readFile("android/app/src/main/java/com/spadaval/lor/quicksend/QuickSendActivity.kt", "utf8");
  expect(entry).toContain("NoteActions(notes::edit, notes::save");
  const note = await readFile("android/app/src/main/java/com/spadaval/lor/quicksend/NoteProtocol.kt", "utf8");
  expect(note).toContain('settings.deviceUrl("/device/notes/v1")');
  expect(phone).toContain("LorClient(prefs.serverSettings).capture(kind, text, prefs.deviceName)");
  expect(client).toContain('request("POST", "/device/capture", body)');
  const { repo, baseline } = await archive(f, "capture.git");
  await restoreArchive(urls.backup, repo, baseline);
  const original = await snapshot(f.backup), ops = await operational(f.backup);
  // The server committed, but this caller loses the response before recording success.
  await submit("note", "Fictional uncertain note");
  const once = await snapshot(f.backup);
  expect(once.pages.find((p) => p.slug === "inbox")?.head_version).toBe(8);
  expect(await submit("note", "Fictional uncertain note")).toEqual({ slug: "inbox", version: 9 });
  const twice = await snapshot(f.backup), inbox = twice.pages.find((p) => p.slug === "inbox")!;
  expect(inbox.body.match(/Fictional uncertain note/g)).toHaveLength(2);
  expect(twice.versions.filter((v) => v.page_id === inbox.id).map((v) => v.version)).toEqual([1, 7, 8, 9]);
  expect(twice.versions.filter((v) => v.page_id === inbox.id).slice(-2)).toMatchObject([
    { via: "ui", source_ref: "fictional-phone" }, { via: "ui", source_ref: "fictional-phone" },
  ]);
  expect(await operational(f.backup)).toEqual(ops);
  expect(await snapshot(f.source)).toEqual(original);
});

it("task and legacy ask requests create operational records, not page history, and are not retry-safe", async () => {
  const { repo, baseline } = await archive(f, "operational-capture.git");
  await restoreArchive(urls.backup, repo, baseline);
  const pages = await snapshot(f.backup);
  const a = await submit("task", "Fictional owner task"), b = await submit("task", "Fictional owner task");
  expect(a.id).not.toBe(b.id);
  await submit("ask", "Fictional legacy agent request");
  expect(await f.backup`SELECT title,assignee,queued_at IS NOT NULL AS queued FROM intent WHERE source_ref='fictional-phone' ORDER BY title`).toEqual([
    { title: "Fictional legacy agent request", assignee: "agent", queued: true },
    { title: "Fictional owner task", assignee: "owner", queued: false },
    { title: "Fictional owner task", assignee: "owner", queued: false },
  ]);
  expect(await snapshot(f.backup)).toEqual(pages);
  const ops = await operational(f.backup);
  await expect(submit("note", " ")).rejects.toThrow();
  await expect(submit("unknown", "Fictional request")).rejects.toThrow();
  expect(await snapshot(f.backup)).toEqual(pages);
  expect(await operational(f.backup)).toEqual(ops);
  // A subsequent page-only recovery cannot recover these task records.
  const repo2 = path.join(f.temp, "after-operational-capture.git");
  const { revision } = await exportArchive(urls.backup, repo2);
  const targetOps = await operational(f.target);
  await restoreArchive(urls.target, repo2, revision);
  expect(await snapshot(f.target)).toEqual(pages);
  expect(await operational(f.target)).toEqual(targetOps);
  expect(await f.target`SELECT id FROM intent WHERE source_ref='fictional-phone'`).toHaveLength(0);
  const phone = await readFile("android/app/src/main/java/com/spadaval/lor/quicksend/QuickSend.kt", "utf8");
  expect(phone).toContain("connection.launch(projectId, text, image = image)");
});

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  key(n: number) { return [...this.data.keys()][n] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}
it("pending file capture recovers exact attempted bytes independently of the SQL archive and never submits itself", async () => {
  const storage = new MemoryStorage(), key = await importDraftKey(btoa("f".repeat(32)));
  const store = new NotebookDrafts(key, "fictional-folder", storage);
  const pending = { name: "Fictional attempted file", body: "Attempted bytes\r\n雪" };
  const draft = { name: "Fictional revised draft", body: "Newer unsent text\n", pending };
  const session = store.session();
  await session.checkpoint(draft, session.changed());
  const saved = [...storage.data];
  const { repo, baseline } = await archive(f, "pending-capture.git");
  await restoreArchive(urls.backup, repo, baseline);
  const restored = await snapshot(f.backup), ops = await operational(f.backup);
  const reopened = new NotebookDrafts(key, "fictional-folder", storage);
  expect((await reopened.read()).drafts[0]?.draft).toEqual(draft);
  expect([...storage.data]).toEqual(saved);
  expect([...restored.pages, ...restored.versions].some((p) => p.body === pending.body || p.body === draft.body)).toBe(false);
  expect(restored).toEqual(await snapshot(f.source));
  expect(await operational(f.backup)).toEqual(ops);
});
