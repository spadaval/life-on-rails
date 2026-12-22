// One-off: move an installation from the Git page writers to plain vault files.
//   DATABASE_URL=… LOR_VAULT_DIR=… npx tsx .atelier/items/lor-e7yt/cutover.ts [--apply] <folder for the replaced files>
// Without --apply it only checks. Run with LoR and its timers stopped, after a restored backup.
import { mkdir, stat, readFile, readdir, rename, rmdir } from "node:fs/promises";
import path from "node:path";
import { connect } from "../../../src/db/client.js";
import { runMigrations } from "../../../src/db/migrate.js";
import { env } from "../../../src/server/env.js";
import { splitNote } from "../../../src/server/memory/noteFile.js";
import { vaultJob, vaultRoot } from "../../../src/server/memory/vault.js";

const apply = process.argv.includes("--apply");
const aside = process.argv.at(-1)!;
const root = vaultRoot();
if (!root || !path.isAbsolute(aside)) throw new Error("set LOR_VAULT_DIR and give an absolute folder for the replaced files");
await mkdir(aside, { recursive: true });
if ((await stat(aside)).dev !== (await stat(root)).dev) throw new Error("the folder for the replaced files must be on the vault's disk");
const sql = connect(env.DATABASE_URL, 2);
const inVault = (slug: string) => slug !== "inbox" && !slug.startsWith("briefs/");
const pages = async () => new Map((await sql<{ slug: string; body: string; title: string; entity_id: string | null; intent_id: string | null; in_digest: boolean; head_version: number }[]>`
  SELECT slug, body, title, entity_id, intent_id, in_digest, head_version FROM page`).map((p) => [p.slug, { ...p }]));
const before = await pages();

// Every existing file must be the page LoR has, or an edit would be lost.
const old: string[] = [];
for (const [folder, prefix] of [["Journal/days", "days/"], ["Journal/weeks", "weeks/"], ["Wiki/topics", "topics/"], ["Wiki/authored", ""]] as const) {
  for (const e of await readdir(path.join(root, folder), { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (e.isDirectory()) continue;
    const file = path.relative(root, path.join(e.parentPath, e.name));
    const slug = prefix + file.slice(folder.length + 1, -3);
    if (!e.isFile() || !file.endsWith(".md") || before.get(slug)?.body !== (await readFile(path.join(root, file), "utf8"))) throw new Error(`${file} is not the text of the page ${slug}`);
    old.push(file);
  }
}
const extra = (await readdir(path.join(root, "Wiki"), { recursive: true, withFileTypes: true })).filter((e) => !e.isDirectory()).map((e) => path.relative(root, path.join(e.parentPath, e.name))).filter((f) => !old.includes(f));
if (extra.length) throw new Error(`unexpected files: ${extra.join(", ")}`);
const expected = [...before.values()].filter((p) => inVault(p.slug));
console.log(JSON.stringify({ apply, pages: before.size, files_now: old.length, files_after: expected.length }));

if (apply) {
  for (const { table, name } of await sql<{ table: string; name: string }[]>`
    SELECT tgrelid::regclass::text AS "table", tgname AS name FROM pg_trigger WHERE NOT tgisinternal AND tgname ~ '^lor_(dated|topic)_'`) {
    await sql.unsafe(`DROP TRIGGER "${name}" ON ${table}`);
  }
  await sql.unsafe("DROP SCHEMA IF EXISTS lor_topic_writer CASCADE; DROP SCHEMA IF EXISTS lor_dated_writer CASCADE");
  for (const file of old) {
    await mkdir(path.dirname(path.join(aside, file)), { recursive: true });
    await rename(path.join(root, file), path.join(aside, file));
  }
  // Only empty folders go.
  for (const e of (await readdir(path.join(root, "Wiki/authored"), { recursive: true, withFileTypes: true }).catch(() => [])).reverse()) if (e.isDirectory()) await rmdir(path.join(e.parentPath, e.name));
  await rmdir(path.join(root, "Wiki/authored")).catch(() => {});
  await runMigrations(env.DATABASE_URL);
  console.log(JSON.stringify(await vaultJob(sql)));

  const after = await pages();
  if (JSON.stringify([...after].sort()) !== JSON.stringify([...before].sort())) throw new Error("the index changed");
  for (const { slug, file } of await sql<{ slug: string; file: string | null }[]>`SELECT slug, file FROM page`) {
    if (!inVault(slug)) { if (file) throw new Error(`${slug} has a file`); continue; }
    if (!file || splitNote(await readFile(path.join(root, file), "utf8")).body !== before.get(slug)!.body) throw new Error(`${slug}: the file differs`);
  }
}
await sql.end();
process.exit(0);
