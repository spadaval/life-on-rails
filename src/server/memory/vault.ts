// The vault: a folder of Markdown files that are the original of every note except
// morning briefs and the phone inbox. The `page` table is an index of it, for search,
// links and history. A file changed by any program is read back on the next request;
// a change made in LoR is written to its file before the transaction commits, so the
// index is never ahead of the files. Empty LOR_VAULT_DIR turns this off, and pages
// then live in Postgres alone.
import { isUtf8 } from "node:buffer";
import { randomUUID } from "node:crypto";
import { type Dirent, type Stats } from "node:fs";
import { lstat, mkdir, open, readFile, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Sql, type Tx, parseDatabaseUrl } from "../../db/client.js";
import { uuidv7 } from "../../shared/ids.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { BadInput, Refused } from "../errors.js";
import { git } from "../git.js";
import { errorMessage, log } from "../log.js";
import { type Header, joinNote, setHeader, splitNote } from "./noteFile.js";
import { writeVersion } from "./versions.js";

/** Folders read from the vault, and the slug prefix each one gets. */
export const NOTE_FOLDERS = { "Journal/days": "days/", "Journal/weeks": "weeks/", Wiki: "" } as const;

/** Serializes everything that compares a file with its index row. */
const LOCK = 0x4c6f5256;

export function vaultRoot(): string | null {
  const root = env.LOR_VAULT_DIR.trim();
  if (!root) return null;
  // Tests and the demo load the real env file but use the test database. They must
  // never write fictional pages into the owner's notes.
  if (parseDatabaseUrl(env.DATABASE_URL).database.endsWith("_test") && !root.startsWith(tmpdir() + path.sep)) return null;
  if (!path.isAbsolute(root)) throw new Error("LOR_VAULT_DIR must be an absolute path");
  return root;
}

/** Morning briefs are generated and the inbox takes phone captures; both stay in Postgres. */
const inVault = (slug: string) => slug !== "inbox" && !slug.startsWith("briefs/");

/** Where LoR puts a page it creates. */
function defaultFile(slug: string): string {
  return /^(days|weeks)\//.test(slug) ? `Journal/${slug}.md` : `Wiki/${slug}.md`;
}

/** A file made in another editor can have any name; its slug is that name in LoR's alphabet. */
function slugOfFile(file: string): string {
  const [folder, prefix] = Object.entries(NOTE_FOLDERS).find(([f]) => file.startsWith(`${f}/`))!;
  const parts = file.slice(folder.length + 1, -3).split("/").map((part) =>
    part.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "note");
  return prefix + parts.join("/");
}

const missing = (err: unknown) => ["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "");

async function readText(root: string, file: string): Promise<string | null> {
  let bytes: Buffer;
  try {
    if (!(await lstat(path.join(root, file))).isFile()) return null;
    bytes = await readFile(path.join(root, file));
  } catch (err) {
    if (missing(err)) return null;
    throw err;
  }
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error("not plain UTF-8 text");
  return bytes.toString("utf8");
}

/** Every note file, with a key that changes when the file does. */
async function scan(root: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const walk = async (folder: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(path.join(root, folder), { withFileTypes: true });
    } catch (err) {
      if (missing(err)) return;
      throw err;
    }
    await Promise.all(entries.map(async (e) => {
      if (e.name.startsWith(".")) return;
      const file = `${folder}/${e.name}`;
      if (e.isDirectory()) return walk(file);
      if (!e.isFile() || !e.name.endsWith(".md")) return;
      let s: Stats;
      try {
        s = await lstat(path.join(root, file));
      } catch (err) {
        if (missing(err)) return;
        throw err;
      }
      found.set(file, `${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`);
    }));
  };
  await Promise.all(Object.keys(NOTE_FOLDERS).map(walk));
  return found;
}

// ---- files into the index ----

interface Indexed {
  id: string;
  slug: string;
  title: string;
  body: string;
  file: string | null;
  entity_id: string | null;
  intent_id: string | null;
  in_digest: boolean;
}

const ENTITY_KINDS = ["person", "org", "place", "thing", "group"];
const INTENT_KINDS = ["goal", "project", "habit", "metric", "task"];
const SUBJECT_KINDS = [...ENTITY_KINDS, ...INTENT_KINDS];

interface Link {
  entity_id: string | null;
  intent_id: string | null;
  problem?: string;
}

/**
 * What the note says it is about: `person: Ada Example` or the subject's id. No
 * line, no subject. A subject that cannot be linked is a problem
 * to report, never a reason to leave the text out.
 */
