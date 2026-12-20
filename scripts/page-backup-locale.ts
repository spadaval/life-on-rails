// Decode pg_restore's database declaration as data. Never send dump SQL to a server.
import { execFile } from "node:child_process";
import { promisify, isDeepStrictEqual } from "node:util";
import type postgres from "postgres";
const exec = promisify(execFile);
export class PageBackupLocaleError extends Error {
  readonly code = "page-backup-locale-refused";
  constructor() { super("dump encoding or locale is unsupported or differs from the target; inspect the trusted dump and provision a compatible empty database; see docs/page-backup.md"); }
}
function need(ok: unknown): asserts ok { if (!ok) throw new PageBackupLocaleError(); }
type DatabaseLocale = { encoding: string; provider: string; collate: string; ctype: string; locale: string | null; rules: string | null };

/** PG18 emits LOCALE when LC_COLLATE and LC_CTYPE agree; older dumps emit both. */
export function parseDumpLocale(sql: string): DatabaseLocale {
  // Accept only pg_dump's declaration grammar, including quoted identifiers/literals.
  // An escaped (E'...') literal or an unknown option refuses instead of guessing.
  const identifier = String.raw`(?:"(?:[^"]|"")*"|[a-z_][a-z0-9_$]*)`;
  const value = String.raw`(?:'(?:[^']|'')*'|${identifier}|[0-9][a-z0-9_]*)`;
  const declarations = [...sql.matchAll(new RegExp(String.raw`^CREATE DATABASE ${identifier} WITH((?:\s+[A-Z_]+\s*=\s*${value})+);$`, "gm"))];
  need(declarations.length === 1);
  const options = new Map<string, string>();
  for (const [, key, raw] of declarations[0]![1]!.matchAll(new RegExp(String.raw`([A-Z_]+)\s*=\s*(${value})`, "g"))) {
    need(key && raw && !options.has(key));
    // TABLESPACE is an identifier, not a locale literal. Validate before ignoring
    // this storage-only option; all other values retain their original grammar.
    need(key === "TABLESPACE" ? raw !== '""' && new RegExp(`^${identifier}$`).test(raw) : /^(?:'(?:[^']|'')*'|[a-z0-9_]+)$/.test(raw));
    options.set(key, raw.startsWith("'") ? raw.slice(1, -1).replaceAll("''", "'") : raw);
  }
  need([...options.keys()].every(k => ["TEMPLATE", "ENCODING", "LOCALE_PROVIDER", "LOCALE", "LC_COLLATE", "LC_CTYPE", "BUILTIN_LOCALE", "ICU_LOCALE", "ICU_RULES", "TABLESPACE"].includes(k)));
  need(options.get("TEMPLATE") === "template0" && options.get("ENCODING"));
  const provider = options.get("LOCALE_PROVIDER") ?? "libc";
  need(["libc", "builtin", "icu"].includes(provider));
  const locale = options.get("LOCALE");
  need(locale ? !options.has("LC_COLLATE") && !options.has("LC_CTYPE") : options.get("LC_COLLATE") && options.get("LC_CTYPE"));
  need(provider === "icu" ? options.get("ICU_LOCALE") : !options.has("ICU_LOCALE") && !options.has("ICU_RULES"));
  need(provider === "builtin" ? options.get("BUILTIN_LOCALE") : !options.has("BUILTIN_LOCALE"));
  return { encoding: options.get("ENCODING")!, provider,
    collate: locale ?? options.get("LC_COLLATE")!, ctype: locale ?? options.get("LC_CTYPE")!,
    locale: options.get(provider === "icu" ? "ICU_LOCALE" : "BUILTIN_LOCALE") ?? null,
    rules: options.get("ICU_RULES") || null };
}

export async function checkRestoreLocale(dump: string, db: postgres.Sql) {
  let expected: DatabaseLocale;
  try {
    // An empty TOC selection omits every schema object, while --create still emits
    // the archived database declaration. No database connection, SQL execution or file output.
    const result = await exec("pg_restore", ["--schema-only", "--create", "--file=-", "--use-list=/dev/null", dump],
      { env: { PATH: process.env.PATH, LANG: "C.UTF-8" }, maxBuffer: 1024 * 1024 });
    expected = parseDumpLocale(result.stdout);
  } catch { throw new PageBackupLocaleError(); } // Never attach SQL, paths or subprocess output.
  const [actual] = await db`SELECT pg_catalog.pg_encoding_to_char(encoding) AS encoding,
    CASE datlocprovider WHEN 'c' THEN 'libc' WHEN 'b' THEN 'builtin' WHEN 'i' THEN 'icu' END AS provider,
    datcollate AS collate, datctype AS ctype, datlocale AS locale, NULLIF(daticurules, '') AS rules,
    datcollversion AS recorded_version, pg_catalog.pg_database_collation_actual_version(oid) AS actual_version
    FROM pg_catalog.pg_database WHERE datname = current_database()`;
  need(actual);
  const { recorded_version, actual_version, ...locale } = actual;
  need(isDeepStrictEqual(locale, expected) && recorded_version === actual_version);
}
