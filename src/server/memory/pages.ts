// The wiki. One page per subject, plain markdown. Every write stores the whole
// body as a new version; links and citations are text in the body that the
// server does not parse. The UI and the agent both write through here.
import { requireOrdinaryPages, requireTextMutation } from "../../../scripts/subject-boundary.js";
import type { Sql, Tx } from "../../db/client.js";
import type { Ymd } from "../../shared/localTime.js";
import { BRIEF_LEAD_MAX, briefSentence } from "../../components/format.js";
import { diffLines, renderDiff } from "../../shared/diff.js";
import { type Author, blame, takeBack } from "../../shared/merge.js";
import { uuidv7 } from "../../shared/ids.js";
import { BadInput, NotFound, Refused } from "../errors.js";
import { canAmendPage } from "./pageAmendment.js";
import { throwPageWriteError } from "./pageWriteError.js";
import { clockNow } from "../clock.js";
import { pageUnavailable, pageOmitted, pageOmissionGroups, pageDestination, withPageWrite, pageWriter, selectedPageWriter, requireOperationWriter, withPageRead } from "./client.js";
import { datedCandidate, validDatedSlug } from "../../../scripts/dated-contract.js";

const SLUG = /^[a-z0-9][a-z0-9/-]*$/;

export type Via = "ui" | "agent" | "seed" | "file";

const BRIEF_SLUG = /^briefs\/\d{4}-\d\d-\d\d$/;

/**
 * A morning brief's first sentence is the one next action: Today, the phone and the wall display show
 * it, and the wall has room for 60 characters at full size. The agent's write is refused when it is
 * longer, so the agent shortens the action itself and nothing has to cut it mid-thought. The owner's
 * own edits are not held to it; splitBrief cuts those at a word when it shows them.
 */
function checkBriefLead(slug: string, body: string, via: Via): void {
  if (via !== "agent" || !BRIEF_SLUG.test(slug)) return;
  const lead = briefSentence(body);
  if (lead.length <= BRIEF_LEAD_MAX) return;
  throw new Refused(
    "brief-lead-too-long",
    `the brief's first sentence is the one next action, shown on Today and the wall display, and may be ${BRIEF_LEAD_MAX} characters at most: this one is ${lead.length}. Shorten it (the reason can follow as a second sentence) and write again`,
    { lead, length: lead.length, max: BRIEF_LEAD_MAX },
  );
}

export interface WriteMeta {
  via: Via;
  sourceRef?: string | null;
  note?: string | null;
}

export interface PageView {
  slug: string;
  title: string;
  entity_id: string | null;
  intent_id: string | null;
  /** The version this view shows. */
  version: number;
  head_version: number;
  in_digest: boolean;
  body: string;
  /** Who wrote the shown version, and from which thread. */
  via: string;
  source_ref: string | null;
  note: string | null;
  written_at: string;
}

export interface VersionMeta {
  version: number;
  title: string;
  via: string;
  source_ref: string | null;
  note: string | null;
  created_at: string;
  chars: number;
}

interface PageRow {
  id: string;
  slug: string;
  title: string;
  entity_id: string | null;
  intent_id: string | null;
  head_version: number;
  body: string;
  in_digest: boolean;
}

interface VersionRow {
  version: number;
  title: string;
  body: string;
  via: string;
  source_ref: string | null;
  note: string | null;
  created_at: Date;
}

function view(page: PageRow, v: VersionRow): PageView {
  return {
    slug: page.slug,
    title: v.title,
    entity_id: page.entity_id,
    intent_id: page.intent_id,
    version: v.version,
    head_version: page.head_version,
    in_digest: page.in_digest,
    body: v.body,
    via: v.via,
    source_ref: v.source_ref,
    note: v.note,
    written_at: v.created_at.toISOString(),
  };
}

