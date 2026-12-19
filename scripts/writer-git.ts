// Shared object plumbing. Immutable objects are cached by OID; refs are always checked afresh.
import { archiveGit as git, ArchiveRefusal, pinnedFiles } from "./page-archive.js";
export class WriterGit {
  private bodies = new Map<string, string>();
  private hashes = new Map<string, string>();
  private trees = new Map<string, string>();
  constructor(private repo: string) {}
  async files(revision: string): Promise<Map<string, string>> {
    const inventory = await pinnedFiles(this.repo, revision);
    const missing = [...new Set([...inventory.values()].map((f) => f.oid))].filter((id) => !this.bodies.has(id));
    if (missing.length) {
      // One subprocess for all missing blobs, even on a fresh process with a large retained history.
      const data = await git(this.repo, ["cat-file", "--batch"], missing.join("\n") + "\n");
      let offset = 0;
      for (const id of missing) {
        const newline = data.indexOf(10, offset);
        const header = data.subarray(offset, newline).toString("ascii");
        const match = /^([a-f0-9]{40}) blob ([0-9]+)$/.exec(header);
        if (newline < offset || !match || match[1] !== id) throw new ArchiveRefusal("invalid Git blob response");
        const size = Number(match[2]), start = newline + 1, end = start + size;
        if (!Number.isSafeInteger(size) || data[end] !== 10) throw new ArchiveRefusal("truncated Git blob response");
        const bytes = data.subarray(start, end), body = bytes.toString("utf8");
        if (!Buffer.from(body).equals(bytes) || body.includes("\0")) throw new ArchiveRefusal("invalid Git text");
        this.bodies.set(id, body); this.hashes.set(body, id); offset = end + 1;
      }
      if (offset !== data.length) throw new ArchiveRefusal("unexpected Git blob response");
    }
    return new Map([...inventory].map(([name, file]) => [name, this.bodies.get(file.oid)!]));
  }
  async tree(files: Map<string, string>): Promise<string> {
    const ids = new Map<string, string>();
    for (const [name, body] of files) {
      let id = this.hashes.get(body);
      if (!id) {
        id = (await git(this.repo, ["hash-object", "-w", "--stdin"], body)).toString().trim();
        this.hashes.set(body, id); this.bodies.set(id, body);
      }
      ids.set(name, id);
    }
    return this.subtree(ids);
  }
  private async subtree(files: Map<string, string>): Promise<string> {
    const dirs = new Map<string, Map<string, string>>(), entries: string[] = [];
    for (const [name, id] of files) {
      const slash = name.indexOf("/");
      if (slash < 0) entries.push(`100644 blob ${id}\t${name}\0`);
      else {
        const dir = name.slice(0, slash), children = dirs.get(dir) ?? new Map<string, string>();
        children.set(name.slice(slash + 1), id); dirs.set(dir, children);
      }
    }
    for (const [dir, children] of dirs) entries.push(`040000 tree ${await this.subtree(children)}\t${dir}\0`);
    const content = entries.sort().join("");
    let id = this.trees.get(content);
    if (!id) { id = (await git(this.repo, ["mktree", "-z"], content)).toString().trim(); this.trees.set(content, id); }
    return id;
  }
}
