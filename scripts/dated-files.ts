// Linux local vault adapter. All mutations are relative to held directory descriptors.
import { constants, type BigIntStats } from "node:fs";
import { open, lstat, realpath, mkdir, rename, link, unlink, readdir, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { fileDigest, fingerprint, validDatedSlug, type DatedFiles, type FileContext, type FileSession } from "./dated-contract.js";
import { archiveGit as git } from "./page-archive.js";
import { verifyTopicProtection } from "./topic-contract.js";
import { validInstalledTopicSlug, validAdditionSlug, topicPath } from "./topic-admission.js";
import { Refused } from "../src/server/errors.js";

export const FILE_RESOLUTION = "retain all drafts and finish the published file";
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const pendingSchema = z.object({ slug: z.string().refine(s => validDatedSlug(s) || validInstalledTopicSlug(s)), revision: z.string().regex(/^[a-f0-9]{40}$/),
  expected: digest.nullable(), target: digest, next: z.string().uuid(), captures: z.array(z.string().uuid()), approved: z.array(digest),
  missingApproved: z.boolean().optional() }).strict();
const stateSchema = z.object({ format: z.union([z.literal(1), z.literal(2)]), prefix: z.string(), revision: z.string().regex(/^(?:[a-f0-9]{40})?$/),
  synced: z.record(z.string().refine(s => validDatedSlug(s) || validInstalledTopicSlug(s)), digest), directories: z.record(z.string(), z.string()).optional(), pending: pendingSchema.optional() }).strict();
type State = z.infer<typeof stateSchema>;
const absent = (err: unknown) => (err as NodeJS.ErrnoException).code === "ENOENT";
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new Refused("file-unverified", message); }
const fdPath = (h: FileHandle) => `/proc/${process.pid}/fd/${h.fd}`;
const byteDigest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const decode = (bytes: Buffer) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
const sameInode = (a: BigIntStats, b: BigIntStats) => a.isFile() && b.isFile() && a.dev === b.dev && a.ino === b.ino;
async function linkedPair(file: string, other: string) {
  try { const a = await lstat(file, { bigint: true }), b = await lstat(other, { bigint: true });
    return sameInode(a, b) && a.nlink === 2n && b.nlink === 2n;
  } catch (e) { if (absent(e)) return false; throw e; }
}
// Only callers holding the pending journal may name its other link. All other reads stay single-link.
async function regular(file: string, other?: string): Promise<Buffer | null> {
  let h: FileHandle;
  try { h = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (e) { if (absent(e)) return null; throw e; }
  try {
    const before = await h.stat({ bigint: true });
    const paired = before.nlink === 2n && other !== undefined && await linkedPair(file, other) && sameInode(before, await lstat(other, { bigint: true }));
    check(before.isFile() && (before.nlink === 1n || paired), "ordinary single-link file or journaled link pair required");
    const bytes = await h.readFile(), after = await h.stat({ bigint: true });
    check(before.size === after.size && before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs &&
      (!paired || await linkedPair(file, other!)), "file changed while reading");
    return bytes;
  } finally { await h.close(); }
}

/** Shared persisted-state parser. Directory names are authority-bearing paths, never arbitrary data. */
export function parseDatedFileState(bytes: Buffer, prefix: string, topic: boolean) {
  const state = stateSchema.parse(JSON.parse(decode(bytes))), validSlug = topic ? validInstalledTopicSlug : validDatedSlug;
  check(state.prefix === prefix && state.format === (topic ? 2 : 1) && (topic || state.directories === undefined) &&
    Object.keys(state.synced).every(validSlug) && (!state.pending || validSlug(state.pending.slug)), "file state format or prefix differs");
  if (topic) {
    check(!state.revision || !!state.directories, "installed topic directory inventory missing");
    const roots = [prefix + "/topics", prefix + "/authored"];
    for (const [name, identity] of Object.entries(state.directories ?? {})) {
      check((name === "" || name === ".git" || name === ".git/lor-topic-files" || roots.some(root => root === name || root.startsWith(name + "/") ||
        name.startsWith(root + "/") && /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(name.slice(root.length + 1)))) && /^[0-9]+:[0-9]+$/.test(identity), "unsafe directory inventory");
      if (name) check(Object.hasOwn(state.directories!, path.posix.dirname(name) === "." ? "" : path.posix.dirname(name)), "incomplete directory inventory");
    }
  }
  return state;
}

export interface VaultOptions { repository: string; prefix: string; group?: "topic"; expanded?: boolean }
/** Boundary injection is for process-loss/race tests; never configured by vault contents. */
export function createDatedFiles(options: VaultOptions, boundary?: (point: string) => Promise<void>): DatedFiles & { resolve(observed: string, confirmation: string): Promise<void> } {
  const { repository, prefix } = options;
  const topic = options.group === "topic", stateDir = topic ? "lor-topic-files" : "lor-dated-files";
  const validSlug = topic ? validInstalledTopicSlug : validDatedSlug;
  check(path.isAbsolute(repository) && path.normalize(repository) === repository && repository !== "/", "canonical vault required");
  check(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix), "clean relative prefix required");
  // Remember directories across calls, but hold descriptors only for the duration of a call.
  const identities = new Map<string, string>();
  let protectAuthored = options.expanded === true;
  async function scope<T>(install: FileContext | false | "prepare", fn: (s: Scope) => Promise<T>,
    { rebind = false, verify = [] }: { rebind?: boolean; verify?: string[] } = {}) {
    // A read-only scan can verify all its visible paths together. Writes
    // still verify each destination when it is about to be touched.
    const batch = new Set(verify);
    const protect = () => verifyTopicProtection(repository, prefix, verify, protectAuthored);
    const create = !!install;
    const held: { relative: string; handle: FileHandle; identity: string }[] = [];
    let savedDirectories: Record<string, string> | undefined;
    const identity = (s: { dev: bigint; ino: bigint }) => `${s.dev}:${s.ino}`;
    try {
      check(await realpath(repository) === repository, "vault moved");
      if (topic) await protect();
      async function directory(relative: string, make = create): Promise<FileHandle | null> {
        const cached = held.find(d => d.relative === relative); if (cached) return cached.handle;
        const parent = relative ? await directory(path.posix.dirname(relative) === "." ? "" : path.posix.dirname(relative), make) : null;
        if (relative && !parent) return null;
        const name = relative ? `${fdPath(parent!)}/${path.posix.basename(relative)}` : repository;
        let handle: FileHandle;
        try { handle = await open(name, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW); }
        catch (e) {
          if (!absent(e)) throw e;
          if (!make) return null;
          await mkdir(name, { mode: 0o700 }); await parent!.sync();
          handle = await open(name, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        }
        if (topic && relative && !relative.startsWith(".git")) {
          try { await lstat(`${fdPath(handle)}/.git`); check(false, "nested Git directory refused"); }
          catch (e) { if (!absent(e)) { await handle.close(); throw e; } }
        }
        const id = identity(await handle.stat({ bigint: true }));
        held.push({ relative, handle, identity: id });
        check(!topic || !savedDirectories?.[relative] || savedDirectories[relative] === id, "installed topic directory changed");
        check(!identities.has(relative) || identities.get(relative) === id, "vault directory moved"); identities.set(relative, id);
        return handle;
      }
      async function stable() {
        if (topic) await protect();
        check(await realpath(repository) === repository, "vault moved");
        for (const d of held) check(identity(await lstat(path.join(repository, d.relative), { bigint: true })) === d.identity, "vault directory moved");
      }
      const root = await directory("");
      // Replaying an update may need new working directories, but must leave
      // the location of missing private state free for its original directory.
      const provision = install === "prepare" || (install && (install.rebuild === true || (!topic && !install.previous)));
      const privateDir = await directory(`.git/${stateDir}`, provision);
      if (install) check(privateDir, "private file state missing");
      if (privateDir) check((await privateDir.stat()).dev === (await root!.stat()).dev && ((await privateDir.stat()).mode & 0o077) === 0, "private same-filesystem state required");
      const stateFile = privateDir ? `${fdPath(privateDir)}/state.json` : null;
      const bytes = stateFile ? await regular(stateFile) : null;
      const state: State = bytes ? parseDatedFileState(bytes, prefix, topic) : { format: topic ? 2 : 1, prefix, revision: "", synced: {} };
      if (topic && !rebind) {
        savedDirectories = state.directories;
        if (install && install !== "prepare" && !install.rebuild) {
          check(savedDirectories?.[".git/lor-topic-files"], "private enrollment state missing");
        }
        check(!state.revision || !!savedDirectories, "installed topic directory inventory missing");
        // A missing note is a draft. A missing recorded directory has lost
        // its verified identity. Never recreate it during file publication.
        for (const name of Object.keys(savedDirectories ?? {})) {
          check(await directory(name, false), "recorded topic directory missing");
        }
        for (const d of held) check(!savedDirectories?.[d.relative] || savedDirectories[d.relative] === d.identity, "installed topic directory changed");
      }
      async function save() {
        if (topic) state.directories = { ...(rebind ? {} : state.directories), ...Object.fromEntries(held.map(d => [d.relative, d.identity])) };
        check(privateDir && stateFile, "private file state missing"); await stable();
        const temp = `${fdPath(privateDir)}/${randomUUID()}.tmp`;
        const h = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
        try { await h.writeFile(JSON.stringify(state)); await h.sync(); } finally { await h.close(); }
        await rename(temp, stateFile); await privateDir.sync(); await stable();
      }
      async function destination(slug: string) {
        check(validSlug(slug), "valid publisher path required");
        if (topic && !batch.has(slug)) await verifyTopicProtection(repository, prefix, [slug]);
        const dir = await directory(path.posix.dirname(topic ? topicPath(prefix, slug) : `${prefix}/${slug}.md`));
        if (!dir) return null;
        check(!privateDir || (await privateDir.stat()).dev === (await dir.stat()).dev, "same-filesystem vault required");
        return { dir, file: `${fdPath(dir)}/${path.posix.basename(slug)}.md` };
      }
      const result = await fn({ state, privateDir, stable, save, destination }); await stable(); return result;
    } catch (e) {
      if (e instanceof Refused) throw e;
      throw new Refused("file-unverified", "vault file step refused; inspect private file state and saved drafts");
    } finally { for (const h of held.reverse()) await h.handle.close(); }
  }
  type Scope = { state: State; privateDir: FileHandle | null;
    stable(): Promise<void>; save(): Promise<void>; destination(slug: string): Promise<{ dir: FileHandle; file: string } | null> };
  const hash = (b: Buffer | null) => b === null ? null : byteDigest(b);
  function context(c: FileContext) { check(c.repository === repository && c.prefix === prefix, "file context differs"); }
  function synchronized(state: State, c: FileContext) {
    check(state.revision === c.revision && !state.pending, "file publication pending");
    check(Object.keys(state.synced).length === c.snapshot.pages.length &&
      c.snapshot.pages.every(p => state.synced[p.slug] === fileDigest(p.body)), "synchronized body differs");
  }
  async function prepare(s: Scope, body: string) {
    const id = randomUUID(), next = `${fdPath(s.privateDir!)}/${id}.next`;
    const h = await open(next, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await h.writeFile(body, "utf8"); await h.sync(); } finally { await h.close(); }
    await s.privateDir!.sync(); return id;
  }
  async function complete(s: Scope, c: FileContext) {
    const p = s.state.pending!;
    const published = c.snapshot.pages.find(q => q.slug === p.slug);
    check(p.revision === c.revision && published && fileDigest(published.body) === p.target, "pending file differs from publication");
    const dest = (await s.destination(p.slug))!, base = fdPath(s.privateDir!);
    const allowed = [p.expected, p.target, ...p.approved];
    // Captures are journaled before the rename. Missing means that rename never happened.
    for (const id of p.captures) {
      const bytes = await regular(`${base}/${id}.draft`);
      if (bytes) check(allowed.includes(hash(bytes)), "displaced draft conflicts; inspect files-status and explicitly resolve");
    }
    let next = `${base}/${p.next}.next`;
    const prepared = await regular(next, dest.file);
    check(prepared === null || allowed.includes(hash(prepared)), "prepared draft conflicts; inspect files-status and explicitly resolve");
    // An in-place save changes both links. Require approval before detaching its duplicate.
    // A rename save leaves an independent candidate, which must remain recoverable.
    if (await linkedPair(next, dest.file)) { await unlink(next); await s.privateDir!.sync(); await boundary?.("after-unlink"); }
    let current = await regular(dest.file);
    if (hash(current) !== p.target) {
      if (current !== null) {
        const id = randomUUID(); p.captures.push(id); await s.save(); await s.stable();
        await boundary?.("before-displace");
        await rename(dest.file, `${base}/${id}.draft`);
        await dest.dir.sync(); await s.privateDir!.sync(); await boundary?.("after-displace"); await s.stable();
        current = await regular(`${base}/${id}.draft`);
        check(current !== null && allowed.includes(hash(current)), "displaced draft conflicts; inspect files-status and explicitly resolve");
      } else check(p.expected === null || p.missingApproved || (await Promise.all(p.captures.map(id => regular(`${base}/${id}.draft`)))).some(b => b !== null), "published file is missing; inspect files-status and explicitly resolve");
      const candidate = await regular(next);
      check(candidate === null || allowed.includes(hash(candidate)), "prepared draft conflicts; inspect files-status and explicitly resolve");
      if (hash(candidate) !== p.target) {
        // Git is immutable. Keep any surviving candidate, and journal a fresh name before use.
        p.next = await prepare(s, published.body); await s.save(); next = `${base}/${p.next}.next`;
        await boundary?.("after-restage");
      }
      await s.stable(); await boundary?.("before-link");
      await link(next, dest.file); await dest.dir.sync(); await boundary?.("after-link");
      check(hash(await regular(next, dest.file)) === p.target && hash(await regular(dest.file, next)) === p.target, "installed file changed");
      if (await linkedPair(next, dest.file)) { await unlink(next); await s.privateDir!.sync(); await boundary?.("after-unlink"); }
    }
    check(hash(await regular(dest.file)) === p.target, "installed file changed");
    s.state.synced[p.slug] = p.target; delete s.state.pending; await s.save(); await boundary?.("after-file-state");
  }
  return {
    kind: "vault",
    requireAuthoredProtection() { check(topic, "topic publisher required"); protectAuthored = true; },
    async rebind(c) { context(c); check(topic, "only installed topic copies can rebind"); await scope(false, async s => {
      check(s.state.revision === c.revision && !s.state.pending, "complete copied file state required for rebuild");
      for (const p of c.snapshot.pages) {
        check(s.state.synced[p.slug] === fileDigest(p.body), "copied file inventory differs");
        const dest = await s.destination(p.slug);
        check(dest && await regular(dest.file) !== null, "missing working file in relocated topic copy");
      }
      await s.save();
    }, { rebind: true }); },
    async resolve(observed, confirmation, revision?: string) {
      check(confirmation === FILE_RESOLUTION, "explicit file resolution confirmation required");
      const status = await datedFileStatus(options);
      check(status.observed === observed && status.state?.pending, "saved drafts changed; inspect files-status again");
      if (revision) check(status.revision === revision && status.state.pending.revision === revision, "pending journal revision changed");
      await scope(false, async s => {
        check((await datedFileStatus(options)).observed === observed && fingerprint(s.state) === fingerprint(status.state), "pending publication changed");
        const p = s.state.pending!;
        p.approved = [...new Set([...p.approved, ...status.recovery.filter(r => r.file.endsWith(`/${p.next}.next`) || p.captures.some(id => r.file.endsWith(`/${id}.draft`))).map(r => r.digest),
          ...status.notes.filter(n => n.slug === p.slug && n.digest !== null).map(n => n.digest!)])];
        p.missingApproved = status.notes.some(n => n.slug === p.slug && n.status === "missing");
        await s.save();
      });
    },
    async enrollmentState(prepare) {
      check(topic, "topic installation required");
      await scope(prepare ? "prepare" : false, async s => {
        if (prepare) {
          check(!s.state.revision && !s.state.pending && !Object.keys(s.state.synced).length, "unexpected enrollment file state");
          await s.save();
        } else {
          check(s.state.directories?.[".git/lor-topic-files"], "private enrollment state missing");
        }
      });
    },
    async preflight(c) { context(c); await scope(false, async s => {
      check(!s.state.revision && !s.state.pending, "file adapter already installed");
      for (const p of c.snapshot.pages) { const dest = await s.destination(p.slug), bytes = dest ? await regular(dest.file) : null;
        check(bytes === null || decode(bytes) === p.body, "destination has an unrelated draft"); }
    }, { verify: topic ? c.snapshot.pages.map(p => p.slug) : [] }); },
    async install(c) { context(c); await scope(c, async s => {
      // A stale ref can name the last completed revision while the synchronized
      // hashes already belong to its successor. Never rewrite those as old files.
      if (s.state.revision === c.revision) return synchronized(s.state, c);
      const fresh = !s.state.revision && (!c.previous || c.rebuild);
      check(fresh || s.state.revision === c.parentRevision, "saved file revision is neither the publication nor its parent");
      if (s.state.pending) await complete(s, c);
      for (const p of c.snapshot.pages) {
        const target = fileDigest(p.body);
        if (s.state.synced[p.slug] === target) continue;
        check(!s.state.revision || c.changed.includes(p.slug), "file state differs from previous publication");
        const prior = fresh ? undefined : c.previous?.pages.find(q => q.slug === p.slug);
        check(!prior || !s.state.synced[p.slug] || s.state.synced[p.slug] === fileDigest(prior.body), "file base differs");
        const id = await prepare(s, p.body);
        s.state.pending = { slug: p.slug, revision: c.revision, expected: prior ? fileDigest(prior.body) : null, target, next: id, captures: [], approved: [] };
        await s.save(); await boundary?.("after-prepare"); await complete(s, c);
      }
      s.state.revision = c.revision; await s.save();
    }); },
    async verify(c) { context(c); await scope(false, async s => {
      synchronized(s.state, c);
      for (const p of c.snapshot.pages) {
        const dest = await s.destination(p.slug); if (dest) await regular(dest.file); }
      // Missing/changed visible files are drafts. Reads remain possible; writable refuses them.
    }, { verify: topic ? c.snapshot.pages.map(p => p.slug) : [] }); },
    async writable(c, slug) { context(c); await scope(false, async s => {
      if (c.sessions.some(q => q.slug === slug)) throw new Refused("file-session", "file session owns this note");
      const dest = await s.destination(slug), bytes = dest ? await regular(dest.file) : null, p = c.snapshot.pages.find(q => q.slug === slug);
      if (p ? bytes === null || decode(bytes) !== p.body : bytes !== null) throw new Refused("file-draft", "saved draft or missing file; inspect files-status before importing");
    }); },
    async importDraft(c, slug, observed) { context(c); return scope(false, async s => {
      const dest = await s.destination(slug), bytes = dest ? await regular(dest.file) : null;
      if (bytes === null || hash(bytes) !== observed) throw new Refused("file-draft-changed", "saved draft digest changed or file is missing");
      return decode(bytes);
    }); },
  };
}

/** Capture only the selected tree and private recovery state, through held directory handles.
 * Returns exact bytes; callers never follow a path found in a note or manifest. */
export async function captureDatedVault(options: VaultOptions) {
  const { repository, prefix } = options;
  let expanded = options.expanded === true;
  const topic = options.group === "topic", stateDir = topic ? "lor-topic-files" : "lor-dated-files";
  const validSlug = topic ? validInstalledTopicSlug : validDatedSlug;
  if (topic) await verifyTopicProtection(repository, prefix, [], options.expanded);
  check(path.isAbsolute(repository) && await realpath(repository) === repository &&
    /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix), "canonical vault and clean prefix required");
  const held: { h: FileHandle; name: string; id: string }[] = [];
  let savedDirectories: Record<string, string> | undefined;
  const id = (s: { dev: bigint; ino: bigint }) => `${s.dev}:${s.ino}`;
  const files = new Map<string, Buffer>();
  const pair = new Map<string, string>();
  async function directory(name: string): Promise<FileHandle | null> {
    const existing = held.find(d => d.name === name); if (existing) return existing.h;
    const parentName = path.posix.dirname(name), parent = name ? await directory(parentName === "." ? "" : parentName) : null;
    if (name && !parent) return null;
    let h: FileHandle;
    try { h = await open(name ? `${fdPath(parent!)}/${path.posix.basename(name)}` : repository, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW); }
    catch (e) { if (absent(e)) return null; throw e; }
    if (topic && name && !name.startsWith(".git")) {
      try { await lstat(`${fdPath(h)}/.git`); check(false, "nested Git directory refused"); }
      catch (e) { if (!absent(e)) { await h.close(); throw e; } }
    }
    const identity = id(await h.stat({ bigint: true }));
    held.push({ h, name, id: identity });
    check(!topic || !savedDirectories?.[name] || savedDirectories[name] === identity, "installed topic directory changed");
    return h;
  }
  async function walk(name: string) {
    const h = await directory(name); if (!h) return;
    // Lossy UTF-8 decoding can alias a second name and omit its bytes.
    for (const child of (await readdir(fdPath(h), { encoding: "buffer" })).map(decode).sort()) {
      check(child !== ".git", "nested Git metadata refused");
      const relative = `${name}/${child}`, file = `${fdPath(h)}/${child}`;
      const stat = await lstat(file);
      if (stat.isDirectory()) await walk(relative);
      else { const bytes = await regular(file, pair.get(relative)); check(bytes !== null, "file disappeared during capture"); files.set(relative, bytes); }
    }
  }
  try {
    const privateDir = await directory(`.git/${stateDir}`);
    const stateBytes = privateDir ? await regular(`${fdPath(privateDir)}/state.json`) : null;
    if (stateBytes) {
      const state = parseDatedFileState(stateBytes, prefix, topic);
      if (topic) {
        expanded ||= Object.keys(state.synced).some(validAdditionSlug) || !!state.pending && validAdditionSlug(state.pending.slug);
        if (expanded) await verifyTopicProtection(repository,prefix,[],true);
        savedDirectories = state.directories;
        check(!state.revision || !!savedDirectories, "installed topic directory inventory missing");
        for (const d of held) check(!savedDirectories?.[d.name] || savedDirectories[d.name] === d.id, "installed topic directory changed");
      }
      if (state.pending) {
        const p = state.pending, dir = await directory(path.posix.dirname(topic ? topicPath(prefix, p.slug) : `${prefix}/${p.slug}.md`));
        if (dir) {
          pair.set((topic ? topicPath(prefix, p.slug) : `${prefix}/${p.slug}.md`), `${fdPath(privateDir!)}/${p.next}.next`);
          pair.set(`.git/${stateDir}/${p.next}.next`, `${fdPath(dir)}/${path.posix.basename(p.slug)}.md`);
        }
      }
    }
    // The prefix can be a shared folder. Only the two dated directories
    // and our own recovery state belong to this writer.
    if (topic) { await walk(`${prefix}/topics`); if (expanded) await walk(`${prefix}/authored`); }
    else { await walk(`${prefix}/days`); await walk(`${prefix}/weeks`); }
    await walk(`.git/${stateDir}`);
    check(stateBytes === null ? !files.has(`.git/${stateDir}/state.json`) :
      stateBytes.equals(files.get(`.git/${stateDir}/state.json`) ?? Buffer.alloc(0)), "file state changed during capture");
    for (const name of Object.keys(savedDirectories ?? {})) check(await directory(name), "recorded topic directory missing");
    const gitDir = await directory(".git"); check(gitDir, "ordinary vault required");
    const marker = await regular(`${fdPath(gitDir)}/${topic ? "lor-topic-writer.json" : "lor-dated-writer.json"}`); check(marker, "dated marker missing");
    files.set(`.git/${topic ? "lor-topic-writer.json" : "lor-dated-writer.json"}`, marker);
    const revision = (await git(fdPath(gitDir), ["rev-parse", topic ? "refs/lor/topic-pages" : "refs/lor/dated-pages"])).toString().trim();
    const manifest = JSON.parse((await git(fdPath(gitDir), ["show", `${revision}:.lor/manifest.json`])).toString());
    const published = new Map<string, string>();
    if (topic) await verifyTopicProtection(repository, prefix, manifest.pages.map((p: { slug: string }) => p.slug), expanded);
    for (const p of manifest.pages) {
      check(validSlug(p.slug), "invalid manifest path");
      published.set(p.slug, (await git(fdPath(gitDir), ["show", `${revision}:${topic ? topicPath(prefix,p.slug) : `${prefix}/${p.slug}.md`}`])).toString("utf8"));
    }
    check(await realpath(repository) === repository, "vault moved during capture");
    for (const d of held) check(id(await lstat(path.join(repository, d.name), { bigint: true })) === d.id, "directory moved during capture");
    return { revision, manifest, published, files, directories: held.map(d => d.name).sort() };
  } finally { for (const d of held.reverse()) await d.h.close(); }
}

