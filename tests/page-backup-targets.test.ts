import { expect, it } from "vitest";
import { requireBackupTargets } from "./page-backup/targets.js";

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