async function loadPage(tx: Tx, slug: string, forUpdate = false): Promise<PageRow> {
  const rows = forUpdate
    ? await tx<PageRow[]>`SELECT * FROM page WHERE slug = ${slug} FOR UPDATE`
    : await tx<PageRow[]>`SELECT * FROM page WHERE slug = ${slug}`;
  const page = rows[0];
  if (!page) throw new NotFound(`no page with slug ${slug}`);
  return page;
}

async function loadVersion(tx: Tx, pageId: string, version: number): Promise<VersionRow> {
  const rows = await tx<VersionRow[]>`
    SELECT version, title, body, via, source_ref, note, created_at
    FROM page_version WHERE page_id = ${pageId} AND version = ${version}`;
  const v = rows[0];
  if (!v) throw new NotFound(`no version ${version}`);
  return v;
}

export interface CreatePageInput extends WriteMeta {
  slug: string;
  title: string;
  body: string;
  entityId?: string | null;
  intentId?: string | null;
}

export async function createPage(db: Sql, input: CreatePageInput, operationId?: string): Promise<PageView & { warnings: string[] }> {
  validateDatedSlug(input.slug);
  return withPageWrite(db, input.slug, "create", async tx => {
    requireOperationWriter(operationId);
    validateCreateInput(input);
    const page = await createInTx(tx, input);
    return { ...page, warnings: footnoteWarnings(page.body) };
  }, writer => writer.create!(input, operationId), !!(input.entityId || input.intentId)).catch((err: unknown) => {
    // The index can still decide a race with another SQL caller. Never
    // disclose an unverified target from a database error.
    if ((err as { code?: string }).code === "23505") {
      throw new Refused("page-exists", "A page for that slug or subject was just created. Search, then update it.");
    }
    throwPageWriteError(err);
  });
}

function validateDatedSlug(slug: string): void {
  if (datedCandidate(slug) && !validDatedSlug(slug)) {
    throw new BadInput("dated pages require a real days/YYYY-MM-DD or weeks/YYYY-wWW date");
  }
}

function validateCreateInput(input: CreatePageInput): void {
  validateDatedSlug(input.slug);
  if (!SLUG.test(input.slug)) {
    throw new BadInput(`bad slug ${JSON.stringify(input.slug)}: lowercase letters, digits, "-" and "/" only`);
  }
  if (!input.title.trim()) throw new BadInput("a page needs a title");
  if (input.entityId && input.intentId) throw new BadInput("a page is about an entity or an intent, not both");
  checkBriefLead(input.slug, input.body, input.via);
}

/** Same validation and mutation inside a Git publisher's transaction. */
export async function createPageInTransaction(tx: Tx, input: CreatePageInput): Promise<PageView & { warnings: string[] }> {
  await requireTextMutation(tx, validDatedSlug(input.slug), input.entityId || input.intentId ? undefined : input.slug);
  validateCreateInput(input);
  const page = await createInTx(tx, input);
  return { ...page, warnings: footnoteWarnings(page.body) };
}

async function createInTx(tx: Tx, input: CreatePageInput): Promise<PageView> {
  {
    const taken = await tx<{ slug: string; why: string }[]>`
      SELECT slug, CASE WHEN slug = ${input.slug} THEN 'slug'
                        WHEN entity_id = ${input.entityId ?? null} THEN 'entity' ELSE 'intent' END AS why
      FROM page
      WHERE slug = ${input.slug}
         OR (${input.entityId ?? null}::uuid IS NOT NULL AND entity_id = ${input.entityId ?? null})
         OR (${input.intentId ?? null}::uuid IS NOT NULL AND intent_id = ${input.intentId ?? null})
      ORDER BY slug COLLATE "C" FOR SHARE`;
    // Even a reserved new slug can collide with an unavailable subject.
    // Inspect every matching row before giving the caller an update target.
    if (taken.some(p => pageOmitted(tx, p.slug)) || taken.length > 1) {
      throw pageUnavailable();
    }
    if (taken[0]) {
      const reason =
        taken[0].why === "slug" ? "that slug is taken" : `that ${taken[0].why} already has a page`;
      throw new Refused("page-exists", `${reason}: update ${taken[0].slug} instead`, { existing: taken[0].slug });
    }
    if (pageDestination(tx, input.slug)) throw pageUnavailable();
    const id = uuidv7();
    const at = clockNow();
    await tx`INSERT INTO page (id, slug, title, entity_id, intent_id, head_version, body, created_at, updated_at)
      VALUES (${id}, ${input.slug}, ${input.title}, ${input.entityId ?? null}, ${input.intentId ?? null}, 1, ${input.body}, ${at}, ${at})`;
    await tx`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, 1, ${input.title}, ${input.body}, ${input.via}, ${input.sourceRef ?? null}, ${input.note ?? null}, ${at})`;
    const page = await loadPage(tx, input.slug);
    return view(page, await loadVersion(tx, id, 1));
  }
}