async function subjectOf(tx: Tx, header: Header, now: Pick<Indexed, "entity_id" | "intent_id"> & { id?: string }): Promise<Link> {
  const keep = { entity_id: now.entity_id, intent_id: now.intent_id };
  const kind = SUBJECT_KINDS.find((k) => header.values.get(k)?.trim());
  if (!kind) return { entity_id: null, intent_id: null };
  const value = header.values.get(kind)!.trim();
  const isEntity = ENTITY_KINDS.includes(kind);
  const rows = isEntity
    ? await tx<{ id: string }[]>`SELECT id FROM entity WHERE kind = ${kind} AND (id::text = ${value} OR lower(name) = lower(${value}))`
    : await tx<{ id: string }[]>`SELECT id FROM intent WHERE type = ${kind} AND (id::text = ${value} OR lower(title) = lower(${value}))`;
  const current = isEntity ? now.entity_id : now.intent_id;
  if (rows.some((r) => r.id === current)) return keep;
  if (rows.length !== 1) {
    // An already linked subject may only have been renamed since the line was written.
    if (now.entity_id || now.intent_id) return keep;
    return { ...keep, problem: rows.length ? `more than one ${kind} is called "${value}"; use the id instead` : `no ${kind} is called "${value}"` };
  }
  const id = rows[0]!.id;
  const [other] = await tx<{ slug: string }[]>`
    SELECT slug FROM page WHERE (entity_id = ${id} OR intent_id = ${id}) AND id IS DISTINCT FROM ${now.id ?? null}::uuid`;
  if (other) return { ...keep, problem: `${other.slug} is already the page about ${value}` };
  return isEntity ? { entity_id: id, intent_id: null } : { entity_id: null, intent_id: id };
}

/** Make the index agree with one file. The caller holds the lock. */
async function importFile(tx: Tx, root: string, file: string): Promise<{ changed: boolean; problem?: string }> {
  const text = await readText(root, file);
  if (text === null) return { changed: false };
  const { header, body } = splitNote(text);
  let slug = slugOfFile(file);
  if (!inVault(slug)) throw new Error(`the name ${slug} belongs to a page LoR keeps itself; rename the file`);
  let [page] = await tx<Indexed[]>`
    SELECT id, slug, title, body, file, entity_id, intent_id, in_digest FROM page WHERE file = ${file} FOR UPDATE`;
  if (page) slug = page.slug;
  else {
    const [taken] = await tx<Indexed[]>`
      SELECT id, slug, title, body, file, entity_id, intent_id, in_digest FROM page WHERE slug = ${slug} FOR UPDATE`;
    if (taken?.file && (await readText(root, taken.file)) !== null) throw new Error(`${taken.file} already has the page name ${slug}`);
    page = taken ?? await movedPage(tx, root, body);
  }
  const heading = /^#\s+(.+?)\s*$/m.exec(body)?.[1];
  // A program that replaced the whole file dropped lines it did not know about. The file gets
  // them back, so it stays the original; taking out one line is a change like any other.
  const dropped = header.bare && page && (page.entity_id || page.intent_id || page.in_digest) ? page : null;
  const title = header.values.get("title")?.trim() || dropped?.title || heading || path.basename(file, ".md");
  const link: Link = dropped ? { entity_id: dropped.entity_id, intent_id: dropped.intent_id } : await subjectOf(tx, header, page ?? { entity_id: null, intent_id: null });
  const digest = dropped?.in_digest ?? header.values.get("digest") === "true";
  const at = clockNow();
  if (!page) {
    const id = uuidv7();
    await tx`INSERT INTO page (id, slug, title, file, entity_id, intent_id, in_digest, head_version, body, created_at, updated_at)
      VALUES (${id}, ${slug}, ${title}, ${file}, ${link.entity_id}, ${link.intent_id}, ${digest}, 0, '', ${at}, ${at})`;
    await writeVersion(tx, id, { title, body, via: "file" });
    return { changed: true, problem: link.problem };
  }
  const edited = page.title !== title || page.body !== body;
  const rest = page.file !== file || page.slug !== slug || page.in_digest !== digest
    || page.entity_id !== link.entity_id || page.intent_id !== link.intent_id;
  if (rest) {
    await tx`UPDATE page SET file = ${file}, slug = ${slug}, entity_id = ${link.entity_id}, intent_id = ${link.intent_id}, in_digest = ${digest}
      WHERE id = ${page.id}`;
  }
  if (edited) await writeVersion(tx, page.id, { title, body, via: "file" });
  if (dropped) await finishVaultWrite(tx, { root, before: new Map([[file, text]]) }, [slug]);
  return { changed: edited || rest, problem: link.problem };
}

/** A new file with the text of a page whose own file is gone is that page, renamed. */
async function movedPage(tx: Tx, root: string, body: string): Promise<Indexed | undefined> {
  if (!body.trim()) return undefined;
  const same = await tx<Indexed[]>`
    SELECT id, slug, title, body, file, entity_id, intent_id, in_digest FROM page
    WHERE file IS NOT NULL AND body = ${body} FOR UPDATE`;
  for (const p of same) if ((await readText(root, p.file!)) === null) return p;
  return undefined;
}

