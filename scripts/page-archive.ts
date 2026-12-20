// Offline page recovery rehearsal. Deliberately never imports the app's env or pool.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { z } from "zod";

class Refusal extends Error {}
// Shared immutable-object plumbing for the opt-in topic writer. No app routing or defaults.
export { Refusal as ArchiveRefusal, Page as ArchivePage, Version as ArchiveVersion, validate as validateSnapshot,
  git as archiveGit, makeTree, pinnedFiles, blob, checkConnection };
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Refusal(message);
}
const text = z.string().refine((s) => !s.includes("\0"));
// PostgreSQL UUIDs need not use an RFC version/variant (unlike z.uuid()).
const uuid = z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
const timestamp = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
const number = z.number().int().positive().max(2147483647);
const Page = z.object({
  id: uuid, slug: text, title: text, entity_id: uuid.nullable(), intent_id: uuid.nullable(),
  head_version: number, body: text, in_digest: z.boolean(), created_at: timestamp, updated_at: timestamp,
}).strict();
const Version = z.object({
  page_id: uuid, version: number, title: text, body: text, via: text,
  source_ref: text.nullable(), note: text.nullable(), created_at: timestamp,
}).strict();
type PageRow = z.infer<typeof Page>;
type VersionRow = z.infer<typeof Version>;
export interface Snapshot { pages: PageRow[]; versions: VersionRow[] }
const Manifest = z.object({
  format: z.literal("lor-page-archive-1"), source_database: text,
  pages: z.array(Page.omit({ body: true }).extend({ group: text, body_sha256: text })),
  // The head body lives only in its Markdown file, never as a second editable copy.
  versions: z.array(Version.extend({ body: text.nullable() })),
}).strict();
const digest = (body: string) => createHash("sha256").update(body, "utf8").digest("hex");
export function pageGroup(slug: string): string {
  if (["agent", "messaging-rules"].includes(slug)) return "guidance";
  if (slug === "inbox") return "inbox";
  const prefix = slug.split("/")[0];
  if (prefix === "days") return "daily";
  if (prefix === "weeks") return "weekly";
  if (prefix === "briefs") return "brief";
  if (slug === "me" || ["people", "orgs", "places", "groups", "projects", "goals", "topics", "notes"].includes(prefix!)) return "authored";
  return "unknown";
}
function pagePath(slug: string): string {
  requireThat(/^[a-z0-9][a-z0-9-]*(\/[a-z0-9-]+)*$/.test(slug), "unmappable page slug");
  // Bounded components work in ordinary editors as well as a Git tree.
  requireThat(slug.split("/").every((s) => s.length <= 240) && slug.length <= 3500, "unmappable page slug");
  return `pages/${slug}.md`;
}
function validate(snapshot: Snapshot): Snapshot {
  const pages = z.array(Page).parse(snapshot.pages);
  const versions = z.array(Version).parse(snapshot.versions);
  const ids = new Set<string>(), paths = new Set<string>(), subjects = new Set<string>();
  const byPage = new Map<string, Map<number, VersionRow>>();
  for (const v of versions) {
    const list = byPage.get(v.page_id) ?? new Map<number, VersionRow>();
    requireThat(!list.has(v.version), "duplicate history row");
    list.set(v.version, v); byPage.set(v.page_id, list);
  }
  for (const p of pages) {
    const file = pagePath(p.slug);
    requireThat(!ids.has(p.id) && !paths.has(file), "duplicate page");
    ids.add(p.id); paths.add(file);
    requireThat(!(p.entity_id && p.intent_id), "ambiguous page subject");
    const subject = p.entity_id ? `entity:${p.entity_id}` : p.intent_id ? `intent:${p.intent_id}` : null;
    if (subject) { requireThat(!subjects.has(subject), "duplicate page subject"); subjects.add(subject); }
    const list = byPage.get(p.id), head = list?.get(p.head_version);
    requireThat(head && head.title === p.title && head.body === p.body, "inconsistent page head");
    requireThat([...list!.keys()].every((v) => v <= p.head_version), "history exceeds head");
  }
  requireThat([...byPage.keys()].every((id) => ids.has(id)), "orphan history");
  return { pages: pages.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    versions: versions.sort((a, b) => a.page_id < b.page_id ? -1 : a.page_id > b.page_id ? 1 : a.version - b.version) };
}