export interface UpdatePageInput extends WriteMeta {
  slug: string;
  /** The version the caller read. Required unless appending. */
  base?: number;
  /** Replace the whole body ... */
  body?: string;
  /** ... or replace one exact occurrence ... */
  find?: string;
  replace?: string;
  /** ... or add to the end (no base needed). */
  append?: string;
  title?: string;
  dryRun?: boolean;
}

export interface UpdateResult {
  page: PageView;
  changed: boolean;
  dry_run: boolean;
  diff: string;
  /** Things worth fixing that do not stop the write (a footnote with no definition). */
  warnings: string[];
}

/**
 * Footnote markers with no definition, and definitions nothing points at.
 * A check on the text as written; nothing is stored about citations.
 */
export function footnoteWarnings(body: string): string[] {
  const defined = new Set<string>();
  const used = new Set<string>();
  for (const line of body.split("\n")) {
    const def = /^\[\^([^\]\s]+)\]:/.exec(line);
    if (def) defined.add(def[1]!);
    const rest = def ? line.slice(def[0].length) : line;
    for (const m of rest.matchAll(/\[\^([^\]\s]+)\]/g)) used.add(m[1]!);
  }
  const out: string[] = [];
  for (const k of used) if (!defined.has(k)) out.push(`[^${k}] is used but has no definition line`);
  for (const k of defined) if (!used.has(k)) out.push(`[^${k}] is defined but never used`);
  return out;
}

const LIST_LINE = /^\s*(?:[-*+]\s|\d+\.\s)/;
const FOOTNOTE_LINE = /^\[\^[^\]\s]+\]:/;

/** Append continues a list or a footnote block; anything else starts a new paragraph. */
function appendTo(head: string, fragment: string): string {
  const base = head.replace(/\n*$/, "");
  const add = fragment.replace(/^\n+|\n*$/g, "");
  if (!base) return `${add}\n`;
  const last = base.slice(base.lastIndexOf("\n") + 1);
  const first = add.split("\n", 1)[0]!;
  const continues =
    (LIST_LINE.test(last) && LIST_LINE.test(first)) || (FOOTNOTE_LINE.test(last) && FOOTNOTE_LINE.test(first));
  return `${base}${continues ? "\n" : "\n\n"}${add}\n`;
}

export async function updatePage(db: Sql, input: UpdatePageInput, operationId?: string): Promise<UpdateResult> {
  return dispatchUpdate(db, input, operationId, false);
}

/** Notes identifies every attempt; ordinary SQL still has no operation receipts. */
export function updateNotePage(db: Sql, input: UpdatePageInput, operationId?: string): Promise<UpdateResult> {
  return dispatchUpdate(db, input, operationId, true);
}

async function dispatchUpdate(db: Sql, input: UpdatePageInput, operationId: string | undefined, ordinaryNote: boolean): Promise<UpdateResult> {
  return withPageWrite(db, input.slug, "update", tx => {
    if (!ordinaryNote) requireOperationWriter(operationId);
    return updateInTx(tx, input);
  }, writer => writer.update(input, operationId)).catch(throwPageWriteError);
}

