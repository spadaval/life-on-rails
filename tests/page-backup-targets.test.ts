import { expect, it } from "vitest";
import { provisioningSchema, requireBackupTargets, requireRecoveryTargets } from "./page-backup/targets.js";

const socket = "/fixture/socket";
const url = (role: string) => `postgres:///wiki_catalog_${role}_test?host=${socket}`;
const source = url("source"), recovery = url("recovery"), spare = url("backup");

it("requires each backup trial database in its own role before creating any pool", () => {
  expect(() => requireBackupTargets(source, recovery, spare, socket)).not.toThrow();
  for (const [first, second, third] of [
    [source, recovery, source + "&port=5432"], [source, recovery, recovery],
    [source, source, spare], [recovery, source, spare], [source, spare, recovery],
    [source, recovery, spare + "&port=5433"], [source, recovery, spare + "-other"], [source, recovery, ""],
  ] as const) {
    expect(() => requireBackupTargets(first, second, third, socket)).toThrow();
  }
});

it("checks the two-database release fixture independently of the spare", () => {
  expect(() => requireRecoveryTargets(source, recovery, socket)).not.toThrow();
  for (const [from, to] of [[source, source + "&port=5432"], [source, spare], [recovery, source], [spare, recovery]] as const)
    expect(() => requireRecoveryTargets(from, to, socket)).toThrow();
});

it("compares the same PG18 birthday constraint before and after restore and refuses schema drift", () => {
  const migrated = "    CONSTRAINT entity_birthday_valid CHECK ((((birthday_month IS NULL) = (birthday_day IS NULL)) AND ((birthday_month IS NULL) OR (((birthday_month >= 1) AND (birthday_month <= 12)) AND ((birthday_day >= 1) AND (birthday_day <= 31)))))),";
  const restored = "    CONSTRAINT entity_birthday_valid CHECK ((((birthday_month IS NULL) = (birthday_day IS NULL)) AND ((birthday_month IS NULL) OR ((birthday_month >= 1) AND (birthday_month <= 12) AND ((birthday_day >= 1) AND (birthday_day <= 31)))))),";
  const dump = (constraint: string) => "CREATE TABLE public.entity (\n" + constraint + "\n    id uuid\n);\n";
  const expected = provisioningSchema(dump(migrated));
  expect(provisioningSchema(dump(restored))).toBe(expected);
  for (const altered of [
    restored.replace("<= 12", "<= 13"), restored.replace("<= 31", "< 31"), restored.replace(" OR ", " AND "),
    restored.replace("birthday_day", "birthday_month"), restored.replace("entity_birthday_valid", "another_constraint"),
    "",
  ]) expect(provisioningSchema(dump(altered))).not.toBe(expected);
  expect(provisioningSchema(dump(restored).replace("id uuid", "id text"))).not.toBe(expected);
});
