import { expect, test, vi } from "vitest";
import { importDraftKey, NotebookDrafts } from "../src/shared/notebookDrafts.js";

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  fail = false;
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  removeItem(key: string) { if (this.fail) throw Error("denied"); this.data.delete(key); }
  setItem(key: string, value: string) { if (this.fail) throw Error("quota"); this.data.set(key, value); }
}
const draft = { name: "Private spring", body: "  # 春\r\nThought & <script>inert</script>\n", pending: { name: "Old attempt", body: "Exact bytes\r\n" } };
class TestLocks {
  held = new Set<string>();
  async request(name: string, options: unknown, action?: (lock: unknown) => unknown): Promise<unknown> {
    const callback = typeof options === "function" ? options as (lock: unknown) => unknown : action!;
    if (this.held.has(name)) return callback(null);
    this.held.add(name);
    try { return await callback({ name }); } finally { this.held.delete(name); }
  }
}
const locks = new TestLocks() as unknown as LockManager;
async function setup(scope = "opaque", storage = new MemoryStorage()) {
  const key = await importDraftKey(btoa("a".repeat(32)));
  return { key, storage, store: new NotebookDrafts(key, scope, storage, locks) };
}

test("only ciphertext and opaque IDs persist; keys are non-extractable and exact pending bytes recover", async () => {
  const { key, store, storage } = await setup();
  expect(key.extractable).toBe(false);
  await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  const session = store.session();
  expect(await session.checkpoint(draft, session.changed())).toBe(true);
  const stored = JSON.stringify([...storage.data]);
  for (const privateText of [draft.name, draft.body, draft.pending.body, btoa("a".repeat(32))]) expect(stored).not.toContain(privateText);
  expect((await store.read()).drafts[0]?.draft).toEqual(draft);
  const first = storage.getItem(session.id);
  await session.checkpoint(draft, session.changed());
  expect(storage.getItem(session.id)).not.toEqual(first);
});

test("quota, folder or key changes and malformed records retain older data", async () => {
  const { store, storage } = await setup();
  const session = store.session();
  await session.checkpoint(draft, session.changed());
  const before = [...storage.data];
  storage.fail = true;
  await expect(session.checkpoint({ ...draft, body: "newer" }, session.changed())).rejects.toThrow();
  expect([...storage.data]).toEqual(before);
  storage.fail = false;
  storage.setItem(store.namespace + "broken", "{bad");
  expect(await store.read()).toMatchObject({ drafts: [{ draft }], unreadable: 1 });
  const other = new NotebookDrafts(await importDraftKey(btoa("b".repeat(32))), "opaque", storage);
  expect(await other.read()).toEqual({ drafts: [], unreadable: 2 });
  expect(await (await setup("other-folder", storage)).store.read()).toEqual({ drafts: [], unreadable: 2 });
  expect(storage.length).toBe(2);
});

test("two recovered tabs fork; discarding one cannot erase the other", async () => {
  const { store } = await setup();
  const original = store.session();
  await original.checkpoint(draft, original.changed());
  original.close();
  await Promise.resolve();
  const source = (await store.read()).drafts[0]!;
  const a = store.session(source), b = store.session(source);
  await a.checkpoint({ ...draft, body: "tab A" }, a.changed());
  await b.checkpoint({ ...draft, body: "tab B" }, b.changed());
  expect((await store.read()).drafts.map((r) => r.draft.body).sort()).toEqual(["tab A", "tab B"]);
  await a.discard();
  expect((await store.read()).drafts.map((r) => r.draft.body)).toEqual(["tab B"]);
});

test("late encryption cannot overwrite a newer revision or resurrect a discarded draft", async () => {
  const { store, storage } = await setup();
  const session = store.session();
  const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
  let release!: () => void;
  const spy = vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...args) => {
    await new Promise<void>((resolve) => { release = resolve; });
    return encrypt(...args);
  });
  const old = session.checkpoint(draft, session.changed());
  await Promise.resolve();
  await session.checkpoint({ ...draft, body: "newer" }, session.changed());
  release();
  expect(await old).toBe(false);
  expect((await store.read()).drafts[0]?.draft.body).toBe("newer");
  const pending = session.checkpoint(draft, session.changed());
  await session.discard();
  expect(await pending).toBe(false);
  expect(storage.length).toBe(0);
  spy.mockRestore();
});


test("recovering an active tab cannot retire its completed checkpoint", async () => {
  const { store, storage } = await setup();
  const original = store.session();
  await original.checkpoint(draft, original.changed());
  const source = (await store.read()).drafts[0]!;
  const second = store.session(source);
  await second.checkpoint({ ...draft, body: "second tab" }, second.changed());
  expect(storage.getItem(original.id)).toBe(source.encoded);
  await second.discard();
  expect((await store.read()).drafts.map((r) => r.draft)).toEqual([draft]);
  original.close();
});

test("failed discard keeps the session usable and preserves its valid checkpoint", async () => {
  const { store, storage } = await setup();
  const session = store.session();
  await session.checkpoint(draft, session.changed());
  const before = [...storage.data];
  storage.fail = true;
  await expect(session.discard()).rejects.toThrow();
  expect([...storage.data]).toEqual(before);
  storage.fail = false;
  expect(await session.checkpoint({ ...draft, body: "typed after failure" }, session.changed())).toBe(true);
  expect((await store.read()).drafts[0]?.draft.body).toBe("typed after failure");
  session.close();
});

test("failed browser locks retain the recovered source instead of erasing another tab", async () => {
  const { store, storage, key } = await setup();
  const original = store.session();
  await original.checkpoint(draft, original.changed());
  const source = (await store.read()).drafts[0]!;
  const noLocks = new NotebookDrafts(key, "opaque", storage, { request: async () => { throw Error("locks unavailable"); } } as unknown as LockManager);
  const recovered = noLocks.session(source);
  await recovered.checkpoint({ ...draft, body: "fork" }, recovered.changed());
  await recovered.discard();
  expect(storage.getItem(source.id)).toBe(source.encoded);
  original.close();
});

test("discard immediately after recovery waits for the new session lock", async () => {
  const { store, key, storage } = await setup();
  const original = store.session();
  await original.checkpoint(draft, original.changed());
  original.close();
  const [source] = (await store.read()).drafts;
  const delayed = new TestLocks();
  const deferred = new NotebookDrafts(key, "opaque", storage, {
    request: async (name: string, options: unknown, action?: (lock: unknown) => unknown) => {
      // Web Locks grants the request asynchronously, after the click handler.
      await Promise.resolve();
      return delayed.request(name, options, action);
    },
  } as unknown as LockManager);
  const recovered = deferred.session(source);
  await recovered.discard();
  expect(storage.length).toBe(0);
});