/** The trial writer owns the transaction so Git can publish before the SQL view commits. */
export async function updatePageInTransaction(tx: Tx, input: UpdatePageInput): Promise<UpdateResult> {
  await requireTextMutation(tx, validDatedSlug(input.slug), input.slug);
  return updateInTx(tx, input);
}

/** The phone's receipt, inbox lock and append share one connection. Never
 * borrow a publisher connection or dispatch an arbitrary slug on this path. */
export async function appendInbox(db: Sql, tx: Tx, text: string, device: string) {
  if (await selectedPageWriter(db, "inbox", tx)) throw new Refused("topic-writer-unavailable", "inbox unavailable");
  return updateInTx(tx, { slug: "inbox", append: text, via: "ui", sourceRef: device });
}

async function updateInTx(tx: Tx, input: UpdatePageInput): Promise<UpdateResult> {
  const modes = [input.body !== undefined, input.find !== undefined, input.append !== undefined].filter(Boolean).length;
  if (modes > 1) throw new BadInput("give one of: a whole body, --find/--replace, or --append");
  if (modes === 0 && input.title === undefined) throw new BadInput("nothing to change");
  if (input.find !== undefined && input.replace === undefined) throw new BadInput("--find needs --replace");

  const page = await loadPage(tx, input.slug, true);
  const appending = input.append !== undefined;
  if (!appending) {
    if (input.base === undefined) throw new BadInput("--base <version> is required (the version you read)");
    if (input.base !== page.head_version) {
      throw new Refused(
        "stale-base",
        `page ${page.slug} is at version ${page.head_version}, not ${input.base}: read it again and reapply`,
        { head_version: page.head_version, head_body: page.body },
      );
    }
  }

  let body = page.body;
  if (input.body !== undefined) {
    body = input.body;
  } else if (input.find !== undefined) {
    const count = input.find === "" ? 0 : page.body.split(input.find).length - 1;
    if (count !== 1) {
      throw new Refused("find-not-unique", `--find text occurs ${count} times; it must occur exactly once`, {
        occurrences: count,
      });
    }
    body = page.body.replace(input.find, () => input.replace ?? "");
  } else if (input.append !== undefined) {
    body = appendTo(page.body, input.append);
  }
  const title = input.title ?? page.title;
  const changed = body !== page.body || title !== page.title;
  if (body !== page.body) checkBriefLead(page.slug, body, input.via);
  const diff = renderDiff(diffLines(page.body, body));
  const head = await loadVersion(tx, page.id, page.head_version);

  const warnings = footnoteWarnings(body);
  if (!changed || input.dryRun) {
    const shown = { ...head, title, body };
    return { page: view(page, input.dryRun ? shown : head), changed, dry_run: Boolean(input.dryRun), diff, warnings };
  }

  const next = page.head_version + 1;
  // The owner's editor saves as they type. A run of that typing is one version: the head is
  // rewritten and renumbered, so a reader holding the old number is still refused as stale.
  const writtenAt = clockNow();
  const amend = input.body !== undefined && canAmendPage(head, input, writtenAt.getTime() - head.created_at.getTime());
  if (amend) {
    await tx`UPDATE page_version SET version = ${next}, title = ${title}, body = ${body}, created_at = ${writtenAt}
      WHERE page_id = ${page.id} AND version = ${page.head_version}`;
  } else {
    await tx`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${page.id}, ${next}, ${title}, ${body}, ${input.via}, ${input.sourceRef ?? null}, ${input.note ?? null}, ${writtenAt})`;
  }
  await tx`UPDATE page SET title = ${title}, body = ${body}, head_version = ${next}, updated_at = ${writtenAt}
    WHERE id = ${page.id}`;
  const fresh = await loadPage(tx, page.slug);
  return { page: view(fresh, await loadVersion(tx, page.id, next)), changed: true, dry_run: false, diff, warnings };
}

export async function readPage(db: Tx, slug: string, version?: number): Promise<PageView> {
  return withPageRead(db, (tx) => readPageRows(tx, slug, version), slug);
}

