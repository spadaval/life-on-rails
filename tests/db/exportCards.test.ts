// scripts/export-cards.sh: the file another project imports follow-up cards from and compares row for
// row. A changed byte here is a card that looks different there.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { dbDescribe } from "./helpers.js";

const TEST_URL = process.env.LOR_TEST_DATABASE_URL ?? "";
const run = (env: NodeJS.ProcessEnv = {}) =>
  spawnSync("scripts/export-cards.sh", [], { env: { ...process.env, DATABASE_URL: TEST_URL, ...env }, encoding: "utf8", timeout: 20_000 });
const exported = (env?: NodeJS.ProcessEnv) => {
  const out = run(env);
  expect(out).toMatchObject({ status: 0, stderr: "" });
  return out.stdout;
};

// The import's contract. A new column on the table is a change to it, so this list is written out.
const COLUMNS = [
  "id", "origin_key", "kind", "subject", "body", "links", "project_name", "project_root", "t3_environment_id",
  "t3_project_id", "t3_thread_id", "thread_title", "source", "state", "snoozed_until", "reply_id", "reply_text",
  "replied_at", "reply_delivered_at", "reply_thread_id", "created_by", "created_at", "updated_at", "settled_at",
];

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const EARLY = "2026-12-24T23:30:00.000001+00:00";
const LATE = "2026-12-25T08:51:00.123456+00:00";
const BODY = 'Zwei "Optionen":\n\n1. ja\r\n2.\tnein \\ später 🚀\u2028日本語\n';
const LINKS = [{ label: "Entwurf „1“", url: "https://example.com/d?a=1&b=2" }, { label: 'a "b"\nc', url: "https://example.com/e" }, { label: "é", url: "https://example.com/f" }];

/** Three cards, inserted out of order: A and B share a created_at, C is older than both. */
async function seedCards() {
  await sql`INSERT INTO follow_up_card (id, kind, subject, body, project_name, source, created_at, updated_at)
    VALUES (${B}, 'look', 'Bare', '', 'Astromech', 'agent', ${LATE}::text::timestamptz, ${LATE}::text::timestamptz)`;
  await sql`INSERT INTO follow_up_card (id, origin_key, kind, subject, body, links, project_name, project_root, t3_environment_id,
      t3_project_id, t3_thread_id, thread_title, source, state, snoozed_until, reply_id, reply_text, replied_at,
      reply_delivered_at, reply_thread_id, created_by, created_at, updated_at, settled_at)
    VALUES (${A}, 'k', 'decide', 'Full', ${BODY}, ${sql.json(LINKS)}, 'Astromech', '/srv/astromech', 'env-1',
      'p-1', 't-1', 'Ship it', 'settle', 'settled', ${LATE}::text::timestamptz, ${C}, ${BODY}, ${LATE}::text::timestamptz,
      ${LATE}::text::timestamptz, 't-2', 't3-frontend', ${LATE}::text::timestamptz, ${LATE}::text::timestamptz, ${LATE}::text::timestamptz)`;
  await sql`INSERT INTO follow_up_card (id, kind, subject, body, project_name, source, created_at)
    VALUES (${C}, 'warning', 'Oldest', 'x', 'Astromech', 'agent', ${EARLY}::text::timestamptz)`;
}

const rowsInUtc = () => sql.begin(async (tx) => {
  await tx`SET LOCAL TIME ZONE 'UTC'`;
  return (await tx<{ line: string }[]>`SELECT row_to_json(c)::text AS line FROM follow_up_card c ORDER BY created_at, id`).map((r) => r.line);
});

