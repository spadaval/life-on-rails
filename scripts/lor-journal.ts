// Small local operator facade. No serving registration, activation, reconciliation command or watcher.
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { userInfo } from "node:os";
import postgres from "postgres";
import { datedFileStatus, createDatedFiles } from "./dated-files.js";
import { DatedWriter } from "./dated-writer.js";
import { fileDigest, fingerprint, validDatedSlug } from "./dated-contract.js";
import { localDatabase, checkConnection } from "./page-archive.js";
import { datedGuardsEnabled, WriterOperation } from "./page-writer-core.js";
import { diffSeq } from "../src/shared/diff.js";

export class JournalError extends Error {}
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new JournalError(message); }
// JSON preserves exact CR/LF and final-newline bytes. Also escape terminal/bidi/invisible controls.
export const quoted = (value: string) => JSON.stringify(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
  c => c.split("").map(unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""));
const shell = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
const lines = (body: string) => body.match(/[^\n]*\n|[^\n]+$/g) ?? [];
type Config = { LOR_DATED_MODE?: string; LOR_DATED_REPOSITORY?: string; LOR_DATED_PREFIX?: string; DATABASE_URL?: string };

export async function journal(args: string[], config: Config, invocation: string[], testOnly: boolean) {
  const [command, ...rest] = args;
  const required: Record<string, string[]> = { status: [], review: [], import: ["base", "digest"], claim: ["base", "session"], release: ["session"] };
  need(command && Object.hasOwn(required, command), "unknown command; use --help");
  const fields = required[command]!;
  const slug = command === "status" ? undefined : rest.shift();
  need(command === "status" || slug && validDatedSlug(slug), "use a valid days/YYYY-MM-DD or weeks/YYYY-wWW slug");
  const flags = new Map<string, string>();
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i]!, value = rest[i + 1];
    need(key.startsWith("--") && fields.includes(key.slice(2)) && value && !value.startsWith("--") && !flags.has(key.slice(2)), "use the documented options once each");
    flags.set(key.slice(2), value);
  }
  need(fields.every(key => flags.has(key)), "missing required option; use --help");
  const base = Number(flags.get("base"));
  if (fields.includes("base")) need(/^[1-9][0-9]*$/.test(flags.get("base")!) && Number.isSafeInteger(base), "base must be a positive integer");
  if (fields.includes("digest")) need(/^[a-f0-9]{64}$/.test(flags.get("digest")!), "digest must be a lowercase SHA256");
  if (fields.includes("session")) need(WriterOperation.safeParse(flags.get("session")).success, "invalid session ID");
  need(config.LOR_DATED_MODE === "git", "dated Git mode is disabled; this helper cannot enable it");
  need(typeof config.DATABASE_URL === "string" && typeof config.LOR_DATED_REPOSITORY === "string" && typeof config.LOR_DATED_PREFIX === "string", "explicit dated repository, prefix and local socket database URL are required");
  const target = localDatabase(config.DATABASE_URL);
  need(!testOnly || target.database.endsWith("_test"), "source commands require a disposable _test database");
  const options = { databaseUrl: config.DATABASE_URL, repository: config.LOR_DATED_REPOSITORY, prefix: config.LOR_DATED_PREFIX };
  // Validate the exact vault/prefix using the shared adapter, never an executable adapter flag.
  const files = createDatedFiles(options);
  const db = postgres({ ...target, username: userInfo().username, password: () => "", ssl: false, max: 1,
    prepare: false, fetch_types: false, connect_timeout: 5, onnotice: () => {},
    connection: { application_name: "lor-journal-inspection", search_path: "public", default_transaction_read_only: true } });
  let status: Awaited<ReturnType<typeof datedFileStatus>>;
  try {
    status = await db.begin("isolation level repeatable read read only", async tx => {
      await checkConnection(tx, target);
      // Same lock as the publisher, without opening it or invoking reconciliation.
      await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
      const [schema] = await tx`SELECT to_regclass('lor_dated_writer.control') AS installed`;
      need(schema?.installed, "dated writer is not enrolled; use the dated-writer runbook");
      const [control] = await tx`SELECT format, marker, repository, prefix, active, baseline, projected FROM lor_dated_writer.control`;
      need(control?.active, "dated writer is inactive or reversed; this helper cannot enable it");
      need(control.format === 1 && control.repository === options.repository && control.prefix === options.prefix, "dated installation differs; use the dated-writer runbook");
      need(await datedGuardsEnabled(tx), "dated guards are missing or disabled; use the dated-writer runbook");
      const captured = await datedFileStatus(options);
      const directory = await open(`${options.repository}/.git`, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      let marker;
      try {
        const handle = await open(`/proc/${process.pid}/fd/${directory.fd}/lor-dated-writer.json`, constants.O_RDONLY | constants.O_NOFOLLOW);
        try { need((await handle.stat()).isFile(), "invalid dated marker"); marker = JSON.parse(await handle.readFile("utf8")); }
        finally { await handle.close(); }
      } finally { await directory.close(); }
      need(marker.format === 1 && marker.id === control.marker && marker.prefix === options.prefix && marker.baseline === control.baseline,
        "dated installation differs; use the dated-writer runbook");
      need(marker.heads?.length === 1 && marker.heads[0] === captured.revision && control.projected === captured.revision &&
        captured.state?.revision === captured.revision && !captured.state.pending,
      "publication or file recovery is pending; retain drafts and use the dated-writer runbook");
      need(captured.notes.every(n => Number.isSafeInteger(n.version) && n.version > 0 &&
        captured.state!.synced[n.slug] === fileDigest(n.published)), "published file metadata differs; use the dated-writer runbook");
      return captured;
    });
  } finally { await db.end(); }

  if (command === "status") {
    return status.notes.map(n => `${n.slug}\tbase=${n.version}\t${n.status}\t${n.session ? "claimed" : "unclaimed"}\n`).join("") +
      (status.untracked.length ? `Unenrolled files: ${status.untracked.length}. Preserve them; create new dates through LoR.\n` : "");
  }
  const note = status.notes.find(n => n.slug === slug);
  need(note, "date is not enrolled; preserve its file and create the page through LoR");
  if (command === "review") {
    const header = `File: ${quoted(note.file)}\nBase: ${note.version}\nStatus: ${note.status}${note.session ? " (claimed)" : ""}\n`;
    if (note.draft === null || note.digest === null) return header + "No import command: saved file is missing or invalid UTF-8. Preserve drafts and use the dated-writer runbook.\n";
    const changes = diffSeq(lines(note.published), lines(note.draft)).map(l => `${l.op} ${quoted(l.text)}\n`).join("");
    // Paths in the copyable command must be literal shell data and must never contain terminal controls.
    need(invocation.every(v => !/[\p{C}\p{Zl}\p{Zp}]/u.test(v)), "launcher path contains controls; use a plain local launcher path");
    const importCommand = [...invocation.map(shell), "import", slug!, "--base", String(note.version), "--digest", note.digest].join(" ");
    return header + `Saved SHA256: ${note.digest}\nChanges (quoted lines include their exact line endings):\n${changes || "(no changes)\n"}` +
      `Save and close the editor, then import exactly these bytes:\n${importCommand}\n`;
  }
  if (command === "import") need(note.draft !== null && note.digest === flags.get("digest"), "saved file changed or is missing; review it again before importing");
  const writer = await DatedWriter.open({ ...options, files });
  try {
    if (command === "claim") { await writer.beginSession(slug!, base, flags.get("session")!); return `${slug} claimed. Save and close the editor before import or release.\n`; }
    if (command === "release") { await writer.endSession(slug!, flags.get("session")!); return `${slug} clean session released.\n`; }
    const digest = flags.get("digest")!;
    need(fileDigest(note.draft!) === digest, "saved file changed; review again");
    const operation = "journal:" + fingerprint({ slug, base, digest });
    const result = await writer.importFile(slug!, base, note.draft!, digest, operation);
    return `${slug} base=${result.page.version} ${result.changed ? "imported" : "unchanged; clean session released if present"}.\n`;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "already-published") throw new JournalError("already-published: this exact import was recorded; reread before editing again");
    if (code === "stale-base") throw new JournalError("stale-base: published version changed; preserve the saved file and review again");
    if (code === "file-draft-changed") throw new JournalError("saved file changed or is missing; review again");
    if (code === "publication-pending") throw new JournalError("publication is pending; retain drafts and use the dated-writer runbook before another import");
    throw error;
  } finally { await writer.close(); }
}