async function readPageRows(db: Tx, slug: string, version?: number): Promise<PageView> {
  const page = await loadPage(db, slug);
  return view(page, await loadVersion(db, page.id, version ?? page.head_version));
}

export async function pageHistory(db: Tx, slug: string): Promise<VersionMeta[]> {
  return withPageRead(db, (tx) => pageHistoryRows(tx, slug), slug);
}

async function pageHistoryRows(db: Tx, slug: string): Promise<VersionMeta[]> {
  const page = await loadPage(db, slug);
  const rows = await db<(Omit<VersionRow, "body"> & { chars: number })[]>`
    SELECT version, title, via, source_ref, note, created_at, char_length(body)::int AS chars
    FROM page_version WHERE page_id = ${page.id} ORDER BY version DESC`;
  return rows.map((r) => ({
    version: r.version,
    title: r.title,
    via: r.via,
    source_ref: r.source_ref,
    note: r.note,
    created_at: r.created_at.toISOString(),
    chars: r.chars,
  }));
}

/** A new version carrying an old version's title and body. */
export async function revertPage(db: Sql, slug: string, toVersion: number, meta: WriteMeta): Promise<UpdateResult> {
  const input = await withPageRead(db, async (tx) => {
    const page = await loadPage(tx, slug);
    const old = await loadVersion(tx, page.id, toVersion);
    return { slug, base: page.head_version, body: old.body, title: old.title,
      ...meta, note: meta.note ?? `revert to version ${toVersion}` };
  }, slug);
  return updatePage(db, input);
}

export async function setInDigest(db: Tx, slug: string, value: boolean): Promise<void> {
  const enrolled = (): never => {
    throw new Refused("topic-writer-unavailable", "enrolled pages cannot change digest membership");
  };
  if ("begin" in db) return withPageWrite(db, slug, "digest", tx => changeDigest(tx, slug, value), enrolled);
  await requireOrdinaryPages(db, slug);
  if (pageWriter(db, slug)) enrolled();
  return changeDigest(db, slug, value);
}

async function changeDigest(db: Tx, slug: string, value: boolean) {
  const rows = await db`UPDATE page SET in_digest = ${value} WHERE slug = ${slug} RETURNING id`.catch(throwPageWriteError);
  if (rows.length === 0) throw new NotFound(`no page with slug ${slug}`);
}

/** Today, the phone and the wall share the same exact read. A generated
 * brief stays in SQL. A displaced publisher ID cannot supply its text. */
export async function briefBody(db: Tx, date: Ymd): Promise<string | null> {
  const slug = `briefs/${date}`;
  try {
    return await withPageRead(db, async tx =>
      (await tx<{ body: string }[]>`SELECT body FROM page WHERE slug = ${slug}`)[0]?.body ?? null, slug);
  } catch (err) {
    if (err instanceof Refused && err.code === "topic-writer-unavailable") return null;
    throw err;
  }
}

export interface PageListItem {
  slug: string;
  title: string;
  in_digest: boolean;
  head_version: number;
  updated_at: string;
  last_via: string;
  last_source_ref: string | null;
}

export async function listPages(db: Tx, prefix = ""): Promise<PageListItem[]> {
  return withPageRead(db, (tx) => listPagesRows(tx, prefix));
}

/** Partial Notes alone can enumerate the rows allowed by the current
 * omission predicate. A nested general search or digest still refuses. */
export async function listVisiblePages(db: Tx): Promise<PageListItem[]> {
  const scope = pageOmissionGroups(db);
  if (!scope || scope.exact !== undefined) throw new Refused("topic-writer-unavailable", "page inventory unavailable");
  return (await listPagesRows(db, "")).filter(p => !pageOmitted(db, p.slug));
}

/** An outage view may expose only ordinary rows, never the stale dated projection. */
export async function listOrdinaryPages(db: Tx): Promise<PageListItem[]> {
  await requireOrdinaryPages(db);
  return listPagesRows(db, "", true);
}

