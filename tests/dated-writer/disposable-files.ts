// Durable disposable file-step adapter. This does not install files into a vault.
// The real directory-anchored vault adapter is lor-dwp5's integration dependency.
import { readFile, writeFile, rename } from "node:fs/promises";
import type { DatedFiles, FileContext } from "../../scripts/dated-contract.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { Refused } from "../../src/server/errors.js";
interface State { revision: string; bodies: Record<string, string>; drafts: Record<string, string> }
export function disposableFiles(file: string): DatedFiles & { draft(slug: string, body: string): Promise<void> } {
  async function read(): Promise<State> {
    try { return JSON.parse(await readFile(file, "utf8")); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") return { revision: "", bodies: {}, drafts: {} }; throw err; }
  }
  async function save(state: State) { await writeFile(file + ".tmp", JSON.stringify(state), { mode: 0o600 }); await rename(file + ".tmp", file); }
  function writable(state: State, c: FileContext, slug: string) {
    if (state.drafts[slug] !== undefined || c.sessions.some(s => s.slug === slug)) throw new Refused("file-draft", "file draft or session exists");
  }
  return {
    kind: "disposable",
    async preflight() { const state = await read(); if (state.revision) throw new Error("adapter already installed"); },
    async install(c) {
      const state = await read();
      for (const p of c.snapshot.pages) {
        const draft = state.drafts[p.slug], prior = c.previous?.pages.find(q => q.slug === p.slug);
        if (draft !== undefined && draft !== p.body && prior?.body !== p.body) throw new Refused("file-conflict", "retain both draft and published edit");
        if (draft === p.body) delete state.drafts[p.slug];
        state.bodies[p.slug] = p.body;
      }
      state.revision = c.revision; await save(state);
    },
    async verify(c) {
      const state = await read();
      if (state.revision !== c.revision || c.snapshot.pages.some(p => state.bodies[p.slug] !== p.body)) throw new Refused("file-unverified", "file step has not completed");
    },
    async writable(c, slug) { writable(await read(), c, slug); },
    async importDraft(c, slug, digest) {
      const state = await read(), body = state.drafts[slug];
      if (body === undefined || fileDigest(body) !== digest) throw new Refused("file-draft-changed", "observed file digest changed");
      return body;
    },
    async draft(slug, body) { const state = await read(); state.drafts[slug] = body; await save(state); },
  };
}
