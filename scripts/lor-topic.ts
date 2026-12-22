// Author facade over the installed operator API. No app startup, activation or journal access.
import { refuseSubjectInstallation } from "./subject-boundary.js";
import { InstalledTopicWriter as Topic, type TopicReview } from "./installed-topic-writer.js";
import { fileDigest, fingerprint } from "./dated-contract.js";
import { localDatabase } from "./page-archive.js";
import { discoverTopicEvidence, topicPath, validInstalledTopicSlug } from "./topic-admission.js";
import postgres from "postgres";
import { userInfo } from "node:os";
import { WriterOperation } from "./page-writer-core.js";
import { diffSeq } from "../src/shared/diff.js";

export class TopicError extends Error {}
function need(ok: unknown, message: string): asserts ok { if (!ok) throw new TopicError(message); }
// JSON preserves CR/LF and final newlines; escape terminal, bidi and invisible controls too.
export const quoted = (value: string) => JSON.stringify(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
  c => c.split("").map(unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""));
const shell = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
const lines = (body: string) => body.match(/[^\n]*\n|[^\n]+$/g) ?? [];
type Config = { LOR_TOPIC_MODE?: string; LOR_TOPIC_REPOSITORY?: string; LOR_TOPIC_PREFIX?: string; DATABASE_URL?: string };
// Version the acknowledgement separately from the publisher's receipt format.
export const acknowledgement = ({ installation, slug, base, digest }: Omit<TopicReview, "body">) =>
  fingerprint({ format: "lor-topic-review-1", installation, slug, base, digest });