async function listPagesRows(db: Tx, prefix = "", ordinaryOnly = false): Promise<PageListItem[]> {
  const rows = await db<(Omit<PageListItem, "updated_at"> & { updated_at: Date })[]>`
    SELECT p.slug, p.title, p.in_digest, p.head_version, p.updated_at,
           v.via AS last_via, v.source_ref AS last_source_ref
    FROM page p JOIN page_version v ON v.page_id = p.id AND v.version = p.head_version
    WHERE p.slug LIKE ${prefix.replace(/[%_\\]/g, "\\$&") + "%"}
    AND (NOT ${ordinaryOnly} OR (p.slug NOT LIKE 'days/%' AND p.slug NOT LIKE 'weeks/%'))
    ORDER BY p.slug`;
  return rows.map((r) => ({ ...r, updated_at: r.updated_at.toISOString() }));
}

export interface PageHit {
  slug: string;
  title: string;
  snippet: string;
  score: number;
  updated_at: string;
}

/** Find the page for a subject: title first, then body. */
export async function searchPages(db: Tx, query: string, limit = 10): Promise<PageHit[]> {
  return withPageRead(db, (tx) => searchPagesRows(tx, query, limit));
}

async function searchPagesRows(db: Tx, query: string, limit = 10): Promise<PageHit[]> {
  const q = query.trim();
  if (!q) return [];
  const rows = await db<{ slug: string; title: string; snippet: string; score: number; updated_at: Date }[]>`
    WITH q AS (SELECT websearch_to_tsquery('english', ${q}) AS tsq)
    SELECT p.slug, p.title,
           ts_headline('english', p.body, q.tsq, 'MaxWords=30, MinWords=10, MaxFragments=2, StartSel="", StopSel=""') AS snippet,
           (ts_rank_cd(p.search, q.tsq) + similarity(p.title, ${q}) + CASE WHEN p.slug ILIKE ${"%" + q.replace(/\s+/g, "-") + "%"} THEN 0.5 ELSE 0 END)::float8 AS score,
           p.updated_at
    FROM page p, q
    WHERE p.search @@ q.tsq OR similarity(p.title, ${q}) > 0.25 OR p.slug ILIKE ${"%" + q.replace(/\s+/g, "-") + "%"}
    ORDER BY score DESC, p.updated_at DESC
    LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, updated_at: r.updated_at.toISOString() }));
}

/** Who last wrote each line of the page as it is now. */
export async function pageAuthors(db: Tx, slug: string): Promise<Author[]> {
  return withPageRead(db, (tx) => pageAuthorsRows(tx, slug), slug);
}

async function pageAuthorsRows(db: Tx, slug: string): Promise<Author[]> {
  const page = await loadPage(db, slug);
  const versions = await db<{ version: number; via: string; body: string }[]>`
    SELECT version, via, body FROM page_version WHERE page_id = ${page.id} ORDER BY version`;
  return blame(versions);
}

/**
 * Undo what one version changed and keep every edit since, as a new version. Refused when a
 * later edit touched the same lines; then the way back is a whole revert.
 */
export async function takeBackVersion(db: Sql, slug: string, version: number, meta: WriteMeta): Promise<UpdateResult> {
  const input = await withPageRead(db, async (tx) => {
    const page = await loadPage(tx, slug);
    const versions = await tx<{ version: number }[]>`
      SELECT version FROM page_version WHERE page_id = ${page.id} AND version < ${version} ORDER BY version DESC LIMIT 1`;
    if (!versions[0]) throw new BadInput(`version ${version} is where the page began; there is nothing before it to go back to`);
    const before = await loadVersion(tx, page.id, versions[0].version);
    const after = await loadVersion(tx, page.id, version);
    const body = takeBack(before.body, after.body, page.body);
    if (body === null) {
      throw new Refused("overlapping-edits", `later edits changed the same lines as version ${version}; revert to an older version instead, or edit by hand`);
    }
    return { slug, base: page.head_version, body, via: meta.via, sourceRef: meta.sourceRef, note: meta.note ?? `took back version ${version}` };
  }, slug);
  return updatePage(db, input);
}