/** Read-only, including while writer.open refuses pending file completion. Contains private text. */
export async function datedFileStatus(options: VaultOptions) {
  const { revision, manifest, published, files } = await captureDatedVault(options);
  const stateDir = options.group === "topic" ? "lor-topic-files" : "lor-dated-files";
  const text = (bytes: Buffer) => { try { return decode(bytes); } catch { return null; } };
  const notes: { slug: string; version: number; session: FileSession | null; status: string; file: string;
    difference: { before: string; after: string | null } | null; digest: string | null; published: string; draft: string | null }[] = [];
  for (const p of manifest.pages) {
    const saved = files.get((options.group === "topic" ? topicPath(options.prefix, p.slug) : `${options.prefix}/${p.slug}.md`)), body = saved === undefined ? null : text(saved);
    notes.push({ slug: p.slug as string, version: p.head_version as number,
      session: manifest.sessions?.find((s: { slug: string }) => s.slug === p.slug) ?? null,
      status: saved === undefined ? "missing" : body === null ? "invalid-utf8" : body === published.get(p.slug) ? "clean" : "draft",
      file: (options.group === "topic" ? topicPath(options.prefix, p.slug) : `${options.prefix}/${p.slug}.md`),
      difference: body === published.get(p.slug) ? null : { before: published.get(p.slug)!, after: body },
      digest: saved === undefined ? null : byteDigest(saved), published: published.get(p.slug)!, draft: body });
  }
  const stateBytes = files.get(`.git/${stateDir}/state.json`);
  const state = stateBytes ? parseDatedFileState(stateBytes, options.prefix, options.group === "topic") : null;
  const recovery = [...files].filter(([name]) => new RegExp(`^\.git/${stateDir}/[a-f0-9-]+\.(draft|next)$`).test(name))
    .map(([file, bytes]) => ({ file, digest: byteDigest(bytes), body: text(bytes) }));
  const untracked = [...files].filter(([name]) => name.startsWith(options.prefix + "/") &&
    !notes.some(n => name === (options.group === "topic" ? topicPath(options.prefix, n.slug) : `${options.prefix}/${n.slug}.md`))).map(([file, bytes]) => ({ file, digest: byteDigest(bytes),
      action: options.group === "topic" ? "preserve this file; new topics remain SQL-owned and cannot enroll through file import" : "preserve this file; new dates must be created through LoR before explicit import" }));
  const result = { revision, notes, state, recovery, untracked }; return { ...result, observed: fingerprint(result) };
}