export async function topic(args: string[], config: Config, invocation: string[], testOnly: boolean) {
  const [command, ...rest] = args;
  const required: Record<string, string[]> = { status: [], review: [],
    import: ["base", "digest", "installation", "ack"], claim: ["base", "session"], release: ["session"] };
  need(command && Object.hasOwn(required, command), "unknown command; use --help");
  const fields = required[command]!, slug = command === "status" ? undefined : rest.shift();
  need(command === "status" || slug && validInstalledTopicSlug(slug), "use a supported enrolled slug, including nested notes");
  const flags = new Map<string, string>();
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i]!, value = rest[i + 1];
    need(key.startsWith("--") && fields.includes(key.slice(2)) && value && !value.startsWith("--") && !flags.has(key.slice(2)), "use the documented options once each");
    flags.set(key.slice(2), value);
  }
  need(fields.every(key => flags.has(key)), "missing required option; use --help");
  const base = Number(flags.get("base"));
  if (fields.includes("base")) need(/^[1-9][0-9]*$/.test(flags.get("base")!) && Number.isSafeInteger(base), "base must be a positive integer");
  for (const key of ["digest", "ack"]) if (fields.includes(key)) need(/^[a-f0-9]{64}$/.test(flags.get(key)!), `${key} must be a lowercase SHA256`);
  if (fields.includes("installation")) need(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(flags.get("installation")!), "invalid installation UUID");
  if (fields.includes("session")) need(WriterOperation.safeParse(flags.get("session")).success, "invalid session ID");
  need(config.LOR_TOPIC_MODE === "git", "topic Git mode is disabled; this helper cannot enable it");
  need(typeof config.DATABASE_URL === "string" && typeof config.LOR_TOPIC_REPOSITORY === "string" && typeof config.LOR_TOPIC_PREFIX === "string",
    "explicit topic repository, prefix and local socket database URL are required");
  const target = localDatabase(config.DATABASE_URL);
  need(!testOnly || target.database.endsWith("_test"), "source commands require a disposable _test database");
  const options = { databaseUrl: config.DATABASE_URL, repository: config.LOR_TOPIC_REPOSITORY, prefix: config.LOR_TOPIC_PREFIX };

  try {
    const gate = postgres({...target,username:userInfo().username,password:()=>"",ssl:false,max:1,onnotice:()=>{}});
    try { await gate.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(190027,1)`;
      await refuseSubjectInstallation(tx);
      const proof = await discoverTopicEvidence(tx);
      need(!proof.pending, "admission is pending; preserve all drafts and use the exact operator resume or cancellation in docs/topic-admission.md");
    }); }
    finally { await gate.end(); }
    // Observation verifies SQL ownership, guards and history without completing pending files.
    const status = await Topic.filesStatus(options);
    need(status.active, "topic writer is inactive or reversed; this helper cannot enable it");
    need(status.settled,
      "publication or file recovery is pending; preserve all drafts and use docs/installed-topic-writer.md");
    if (command === "status") return status.notes.map(n => `${n.slug}\tbase=${n.version}\t${n.status}\t${n.session ? "claimed" : "unclaimed"}\n`).join("") +
      (status.untracked.length ? `Unenrolled files: ${status.untracked.length}. Preserve them; new topics stay on their SQL path.\n` : "");
    const note = status.notes.find(n => n.slug === slug);
    need(note, "topic is not enrolled; preserve its file and use the ordinary LoR page commands");
    need(note.file === topicPath(options.prefix, note.slug), "verified file path differs; preserve drafts and use docs/topic-admission.md");
    if (command === "review") {
      const header = `File: ${quoted(note.file)}\nInstallation: ${status.installation}\nBase: ${note.version}\nStatus: ${note.status}${note.session ? " (claimed)" : ""}\n`;
      if (note.draft === null || note.digest === null) return header + "No import command: saved file is missing or invalid UTF-8. Preserve drafts and use docs/installed-topic-writer.md.\n";
      const review = await Topic.reviewFile(options, slug!);
      need(review.installation === status.installation && review.base === note.version && review.digest === note.digest && review.body === note.draft,
        "file or publication changed during review; review again");
      need(invocation.every(v => !/[\p{C}\p{Zl}\p{Zp}]/u.test(v)), "launcher path contains controls; use a plain local launcher path");
      const ack = acknowledgement(review);
      const importCommand = [...invocation.map(shell), "import", slug!, "--base", String(review.base), "--digest", review.digest,
        "--installation", review.installation, "--ack", ack].join(" ");
      const changes = diffSeq(lines(note.published), lines(review.body)).filter(l => l.op !== " ")
        .map(l => `${l.op} ${quoted(l.text)}\n`).join("");
      return header + `Saved SHA256: ${review.digest}\nChanges (quoted lines include their exact line endings):\n${changes || "(no changes)\n"}` +
        `Save and close the editor, then import exactly this review:\n${importCommand}\n`;
    }
    if (command === "import") {
      const review = { installation: flags.get("installation")!, slug: slug!, base, digest: flags.get("digest")!, body: note.draft! };
      need(flags.get("ack") === acknowledgement(review), "acknowledgement differs from the reviewed target; run review again");
      need(review.installation === status.installation, "review belongs to another installation; review this target again");
      need(note.draft !== null && note.digest === review.digest && fileDigest(note.draft) === review.digest,
        "saved file changed or is missing; preserve it and review again");
      const result = await Topic.importReviewed(options, review, "topic:" + flags.get("ack"));
      return `${slug} version=${result.page.version} ${result.changed ? "imported" : "unchanged; clean session released if present"}.\n`;
    }
    const writer = await Topic.open(options);
    try {
      if (command === "claim") { await writer.beginSession(slug!, base, flags.get("session")!); return `${slug} claimed. Save and close the editor before import or release.\n`; }
      await writer.endSession(slug!, flags.get("session")!);
      return `${slug} clean session released.\n`;
    } finally { await writer.close(); }
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "already-published") return `${slug} already-published: this exact import was recorded; reread before editing again.\n`;
    if (code === "stale-base") throw new TopicError("stale-base: published version changed; preserve both variants and review again");
    if (code === "file-draft-changed") throw new TopicError("saved file changed or is missing; preserve it and review again");
    if (code === "publication-pending") throw new TopicError("publication is pending; retain the exact acknowledgement and all drafts; use docs/installed-topic-writer.md before retrying");
    throw error;
  }
}
