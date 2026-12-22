// What LoRA, the voice assistant, reads: any note, and how today stands. The search
// covers every Markdown file in the vault, not only the folders LoR keeps as pages,
// and ranks by words, since a spoken question rarely has a note's exact phrase.
// Read-only. Served at /device/voice/, to the owner's own devices.
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { Tx } from "../db/client.js";
import { env } from "./env.js";
import { BadInput, NotFound } from "./errors.js";
import { git } from "./git.js";
import { getContext } from "./memory/context.js";
import { splitNote } from "./memory/noteFile.js";
import { readPage } from "./memory/pages.js";
import "./memory/todaySection.js"; // Sections print in import order, the same here as in api/v1.ts.
import "./memory/peopleSection.js";
import { vaultRoot } from "./memory/vault.js";
import "./memory/worldSections.js";

const NOTES = 8;
/** Briefs and the inbox get places of their own, so neither a month of briefs nor the vault crowds the other out. */
const PAGES = 3;
const EXCERPT_LINES = 3;
const LINE_CHARS = 300;
/** One read's share of a long note; `next` says where the rest starts. */
const PART_CHARS = 16_000;

/** Too common to tell notes apart, and frequent in spoken questions. */
const COMMON = new Set("a about an and any are as at be did do does for from had has have how i in is it its me my of on or our that the there this to was we were what when where which who why will with you your".split(" "));

export interface VoiceNote {
  /** What `voiceNote` takes: a file in the vault, or a page's slug when it has no file. */
  path: string;
  title: string;
  /** The lines that match best. */
  excerpt: string;
  modified: string;
  /** Where the owner can open it in a browser. A path is on LoR itself. */
  url: string | null;
}

/** `id` is a file in the vault or a page's slug, and is searched as part of the name. */
interface Doc { id: string; title: string; text: string; modified: Date }

/** Markdown the owner keeps: hidden folders are left out, except Atelier's program records. */
async function vaultFiles(root: string): Promise<string[]> {
  const listed = await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.md"]);
  return [...new Set(listed.split("\0").filter(Boolean))]
    .filter((file) => !file.replace(/^\.atelier\/work\//, "").split("/").some((part) => part.startsWith(".")));
}

async function readFileAt(root: string, file: string): Promise<Doc | null> {
  const at = path.join(root, file);
  try {
    const stat = await lstat(at);
    // The file or a folder above it may be a link out of the vault.
    if (!stat.isFile() || await realpath(at) !== path.join(await realpath(root), file)) return null;
    const text = await readFile(at, "utf8");
    return { id: file, title: titleOf(file, text), text, modified: stat.mtime };
  } catch (err) {
    // A deleted or moved file is still listed until that is committed.
    if (["ENOENT", "ENOTDIR"].includes((err as NodeJS.ErrnoException).code ?? "")) return null;
    throw err;
  }
}

async function readVault(root: string): Promise<Doc[]> {
  const files = await Promise.all((await vaultFiles(root)).map((file) => readFileAt(root, file)));
  return files.filter((f) => f !== null);
}

/** With a vault, a page is read from its file, under the vault's rules. Only briefs and the inbox have none. */
const withoutFile = (slug: string) => slug === "inbox" || slug.startsWith("briefs/");

const readPages = async (db: Tx, vault: boolean): Promise<Doc[]> => await db<Doc[]>`
  SELECT slug AS id, title, body AS text, updated_at AS modified FROM page
  WHERE ${!vault} OR slug = 'inbox' OR slug LIKE 'briefs/%'`;

/** Goals, tasks, projects and habits (without a row's id, whose digits a question could match), then people and the rest LoR knows by name. */
const readOthers = async (db: Tx): Promise<(Doc & { kind: string })[]> => await db<(Doc & { kind: string })[]>`
  SELECT 'intent' AS kind, '' AS id, title, concat_ws(' · ', type::text, status::text, description) AS text, updated_at AS modified
  FROM intent WHERE NOT system AND status <> 'archived'
  UNION ALL
  SELECT 'entity', '', e.name, concat_ws(' · ', e.kind, nullif(array_to_string(e.aliases, ', '), ''),
    (SELECT string_agg(i.value, ', ') FROM entity_identifier i WHERE i.entity_id = e.id)), e.updated_at
  FROM entity e`;

const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function searchWords(q: string): string[] {
  const words = [...new Set(plain(q).match(/[\p{L}\p{N}]+/gu) ?? [])];
  const telling = words.filter((w) => !COMMON.has(w));
  // "boats" also finds "boat": words match from their start.
  return (telling.length ? telling : words).map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w));
}

