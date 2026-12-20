import { expect, it } from "vitest";
import { throwPageWriteError } from "../src/server/memory/pageWriteError.js";

it.each(["lor_topic_writer", "lor_dated_writer"])("translates only missing %s guard metadata without exposing SQL", schema => {
  expect.assertions(10);
  for (const table of ["control", "member"]) {
    const error = Object.assign(Error(`relation "${schema}.${table}" does not exist`), {
      code: "42P01", where: `PL/pgSQL function ${schema}.guard() line 4 at ${table === "control" ? "IF" : "assignment"}`,
      internal_query: "private SQL", query: "private query", path: "/private/vault",
    });
    try { throwPageWriteError(error); } catch (refusal) {
      expect(refusal).toMatchObject({ code: "page-guard-damaged", detail: {} });
      const message = (refusal as Error).message;
      expect(message).toContain("unrelated notes"); expect(message).toContain("not saved");
      expect(message).toContain("separate copy");
      expect(message).not.toMatch(/lor_|control|member|42P01|private|\/private/);
    }
  }
});

it("retains the original error for programming mistakes and unrelated missing tables", () => {
  const known = { code: "42P01", where: "PL/pgSQL function lor_topic_writer.guard() line 4 at IF" };
  for (const error of [
    new TypeError("unexpected app state"), Error("unexpected query"), null,
    Object.assign(Error('relation "public.page" does not exist'), known),
    Object.assign(Error('relation "lor_topic_writer.control" does not exist'), { code: "42P01" }),
    Object.assign(Error('relation "lor_topic_writer.control" does not exist'), { ...known, code: "XX000" }),
    Object.assign(Error('relation "lor_topic_writer.control" does not exist'), { ...known, where: "PL/pgSQL function unrelated() line 4 at IF" }),
    Object.assign(Error('relation "lor_topic_writer.control" does not exist'), { ...known, where: "PL/pgSQL function lor_dated_writer.guard() line 4 at IF" }),
    { message: 'relation "lor_topic_writer.control" does not exist', ...known },
  ]) {
    let caught: unknown = Symbol();
    try { throwPageWriteError(error); } catch (err) { caught = err; }
    expect(caught).toBe(error);
  }
});
