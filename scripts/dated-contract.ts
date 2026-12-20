// Explicit operator interfaces. Nothing in this module loads app configuration or starts jobs.
import { createHash } from "node:crypto";
import type { Snapshot } from "./page-archive.js";

export const DATED_REF = "refs/lor/dated-pages";
export const DATED_CONFIRMATION = "enroll dated pages in this database and vault";
export interface FileSession { id: string; slug: string; version: number; base: string }
export interface FileContext {
  repository: string;
  prefix: string;
  revision: string;
  /** Git parent, distinct from the potentially older SQL projection. */
  parentRevision: string | null;
  /** Explicit dated rebuild also allows a new vault without synchronized files. */
  rebuild?: boolean;
  previous: Snapshot | null;
  snapshot: Snapshot;
  sessions: FileSession[];
  /** Only these bodies need installation. Session-only publications have no changed bodies. */
  changed: string[];
}
/** Trusted installation dependency, bound explicitly by the operator, never optional in dated mode.
 * install must recover idempotently, preserve raced drafts and refuse unresolved installation.
 * verify permits a preserved draft but must verify the last synchronized revision and all paths.
 * writable refuses any claimed or unclaimed draft for the target, including first-create paths.
 * importDraft rechecks the supplied digest and published version under the publisher lock.
 */
export interface DatedFiles {
  kind: "vault" | "disposable";
  preflight(context: FileContext): Promise<void>;
  /** Installed topics reserve their private state before any Git publication. */
  enrollmentState?(prepare: boolean): Promise<void>;
  /** Once SQL verifies expansion, even a warm adapter must also protect authored files. */
  requireAuthoredProtection?(): void;
  install(context: FileContext): Promise<void>;
  verify(context: FileContext): Promise<void>;
  writable(context: FileContext, slug: string): Promise<void>;
  /** Explicit fresh-copy rebuild only; updates directory identities without changing any bodies. */
  rebind?(context: FileContext): Promise<void>;
  resolve?(observed: string, confirmation: string, revision?: string): Promise<void>;
  importDraft?(context: FileContext, slug: string, digest: string): Promise<string>;
}
export interface DatedMode {
  prefix: string;
  files: DatedFiles;
  enrollmentPin?: string;
  rebuildResolution?: { observed: string; confirmation: string };
  confirmation?: string;
}
export const fileDigest = (body: string) => createHash("sha256").update(body, "utf8").digest("hex");
export const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
/** Gregorian dates and ISO week-year, including years 0001..0099 (Date.UTC has a 1900 offset). */
export function validDatedSlug(slug: string): boolean {
  const day = /^days\/(\d{4})-(\d\d)-(\d\d)$/.exec(slug);
  if (day) {
    const year = Number(day[1]), month = Number(day[2]), date = Number(day[3]);
    const d = new Date(0); d.setUTCHours(0, 0, 0, 0); d.setUTCFullYear(year, month - 1, date);
    return year > 0 && d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === date;
  }
  const week = /^weeks\/(\d{4})-w(\d\d)$/.exec(slug);
  if (!week || Number(week[1]) === 0) return false;
  const year = Number(week[1]), w = Number(week[2]);
  const jan = new Date(0); jan.setUTCHours(0, 0, 0, 0); jan.setUTCFullYear(year, 0, 1);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return w >= 1 && w <= (jan.getUTCDay() === 4 || jan.getUTCDay() === 3 && leap ? 53 : 52);
}
export const datedCandidate = (slug: string) => slug.startsWith("days/") || slug.startsWith("weeks/");
