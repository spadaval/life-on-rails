// What LoRA, the voice assistant, reads: any note, and how today stands. The search
// covers every Markdown file in the vault, not only the folders LoR keeps as pages,
// and ranks by words, since a spoken question rarely has a note's exact phrase.
// Read-only. Served at /device/voice/, to the owner's own devices.
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import type { Tx } from "../db/client.js";
import { env } from "./env.js";
import { BadInput, NotFound } from "./errors.js";
import { git } from "./git.js";
import { getContext } from "./memory/context.js";
import { readPage } from "./memory/pages.js";
import "./memory/peopleSection.js";
import { search } from "./memory/search.js";
import "./memory/todaySection.js";
import { vaultRoot } from "./memory/vault.js";
import "./memory/worldSections.js";

const NOTES = 8;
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

interface VaultFile { file: string; text: string; modified: Date }

/** Markdown the owner keeps: hidden folders are left out, except Atelier's program records. */
async function vaultFiles(root: string): Promise<string[]> {
  const listed = await git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "*.md"]);
  return [...new Set(listed.split("\0").filter(Boolean))]
    .filter((file) => file.startsWith(".atelier/work/") || !file.split("/").some((part) => part.startsWith(".")));
}

async function readFileAt(root: string, file: string): Promise<VaultFile | null> {
  const at = path.join(root, file);
  try {
    // A link could point outside the vault, and a deleted file is still listed until it is committed.
    const stat = await lstat(at);
    return stat.isFile() ? { file, text: await readFile(at, "utf8"), modified: stat.mtime } : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function readVault(root: string): Promise<VaultFile[]> {
  const files = await Promise.all((await vaultFiles(root)).map((file) => readFileAt(root, file)));
  return files.filter((f) => f !== null);
}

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
  const title = /^---\n[\s\S]*?^title: *(.+)$[\s\S]*?^---$/m.exec(text)?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
  return title || /^# +(.+)$/m.exec(text)?.[1]?.trim() || path.basename(file, ".md");
}

/** Notes holding the most, and the rarest, of the words; words in the name or title count for more. */
export function rankNotes(files: VaultFile[], q: string): (VaultFile & { title: string; excerpt: string })[] {
  const words = searchWords(q);
  if (!words.length) return [];
  const found = words.map(startOf);
  const docs = files.map((f) => {
    const title = titleOf(f.file, f.text);
    const text = plain(f.text);
    const lines = f.text.split("\n").map((line) => ({ line, plain: plain(line) }));
    const counts = found.map((w) => (text.match(w) ?? []).length);
    const name = plain(`${f.file} ${title}`);
    return { ...f, title, lines, counts, named: found.map((w) => name.match(w) !== null) };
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
      if (words.length > 1 && score && plain(d.text).includes(phrase)) score *= 1.5;
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.d.modified.getTime() - a.d.modified.getTime())
    .slice(0, NOTES)
    .map(({ d }) => ({ file: d.file, text: d.text, modified: d.modified, title: d.title, excerpt: excerptOf(d.lines, found) }));
}

function excerptOf(lines: { line: string; plain: string }[], words: RegExp[]): string {
  return lines
    .map((l, i) => ({ ...l, i, hits: words.filter((w) => l.plain.match(w)).length }))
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
  const [files, pages, others] = await Promise.all([
    root ? readVault(root) : [],
    search(db, { q: query, in: ["page"], limit: NOTES }),
    search(db, { q: query, in: ["intent", "entity"], limit: NOTES }),
  ]);
  const base = root ? await gitHubBase(root) : null;
  const notes: VoiceNote[] = rankNotes(files, query)
    .map((n) => ({ path: n.file, title: n.title, excerpt: n.excerpt, modified: n.modified.toISOString(), url: fileUrl(base, n.file) }));
  // With a vault, only briefs and the inbox are pages without a file.
  for (const p of pages) {
    if (root && p.id !== "inbox" && !p.id.startsWith("briefs/")) continue;
    notes.push({ path: p.id, title: p.title, excerpt: p.snippet, modified: p.t, url: pageUrl(p.id) });
  }
  return { query, notes, others: others.map((h) => ({ kind: h.kind, title: h.title, detail: h.snippet })) };
}

export async function voiceNote(db: Tx, wanted: string | null, from: string | null) {
  const start = Number(from ?? 0);
  if (!wanted || !Number.isSafeInteger(start) || start < 0) throw new BadInput("expected ?path=<from a search> and an optional &from=<number>");
  let note: { title: string; text: string; url: string | null };
  if (wanted.endsWith(".md")) {
    const root = vaultRoot();
    // Only a listed file can be read, so a path cannot leave the vault or reach what it hides.
    const file = root && (await vaultFiles(root)).includes(wanted) ? await readFileAt(root, wanted) : null;
    if (!root || !file) throw new NotFound(`no note ${wanted}`);
    note = { title: titleOf(wanted, file.text), text: file.text, url: fileUrl(await gitHubBase(root), wanted) };
  } else {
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