// What the last pass saw. Only a hint about which files to read: a restart re-reads them all.
let seen = new Map<string, string>();
let gone = new Set<string>();
const problems = new Map<string, string>();
let running: Promise<number> | null = null;

async function importChanged(db: Sql, root: string): Promise<number> {
  const files = await scan(root);
  let imported = 0;
  for (const file of problems.keys()) if (!files.has(file)) problems.delete(file);
  for (const [file, key] of files) {
    if (seen.get(file) === key) continue;
    try {
      const { changed, problem } = await db.begin(async (tx) => {
        await lockVault(tx);
        return importFile(tx, root, file);
      });
      if (changed) imported++;
      if (problem) problems.set(file, problem);
      else problems.delete(file);
    } catch (err) {
      // One unreadable file must not hide the rest. The job reports it until it is fixed.
      problems.set(file, errorMessage(err));
    }
    seen.set(file, key);
  }
  for (const file of seen.keys()) if (!files.has(file)) seen.delete(file);
  return imported;
}

/** Read back what other programs changed. Cheap when nothing did: one stat per file. */
export async function syncVault(db: Sql): Promise<number> {
  const root = vaultRoot();
  if (!root) return 0;
  running ??= importChanged(db, root).finally(() => { running = null; });
  return running;
}

/** Before a request is answered. An unreadable vault still leaves the last index to read. */
export async function freshVault(db: Sql): Promise<void> {
  try {
    await syncVault(db);
  } catch (err) {
    log("error", "the notes folder could not be read", { err: errorMessage(err) });
  }
}

/** A renamed person or project keeps its page when the index is rebuilt: the file gets the new name. */
async function renameSubjects(db: Sql, root: string): Promise<void> {
  const linked = await db<{ slug: string; file: string; id: string; name: string }[]>`
    SELECT p.slug, p.file, coalesce(e.id, i.id) AS id, coalesce(e.name, i.title) AS name
    FROM page p LEFT JOIN entity e ON e.id = p.entity_id LEFT JOIN intent i ON i.id = p.intent_id
    WHERE p.file IS NOT NULL AND (e.id IS NOT NULL OR i.id IS NOT NULL)`;
  for (const p of linked) {
    // A file that cannot be read is already in `problems`.
    if (problems.has(p.file)) continue;
    const text = await readText(root, p.file);
    if (text === null) continue;
    const { values } = splitNote(text).header;
    const named = SUBJECT_KINDS.map((k) => values.get(k)?.trim()).find(Boolean);
    if (named === p.id || named?.toLowerCase() === p.name.toLowerCase()) continue;
    await db.begin(async (tx) => finishVaultWrite(tx, await beginVaultWrite(tx, [p.slug]), [p.slug]));
  }
}

/**
 * Why missing files do not mean deleted notes, or null. A page takes its history with it, so
 * an unmounted folder or another Git branch must never look like the owner deleting notes.
 */
async function notDeletions(root: string, absent: string[], total: number): Promise<string | null> {
  for (const folder of Object.keys(NOTE_FOLDERS)) {
    if (!absent.some((file) => file.startsWith(`${folder}/`))) continue;
    if (!(await lstat(path.join(root, folder)).catch(() => null))) return `the folder ${folder} is missing`;
  }
  if (await lstat(path.join(root, ".git")).catch(() => null)) {
    const branch = (await git(root, ["branch", "--show-current"])).trim();
    if (branch !== "main") return `the repository is on ${branch || "no branch"}, not main`;
  }
  return absent.length > 5 && absent.length * 2 > total ? "more than half of the notes are gone at once" : null;
}

/**
 * The minute's job: everything above, plus deletions. Editors replace a file by removing
 * it first, so a page goes only when its file was already missing the last time.
 */
export async function vaultJob(db: Sql): Promise<{ imported: number; exported: number; removed: number }> {
  const root = vaultRoot();
  if (!root) return { imported: 0, exported: 0, removed: 0 };
  // A name or a subject that was taken may be free now, so files with a problem are read again.
  for (const file of problems.keys()) seen.delete(file);
  const imported = await syncVault(db);
  const exported = await exportPages(db);
  await renameSubjects(db, root);
  const removed = await db.begin(async (tx) => {
    await lockVault(tx);
    const pages = await tx<{ id: string; file: string }[]>`SELECT id, file FROM page WHERE file IS NOT NULL`;
    const absent: typeof pages[number][] = [];
    for (const p of pages) {
      try {
        await lstat(path.join(root, p.file));
      } catch (err) {
        if (!missing(err)) throw err;
        absent.push(p);
      }
    }
    const reason = absent.length ? await notDeletions(root, absent.map((p) => p.file), pages.length) : null;
    if (reason) {
      gone.clear();
      throw new Error(`${absent.length} of ${pages.length} note files are missing from ${root}, but ${reason}: nothing was removed from LoR`);
    }
    const confirmed = absent.filter((p) => gone.has(p.file));
    gone = new Set(absent.map((p) => p.file));
    if (confirmed.length) await tx`DELETE FROM page WHERE id IN ${tx(confirmed.map((p) => p.id))}`;
    return confirmed.length;
  });
  if (problems.size) throw new Error([...problems].map(([file, problem]) => `${file}: ${problem}`).join("; "));
  return { imported, exported, removed };
}