/** A word where it starts, so "over" is not found in "recover". The words hold only letters and digits. */
const startOf = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${w}`, "gu");

function titleOf(file: string, text: string): string {
  const { header, body } = splitNote(text);
  return header.values.get("title") || /^# +(.+)$/m.exec(body)?.[1]?.trim() || path.basename(file, ".md");
}

/** What holds the most, and the rarest, of the words; words in the name or title count for more. */
export function rank<D extends Doc>(from: D[], q: string, limit: number): (D & { excerpt: string })[] {
  const words = searchWords(q);
  if (!words.length) return [];
  const found = words.map(startOf);
  const docs = from.map((doc) => {
    const text = plain(doc.text);
    const name = plain(`${doc.id} ${doc.title}`);
    return { doc, text, counts: found.map((w) => (text.match(w) ?? []).length), named: found.map((w) => name.match(w) !== null) };
  });
  const rarity = words.map((_, i) => Math.log(1 + docs.length / (1 + docs.filter((d) => d.counts[i] || d.named[i]).length)));
  const phrase = plain(q).trim();
  return docs
    .map((d) => {
      let score = 0;
      rarity.forEach((rare, i) => {
        if (d.counts[i]) score += rare * (1 + Math.log(d.counts[i]!) / 4);
        if (d.named[i]) score += rare * 1.5;
      });
      if (words.length > 1 && score && d.text.includes(phrase)) score *= 1.5;
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.d.doc.modified.getTime() - a.d.doc.modified.getTime())
    .slice(0, limit)
    .map(({ d }) => ({ ...d.doc, excerpt: excerptOf(d.doc.text, found) }));
}

function excerptOf(text: string, words: RegExp[]): string {
  return text.split("\n")
    .map((line, i) => ({ line, i, plain: plain(line) }))
    .map((l) => ({ ...l, hits: words.filter((w) => l.plain.match(w)).length }))
    .filter((l) => l.hits)
    .sort((a, b) => b.hits - a.hits || a.i - b.i)
    .slice(0, EXCERPT_LINES)
    .sort((a, b) => a.i - b.i)
    .map((l) => {
      if (l.line.length <= LINE_CHARS) return l.line.trim();
      const at = Math.min(...words.map((w) => l.plain.search(w)).filter((n) => n >= 0));
      const from = Math.max(0, Math.min(at - 80, l.line.length - LINE_CHARS));
      return `${from ? "…" : ""}${l.line.slice(from, from + LINE_CHARS).trim()}…`;
    })
    .join("\n");
}

/** The vault's folder on GitHub, when that is where it is pushed. */
async function gitHubBase(root: string): Promise<string | null> {
  const remote = await git(root, ["config", "--get", "remote.origin.url"]).catch(() => "");
  const repo = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(remote)?.[1];
  return repo ? `https://github.com/${repo}/blob/main/` : null;
}

const pageUrl = (slug: string) => `/notes?slug=${encodeURIComponent(slug)}`;
const fileUrl = (base: string | null, file: string) => base && base + file.split("/").map(encodeURIComponent).join("/");

export async function voiceSearch(db: Tx, q: string | null) {
  const query = (q ?? "").trim().slice(0, 200);
  if (!query) throw new BadInput("q is required");
  const root = vaultRoot();
  const [files, pages, others] = await Promise.all([root ? readVault(root) : [], readPages(db, root !== null), readOthers(db)]);
  const base = root ? await gitHubBase(root) : null;
  const note = (url: (id: string) => string | null) => (d: Doc & { excerpt: string }): VoiceNote =>
    ({ path: d.id, title: d.title, excerpt: d.excerpt, modified: d.modified.toISOString(), url: url(d.id) });
  return {
    query,
    notes: [
      ...rank(files, query, NOTES).map(note((file) => fileUrl(base, file))),
      ...rank(pages, query, root ? PAGES : NOTES).map(note(pageUrl)),
    ],
    others: rank(others, query, NOTES).map((o) => ({ kind: o.kind, title: o.title, detail: o.text.slice(0, 400) })),
  };
}

export async function voiceNote(db: Tx, wanted: string | null, from: string | null) {
  const start = Number(from ?? 0);
  if (!wanted || !Number.isSafeInteger(start) || start < 0) throw new BadInput("expected ?path=<from a search> and an optional &from=<number>");
  let note: { title: string; text: string; url: string | null };
  const root = vaultRoot();
  if (wanted.endsWith(".md")) {
    // Only a listed file can be read, so a path cannot leave the vault or reach what it hides.
    const file = root && (await vaultFiles(root)).includes(wanted) ? await readFileAt(root, wanted) : null;
    if (!root || !file) throw new NotFound(`no note ${wanted}`);
    note = { title: file.title, text: file.text, url: fileUrl(await gitHubBase(root), wanted) };
  } else {
    if (root && !withoutFile(wanted)) throw new NotFound(`no note ${wanted}`);
    const page = await readPage(db, wanted);
    note = { title: page.title, text: page.body, url: pageUrl(wanted) };
  }
  const end = start + PART_CHARS;
  return { path: wanted, title: note.title, url: note.url, text: note.text.slice(start, end), next: end < note.text.length ? end : null };
}

/** Today, people, goals and the assistant's queue, as the agent's own digest tells them, without its standing instructions. */
export async function voiceToday(db: Tx) {
  const context = await getContext(db);
  return {
    now: context.now, timezone: context.timezone,
    markdown: context.sections.map((s) => `## ${s.title}\n\n${s.markdown.trim()}`).join("\n\n"),
  };
}

/** The assistant's T3 thread, so LoRA leaves work in the same place as LoR; null when none is set. */
export const voiceThread = () => ({ thread: env.LOR_CHANNEL_THREAD || null });