dbDescribe("scripts/export-cards.sh", () => {
  it("prints each row as Postgres renders it in UTC, oldest first and then by id, and changes nothing", async () => {
    await seedCards();
    const before = await rowsInUtc();
    const out = exported();
    expect(out).toBe(before.map((line) => `${line}\n`).join(""));
    expect(out.trimEnd().split("\n").map((line) => JSON.parse(line).id)).toEqual([C, A, B]);
    expect(await rowsInUtc()).toEqual(before);
  });

  it("gives every line the table's columns as keys, in order", async () => {
    const columns = await sql<{ name: string }[]>`SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'follow_up_card' ORDER BY ordinal_position`;
    expect(columns.map((c) => c.name)).toEqual(COLUMNS);
    await seedCards();
    const lines = exported().trimEnd().split("\n");
    expect(lines).toHaveLength(3);
    for (const line of lines) expect(Object.keys(JSON.parse(line))).toEqual(COLUMNS);
  });

  it("keeps awkward text, several links and unset columns intact on one line each", async () => {
    await seedCards();
    const [, full, bare] = exported().trimEnd().split("\n").map((line) => JSON.parse(line));
    expect(full).toMatchObject({ body: BODY, reply_text: BODY, links: LINKS });
    expect(Object.values(full)).not.toContain(null);
    expect(bare).toEqual({
      ...Object.fromEntries(COLUMNS.map((c) => [c, null])),
      id: B, kind: "look", subject: "Bare", body: "", links: [], project_name: "Astromech", source: "agent", state: "open", created_at: LATE, updated_at: LATE,
    });
  });

  it("prints microseconds in UTC whatever time zone the database, the role or the shell defaults to", async () => {
    await seedCards();
    const utc = exported();
    expect(utc).toContain(`"created_at":"${EARLY}"`);
    expect(utc).toContain(`"created_at":"${LATE}"`);
    const [{ db }] = await sql<[{ db: string }]>`SELECT quote_ident(current_database()) AS db`;
    // The role's setting is scoped to this database, so it cannot reach another one on a shared server.
    for (const target of [`DATABASE ${db}`, `ROLE CURRENT_USER IN DATABASE ${db}`]) {
      await sql.unsafe(`ALTER ${target} SET timezone = 'Asia/Kolkata'`);
      try {
        const zone = spawnSync("psql", [TEST_URL, "-XAtc", "SHOW timezone"], { encoding: "utf8" });
        expect(zone.stdout).toBe("Asia/Kolkata\n");
        expect(exported()).toBe(utc);
      } finally {
        await sql.unsafe(`ALTER ${target} RESET timezone`);
      }
    }
    expect(exported({ PGTZ: "Asia/Kolkata" })).toBe(utc);
  });

  it("reads in a read-only transaction", async () => {
    await seedCards();
    // For this table's rows, this overload is a closer match than the built-in row_to_json(record), so
    // the script's own statement reports the transaction it runs in.
    await sql`CREATE FUNCTION public.row_to_json(follow_up_card) RETURNS json LANGUAGE sql
      AS $$ SELECT to_json(current_setting('transaction_read_only')) $$`;
    try {
      expect(exported()).toBe('"on"\n'.repeat(3));
    } finally {
      await sql`DROP FUNCTION public.row_to_json(follow_up_card)`;
    }
  });

  it("prints nothing and succeeds for an empty table", () => {
    expect(exported()).toBe("");
  });

  it("fails with nothing on stdout when the database is unreachable or has no such table", () => {
    const unreachable = run({ DATABASE_URL: "postgres:///life_on_rails_test?host=/nonexistent" });
    expect(unreachable.status).not.toBe(0);
    expect(unreachable.stdout).toBe("");

    const url = new URL(TEST_URL);
    url.pathname = "/template1";
    const tableless = run({ DATABASE_URL: url.href });
    expect(tableless.status).not.toBe(0);
    expect(tableless.stdout).toBe("");
    expect(tableless.stderr).toContain('"follow_up_card" does not exist');
  });

  it("reads DATABASE_URL, and LoR's own database without it", () => {
    // A stand-in psql that prints the address it was given: the real database is never opened.
    const bin = mkdtempSync(path.join(tmpdir(), "lor-export-cards-"));
    try {
      writeFileSync(path.join(bin, "psql"), '#!/bin/sh\nprintf "%s\\n" "$1"\n');
      chmodSync(path.join(bin, "psql"), 0o755);
      const PATH = `${bin}:${process.env.PATH}`;
      expect(exported({ PATH })).toBe(`${TEST_URL}\n`);
      expect(exported({ PATH, DATABASE_URL: undefined })).toBe("postgres:///life_on_rails?host=/var/run/postgresql\n");
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  });
});
