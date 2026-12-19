// Browser-only recovery. Storage contains only opaque IDs and authenticated
// ciphertext; no key, name, text or timestamp. No cross-tab messages are needed.
export type CaptureText = { name: string; body: string };
export type CaptureDraft = CaptureText & { pending?: CaptureText };
export type Recovery = { id: string; encoded: string; draft: CaptureDraft };
const prefix = "lor-notebook-draft:v1:";
const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const bytes = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const text = (value: unknown): value is CaptureText => !!value && typeof value === "object"
  && typeof (value as CaptureText).name === "string" && typeof (value as CaptureText).body === "string";

export async function importDraftKey(raw: string) {
  return crypto.subtle.importKey("raw", bytes(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export class NotebookDrafts {
  readonly namespace: string;
  constructor(readonly key: CryptoKey, scope: string, readonly storage: Storage,
    readonly locks: Pick<LockManager, "request"> | undefined = globalThis.navigator?.locks) {
    this.namespace = `${prefix}${scope}:`;
  }
  async read(): Promise<{ drafts: Recovery[]; unreadable: number }> {
    const drafts: Recovery[] = [];
    let unreadable = 0;
    // Snapshot keys before awaiting; another tab may checkpoint in the meantime.
    const ids = Array.from({ length: this.storage.length }, (_, i) => this.storage.key(i)).filter((id): id is string => !!id?.startsWith(prefix));
    for (const id of ids) {
      const encoded = this.storage.getItem(id);
      if (!encoded) continue;
      if (!id.startsWith(this.namespace)) { unreadable++; continue; }
      try {
        const record = JSON.parse(encoded);
        if (record.v !== 1 || typeof record.iv !== "string" || typeof record.data !== "string" || record.data.length > 12_000_000) throw Error();
        const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(record.iv), additionalData: encoder.encode(id) }, this.key, bytes(record.data));
        const draft: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(clear));
        if (!text(draft) || ("pending" in draft && draft.pending !== undefined && !text(draft.pending))) throw Error();
        drafts.push({ id, encoded, draft: draft as CaptureDraft });
      } catch { unreadable++; }
    }
    return { drafts, unreadable };
  }
  session(source?: Recovery) { return new DraftSession(this, source); }
}

export class DraftSession {
  readonly id: string;
  private revision = 0;
  private closed = false;
  private encoded?: string;
  private ready: Promise<void>;
  private release: () => void = () => {};
  private ownsLock = false;
  constructor(private store: NotebookDrafts, private source?: Recovery) {
    // Recovery forks, so two tabs never write the same record.
    this.id = store.namespace + crypto.randomUUID();
    // Hold an opaque Web Lock while this form owns its record. A second tab
    // recovering it may fork, but cannot retire this tab's completed copy.
    this.ready = new Promise<void>((resolve) => {
      if (!store.locks) { resolve(); return; }
      const held = new Promise<void>((done) => { this.release = done; });
      void store.locks.request(this.id, async () => {
        this.ownsLock = true;
        resolve();
        await held;
      }).catch(() => { resolve(); });
    });
  }
  changed() { return ++this.revision; }
  async checkpoint(draft: CaptureDraft, revision: number): Promise<boolean> {
    await this.ready;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(this.id) }, this.store.key, encoder.encode(JSON.stringify(draft)));
    if (this.closed || revision !== this.revision) return false;
    const encoded = JSON.stringify({ v: 1, iv: b64(iv), data: b64(new Uint8Array(data)) });
    // setItem is atomic. A failed write leaves the older valid copy untouched.
    this.store.storage.setItem(this.id, encoded);
    this.encoded = encoded;
    await this.removeSource();
    return true;
  }
  private async removeSource() {
    const source = this.source;
    // Without Web Locks, retain the source rather than risk erasing a live
    // tab's checkpoint. Duplicate recovery entries are preferable to loss.
    if (source && this.ownsLock && this.store.locks) {
      await this.store.locks.request(source.id, { ifAvailable: true }, (lock) => {
        if (lock && this.store.storage.getItem(source.id) === source.encoded) this.store.storage.removeItem(source.id);
      });
    }
    this.source = undefined;
  }
  async discard() {
    this.closed = true;
    this.revision++;
    try {
      // Discard may be the first action after recovery, before a checkpoint waited for the lock.
      await this.ready;
      if (this.encoded && this.store.storage.getItem(this.id) === this.encoded) this.store.storage.removeItem(this.id);
      await this.removeSource();
      this.release();
    } catch (error) {
      this.closed = false;
      throw error;
    }
  }
  close() { this.closed = true; this.revision++; this.release(); }
}