/** Give every page that has no file one: the first run with a vault. */
export async function exportPages(db: Sql): Promise<number> {
  if (!vaultRoot()) return 0;
  const pages = await db<{ slug: string }[]>`SELECT slug FROM page WHERE file IS NULL AND slug <> 'inbox' AND slug NOT LIKE 'briefs/%' ORDER BY slug`;
  for (const { slug } of pages) {
    await db.begin(async (tx) => finishVaultWrite(tx, await beginVaultWrite(tx, [slug]), [slug]));
  }
  return pages.length;
}

// ---- the index into files ----

async function lockVault(tx: Tx): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(${LOCK})`;
}

/** The files of the pages about to change, as they were when the write began. */
export type VaultWrite = { root: string; before: Map<string, string | null> } | null;

/**
 * Start a write: hold the lock, and take in any edit made to these files first, so a
 * caller who read the older text is refused as stale like any other.
 */
export async function beginVaultWrite(tx: Tx, slugs: string[]): Promise<VaultWrite> {
  const root = vaultRoot();
  const mine = slugs.filter(inVault);
  if (!root || !mine.length) return null;
  await lockVault(tx);
  const before: NonNullable<VaultWrite>["before"] = new Map();
  for (const slug of mine) {
    if (slugOfFile(defaultFile(slug)) !== slug) throw new BadInput(`bad slug ${JSON.stringify(slug)}: a part may not be empty, or start or end with "-"`);
    const [page] = await tx<{ file: string | null }[]>`SELECT file FROM page WHERE slug = ${slug}`;
    const file = page?.file ?? defaultFile(slug);
    try {
      await importFile(tx, root, file);
      before.set(file, await readText(root, file));
    } catch (err) {
      if (err instanceof BadInput || err instanceof Refused) throw err;
      throw new Refused("note-file", `${file}: ${errorMessage(err)}`);
    }
  }
  return { root, before };
}

/** Last step before the commit: put the pages' new text in their files. */
export async function finishVaultWrite(tx: Tx, write: VaultWrite, slugs: string[]): Promise<void> {
  if (!write) return;
  for (const slug of slugs.filter(inVault)) {
    const [page] = await tx<(Indexed & { subject_kind: string | null; subject: string | null; shared: boolean })[]>`
      SELECT p.*, coalesce(e.kind::text, i.type::text) AS subject_kind, coalesce(e.name, i.title) AS subject,
        CASE WHEN e.id IS NOT NULL THEN (SELECT count(*) > 1 FROM entity o WHERE o.kind = e.kind AND lower(o.name) = lower(e.name))
             ELSE (SELECT count(*) > 1 FROM intent o WHERE o.type = i.type AND lower(o.title) = lower(i.title)) END AS shared
      FROM page p LEFT JOIN entity e ON e.id = p.entity_id LEFT JOIN intent i ON i.id = p.intent_id
      WHERE p.slug = ${slug}`;
    if (!page) continue;
    const file = page.file ?? defaultFile(slug);
    const before = write.before.get(file) ?? null;
    const { header } = splitNote(before ?? "");
    setHeader(header, "title", page.title);
    for (const kind of SUBJECT_KINDS) {
      if (kind === page.subject_kind) setHeader(header, kind, page.shared ? (page.entity_id ?? page.intent_id)! : page.subject!);
      else setHeader(header, kind, null);
    }
    setHeader(header, "digest", page.in_digest ? "true" : null);
    if (!page.file) await tx`UPDATE page SET file = ${file} WHERE id = ${page.id}`;
    const text = joinNote(header, page.body);
    if (text !== before) await replaceFile(write.root, file, before, text);
  }
}

async function replaceFile(root: string, file: string, before: string | null, text: string): Promise<void> {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  const staged = path.join(path.dirname(target), `.lor-${randomUUID()}.tmp`);
  try {
    // A file that has just gone is caught by the comparison below.
    const mode = await lstat(target).then((s) => s.mode & 0o777, () => 0o644);
    const handle = await open(staged, "wx", mode);
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if ((await readText(root, file)) !== before) {
      throw new Refused("stale-base", `${file} was just changed by another program: read it again and reapply`);
    }
    await rename(staged, target);
  } finally {
    await rm(staged, { force: true });
  }
}