export interface LocalDatabase { host: string; database: string; port: number }
export function localDatabase(raw: string): LocalDatabase {
  // Only this narrow URL form is supported. No URL authority, credentials, options or defaults.
  requireThat(/^postgres(?:ql)?:\/\/\/[a-z][a-z0-9_]*\?/.test(raw), "an explicit local socket database URL is required");
  const u = new URL(raw), params = [...u.searchParams];
  requireThat(!u.hostname && !u.username && !u.password && !u.port && !u.hash && /^\/[a-z][a-z0-9_]*$/.test(u.pathname), "unsupported database URL");
  requireThat(params.every(([k]) => k === "host" || k === "port") && new Set(params.map(([k]) => k)).size === params.length, "unsupported database URL options");
  const host = u.searchParams.get("host") ?? "", port = u.searchParams.get("port") ?? "5432";
  requireThat(host.startsWith("/") && path.normalize(host) === host && !/[\0,:\n\r]/.test(host), "an explicit local socket directory is required");
  requireThat(/^[1-9][0-9]*$/.test(port) && Number(port) <= 65535, "unsupported database port");
  return { host, database: u.pathname.slice(1), port: Number(port) };
}
function connect(opts: LocalDatabase, readonly: boolean) {
  return postgres({ ...opts, username: userInfo().username, password: () => "", ssl: false, max: 1,
    prepare: false, debug: false, fetch_types: false, connect_timeout: 5, idle_timeout: 5, onnotice: () => {},
    connection: { application_name: "lor-page-archive", search_path: "public", timezone: "UTC",
      default_transaction_read_only: readonly } });
}
async function checkConnection(tx: postgres.TransactionSql, opts: LocalDatabase): Promise<void> {
  // Follow directory aliases, but never a link replacing the socket file itself.
  requireThat((await lstat(path.join(opts.host, `.s.PGSQL.${opts.port}`))).isSocket(), "database socket identity mismatch");
  const [actual] = await tx`SELECT current_database() AS name, inet_server_addr() AS address,
    current_setting('port') AS port, pg_backend_pid() AS pid,
    (SELECT setting FROM pg_catalog.pg_settings WHERE name = 'unix_socket_directories') AS sockets`;
  requireThat(actual?.name === opts.database && actual.address === null && actual.port === String(opts.port), "database connection identity mismatch");
  if (actual.sockets !== null) {
    const sockets = await Promise.all(String(actual.sockets).split(",").map(async (s) => {
      // Abstract sockets have no filesystem path. Another configured directory may be gone.
      if (!path.isAbsolute(s.trim())) return null;
      try { return await realpath(s.trim()); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT" || (error as NodeJS.ErrnoException).code === "ENOTDIR") return null;
        throw error;
      }
    }));
    requireThat(sockets.includes(await realpath(opts.host)), "database socket identity mismatch");
    return;
  }
  // PG18 hides this setting from ordinary owners. Prove that this very backend
  // is reachable through the requested socket, without rights or persistent writes.
  // A fresh nonce and an absent-then-present observation rule out stale PID matches.
  const nonce = randomBytes(8), key1 = nonce.readInt32BE(0), key2 = nonce.readInt32BE(4);
  const peer = connect(opts, true);
  try {
    await peer.begin("read only", async (probe) => {
      const [identity] = await probe`SELECT current_database() AS name, inet_server_addr() AS address,
        current_setting('port') AS port, pg_backend_pid() AS pid`;
      requireThat(identity?.name === opts.database && identity.address === null && identity.port === String(opts.port) &&
        identity.pid !== actual.pid, "database connection identity mismatch");
      const observed = async () => {
        const [lock] = await probe`SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_locks
          WHERE locktype = 'advisory' AND database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = current_database())
            AND pid = ${actual.pid} AND classid = ${key1 >>> 0}::oid AND objid = ${key2 >>> 0}::oid
            AND objsubid = 2 AND mode = 'ShareLock' AND granted) AS held`;
        return lock!.held;
      };
      requireThat(!await observed(), "database socket identity mismatch");
      const [lock] = await tx`SELECT pg_catalog.pg_try_advisory_xact_lock_shared(${key1}::int, ${key2}::int) AS held`;
      requireThat(lock?.held && await observed(), "database socket identity mismatch");
    });
  } finally { await peer.end(); }
}
export type AfterPagesRead = (tx: postgres.TransactionSql) => Promise<void>;
// Text casts avoid the driver's millisecond Date conversion. No generated search column is stored.
// The full archive reads one repeatable-read snapshot. A writer holding the
// ownership lock can restrict both queries to the rows covered by that lock.
export async function readSnapshot(tx: postgres.TransactionSql, afterPages?: AfterPagesRead, pageIds?: string[]): Promise<Snapshot> {
  if (pageIds?.length === 0) return { pages: [], versions: [] };
  const pages = await tx<PageRow[]>`SELECT id, slug, title, entity_id, intent_id, head_version, body, in_digest,
    to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
    to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM public.page
    ${pageIds ? tx`WHERE id IN ${tx(pageIds)}` : tx``}`;
  await afterPages?.(tx);
  const versions = await tx<VersionRow[]>`SELECT page_id, version, title, body, via, source_ref, note,
    to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at FROM public.page_version
    ${pageIds ? tx`WHERE page_id IN ${tx(pageIds)}` : tx``}`;
  return validate({ pages, versions });
}
async function fromDatabase<T>(raw: string, read: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  const opts = localDatabase(raw), db = connect(opts, true);
  try {
    return await db.begin("isolation level repeatable read read only", async (tx) => {
      await checkConnection(tx, opts); return await read(tx);
    }) as T;
  } finally { await db.end(); }
}

// Plumbing only: never a caller's checkout, index, hooks, filters, config, replacements or remotes.
function git(repo: string | null, args: string[], input?: string | Buffer, cwd?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["--no-replace-objects", "-c", "core.hooksPath=/dev/null", "-c", "core.attributesFile=/dev/null",
      "-c", "commit.gpgSign=false", "-c", "protocol.allow=never", ...(repo ? [`--git-dir=${path.resolve(repo)}`] : []), ...args], {
      env: { PATH: process.env.PATH, LANG: "C", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_SYSTEM: "/dev/null", GIT_ATTR_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1", GIT_GRAFT_FILE: "/dev/null",
        GIT_AUTHOR_NAME: "LoR page archive", GIT_AUTHOR_EMAIL: "archive@localhost",
        GIT_COMMITTER_NAME: "LoR page archive", GIT_COMMITTER_EMAIL: "archive@localhost" },
      cwd, stdio: ["pipe", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.resume(); // Git errors can contain page paths and private repository locators.
    child.on("error", () => reject(new Refusal("local Git command failed")));
    child.stdin.on("error", () => {});
    child.on("close", (code) => code === 0 ? resolve(Buffer.concat(out)) : reject(new Refusal("local Git command failed")));
    child.stdin.end(input);
  });
}
async function makeTree(repo: string, files: Map<string, string>): Promise<string> {
  const dirs = new Map<string, Map<string, string>>(), entries: string[] = [];
  for (const [file, body] of files) {
    const slash = file.indexOf("/");
    if (slash >= 0) {
      const name = file.slice(0, slash), children = dirs.get(name) ?? new Map<string, string>();
      children.set(file.slice(slash + 1), body); dirs.set(name, children);
    } else {
      const oid = (await git(repo, ["hash-object", "-w", "--stdin"], body)).toString().trim();
      entries.push(`100644 blob ${oid}\t${file}\0`);
    }
  }
  for (const [name, children] of dirs) entries.push(`040000 tree ${await makeTree(repo, children)}\t${name}\0`);
  return (await git(repo, ["mktree", "-z"], entries.sort().join(""))).toString().trim();
}
export async function exportArchive(source: string, destination: string, afterPages?: AfterPagesRead) {
  const opts = localDatabase(source);
  const snapshot = await fromDatabase(source, (tx) => readSnapshot(tx, afterPages));
  const files = new Map(snapshot.pages.map((p) => [pagePath(p.slug), p.body]));
  const manifest: z.infer<typeof Manifest> = {
    format: "lor-page-archive-1", source_database: opts.database,
    pages: snapshot.pages.map(({ body, ...p }) => ({ ...p, group: pageGroup(p.slug), body_sha256: digest(body) })),
    versions: snapshot.versions.map((v) => ({ ...v, body: snapshot.pages.some((p) => p.id === v.page_id && p.head_version === v.version) ? null : v.body })),
  };
  files.set("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  // The operator owns the parent. Claim the name once. Never remove it
  // on failure: it may already belong to someone else.
  // A trailing slash makes even lstat follow a final symlink.
  destination = destination.replace(/\/+$/, "") || "/";
  await mkdir(destination, { mode: 0o700 });
  const dir = await open(destination, constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const original = await dir.stat({ bigint: true });
    const checkLocation = async () => {
      const current = await lstat(destination, { bigint: true });
      requireThat(current.dev === original.dev && current.ino === original.ino, "archive directory moved");
    };
    // Anchor every Git write on the Linux server to the open directory.
    // Git children have separate descriptor tables, so name the parent's.
    const repo = process.platform === "linux" ? `/proc/${process.pid}/fd/${dir.fd}` : destination;
    await git(null, ["init", "--bare", "--template=", "--initial-branch=pages", "."], undefined, repo);
    await checkLocation();
    const tree = await makeTree(repo, files);
    const revision = (await git(repo, ["commit-tree", tree], "LoR page snapshot\n")).toString().trim();
    await checkLocation();
    await git(repo, ["update-ref", "refs/heads/pages", revision, "0".repeat(40)]);
    await checkLocation();
    return { revision, pages: snapshot.pages.length, versions: snapshot.versions.length };
  } finally { await dir.close(); }
}
interface TreeFile { oid: string }
async function pinnedFiles(repo: string, revision: string): Promise<Map<string, TreeFile>> {
  requireThat(/^[a-f0-9]{40}$/.test(revision), "a full pinned commit ID is required");
  requireThat((await git(repo, ["cat-file", "-t", revision])).toString().trim() === "commit", "revision is not a commit");
  const list = (await git(repo, ["ls-tree", "-rzt", "--full-tree", revision])).toString("utf8").split("\0").filter(Boolean);
  const files = new Map<string, TreeFile>(), directories = new Set<string>();
  for (const entry of list) {
    const match = /^(100644 blob|040000 tree) ([a-f0-9]{40})\t([^\0]+)$/.exec(entry);
    requireThat(match && !files.has(match[3]!) && !directories.has(match[3]!), "archive contains nonregular or duplicate files");
    if (match[1] === "040000 tree") directories.add(match[3]!);
    else files.set(match[3]!, { oid: match[2]! });
  }
  requireThat([...directories].every((dir) => [...files.keys()].some((file) => file.startsWith(`${dir}/`))), "archive contains unexpected empty directories");
  return files;
}
async function blob(repo: string, file: TreeFile): Promise<string> {
  const bytes = await git(repo, ["cat-file", "blob", file.oid]);
  const body = bytes.toString("utf8");
  requireThat(Buffer.from(body, "utf8").equals(bytes) && !body.includes("\0"), "archive text is not PostgreSQL UTF-8 text");
  return body;
}
async function loadArchive(repo: string, revision: string) {
  const files = await pinnedFiles(repo, revision), meta = files.get("manifest.json");
  requireThat((await git(repo, ["rev-list", "--parents", "-n", "1", revision])).toString().trim() === revision, "baseline must be the original root snapshot");
  requireThat(meta, "archive metadata is missing");
  const manifest = Manifest.parse(JSON.parse(await blob(repo, meta)));
  requireThat(/^[a-z][a-z0-9_]*$/.test(manifest.source_database), "invalid source identity");
  const pages: PageRow[] = [];
  for (const { group, body_sha256, ...p } of manifest.pages) {
    const file = files.get(pagePath(p.slug));
    requireThat(file && group === pageGroup(p.slug), "archive page inventory differs");
    const body = await blob(repo, file);
    requireThat(digest(body) === body_sha256, "archive body differs from snapshot metadata");
    pages.push({ ...p, body });
  }
  requireThat(files.size === pages.length + 1, "archive has unexpected files");
  const byId = new Map(pages.map((p) => [p.id, p]));
  const versions = manifest.versions.map((v) => {
    const p = byId.get(v.page_id), head = p?.head_version === v.version;
    requireThat(head ? v.body === null : typeof v.body === "string", "invalid head body marker");
    return { ...v, body: head ? p!.body : v.body! };
  });
  return { snapshot: validate({ pages, versions }), source: manifest.source_database, files };
}
export async function compareArchive(source: string, repo: string, baseline: string) {
  const archive = await loadArchive(repo, baseline);
  await fromDatabase(source, async (tx) => {
    requireThat(isDeepStrictEqual(await readSnapshot(tx), archive.snapshot), "database differs from pinned snapshot");
  });
  return { pages: archive.snapshot.pages.length, versions: archive.snapshot.versions.length };
}
async function inTarget<T>(target: string, source: string, write: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  const opts = localDatabase(target);
  requireThat(/^[a-z][a-z0-9_]*_test$/.test(opts.database) && opts.database !== source, "recovery requires a separate database ending in _test");
  const db = connect(opts, false);
  try {
    return await db.begin(async (tx) => {
      await checkConnection(tx, opts);
      // Block ordinary page writers and subject deletion throughout comparison and writing.
      await tx`LOCK TABLE public.entity, public.intent IN SHARE MODE`;
      await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
      return await write(tx);
    }) as T;
  } finally { await db.end(); }
}
async function insertVersion(tx: postgres.TransactionSql, v: VersionRow) {
  // OID 25 binds text: a timestamp-typed parameter would pass through Date and lose microseconds.
  await tx`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
    VALUES (${v.page_id}, ${v.version}, ${v.title}, ${v.body}, ${v.via}, ${v.source_ref}, ${v.note}, ${tx.typed(v.created_at, 25)}::timestamptz)`;
}
export async function restoreArchive(target: string, repo: string, baseline: string) {
  const { snapshot, source } = await loadArchive(repo, baseline);
  return await inTarget(target, source, async (tx) => {
    const [counts] = await tx`SELECT (SELECT count(*) FROM public.page) + (SELECT count(*) FROM public.page_version) AS n`;
    requireThat(counts?.n === "0", "recovery page tables must be empty, including seeds");
    for (const p of snapshot.pages) {
      await tx`INSERT INTO public.page (id, slug, title, entity_id, intent_id, head_version, body, in_digest, created_at, updated_at)
        VALUES (${p.id}, ${p.slug}, ${p.title}, ${p.entity_id}, ${p.intent_id}, ${p.head_version}, ${p.body}, ${p.in_digest}, ${tx.typed(p.created_at, 25)}::timestamptz, ${tx.typed(p.updated_at, 25)}::timestamptz)`;
    }
    for (const v of snapshot.versions) await insertVersion(tx, v);
    requireThat(isDeepStrictEqual(await readSnapshot(tx), snapshot), "restored snapshot validation failed");
    return { pages: snapshot.pages.length, versions: snapshot.versions.length };
  });
}
export async function applyArchive(target: string, repo: string, baseline: string, revision: string) {
  const archive = await loadArchive(repo, baseline), later = await pinnedFiles(repo, revision);
  await git(repo, ["merge-base", "--is-ancestor", baseline, revision]);
  requireThat(later.size === archive.files.size && [...archive.files.keys()].every((name) => later.has(name)), "later revision changes archive structure");
  requireThat(later.get("manifest.json")?.oid === archive.files.get("manifest.json")!.oid, "later revision changes archive metadata");
  const changes: { page: PageRow; body: string }[] = [];
  for (const p of archive.snapshot.pages) {
    const name = pagePath(p.slug), file = later.get(name)!;
    if (file.oid !== archive.files.get(name)!.oid) changes.push({ page: p, body: await blob(repo, file) });
  }
  return await inTarget(target, archive.source, async (tx) => {
    requireThat(isDeepStrictEqual(await readSnapshot(tx), archive.snapshot), "recovery target changed since snapshot");
    const [time] = await tx`SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at`;
    const expected = structuredClone(archive.snapshot);
    for (const { page, body } of changes) {
      requireThat(page.head_version < 2147483647, "page version limit reached");
      const version: VersionRow = { page_id: page.id, version: page.head_version + 1, title: page.title, body,
        via: "git-import", source_ref: null, note: `Git import ${revision} (snapshot ${baseline})`, created_at: time!.at };
      await insertVersion(tx, version);
      await tx`UPDATE public.page SET body = ${body}, head_version = ${version.version}, updated_at = ${tx.typed(version.created_at, 25)}::timestamptz WHERE id = ${page.id}`;
      Object.assign(expected.pages.find((p) => p.id === page.id)!, { body, head_version: version.version, updated_at: version.created_at });
      expected.versions.push(version);
    }
    requireThat(isDeepStrictEqual(await readSnapshot(tx), validate(expected)), "applied snapshot validation failed");
    return { changed: changes.length, revision };
  });
}

const USAGE = `Offline page archive (no app env file, migrations, seeds, services or remote writes)
  pnpm exec tsx scripts/page-archive.ts export --source URL --out NEW_BARE_DIRECTORY
  pnpm exec tsx scripts/page-archive.ts compare --source URL --repo BARE_DIRECTORY --baseline FULL_COMMIT_ID
  pnpm exec tsx scripts/page-archive.ts restore --target URL --repo BARE_DIRECTORY --baseline FULL_COMMIT_ID
  pnpm exec tsx scripts/page-archive.ts apply --target URL --repo BARE_DIRECTORY --baseline FULL_COMMIT_ID --revision FULL_COMMIT_ID
URL: postgres:///name?host=/absolute/socket/directory[&port=5432]
Recovery requires a separate, explicitly provisioned name ending in _test.
Only pinned committed bodies count. Working drafts and indexes are left alone.
Keep the export's commit ID separately as the trusted baseline. See docs/page-archive.md.
`;
async function main(args: string[]) {
  if (args.length === 1 && args[0] === "--help") { process.stdout.write(USAGE); return; }
  const [command, ...rest] = args;
  const flags: Record<string, string> = {};
  requireThat(rest.length % 2 === 0, "each option needs a value; use --help");
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i]!, value = rest[i + 1]!;
    requireThat(name.startsWith("--") && !value.startsWith("--") && !Object.hasOwn(flags, name), "ambiguous options; use --help");
    flags[name] = value;
  }
  const options = { export: ["--source", "--out"], compare: ["--source", "--repo", "--baseline"],
    restore: ["--target", "--repo", "--baseline"], apply: ["--target", "--repo", "--baseline", "--revision"] };
  requireThat(command && Object.hasOwn(options, command), "choose export, compare, restore or apply; use --help");
  const required = options[command as keyof typeof options];
  requireThat(required.length === Object.keys(flags).length && required.every((k) => Boolean(flags[k])), "missing or unsupported options; use --help");
  const result = command === "export" ? await exportArchive(flags["--source"]!, flags["--out"]!)
    : command === "compare" ? await compareArchive(flags["--source"]!, flags["--repo"]!, flags["--baseline"]!)
    : command === "restore" ? await restoreArchive(flags["--target"]!, flags["--repo"]!, flags["--baseline"]!)
    : await applyArchive(flags["--target"]!, flags["--repo"]!, flags["--baseline"]!, flags["--revision"]!);
  process.stdout.write(JSON.stringify(result) + "\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    // Never print driver/Git/Zod errors: they can contain bodies, subjects, URLs and private paths.
    process.stderr.write(`page-archive: ${error instanceof Refusal ? error.message : "operation failed; check local inputs and database prerequisites"}\n`);
    process.exitCode = 1;
  });
}
