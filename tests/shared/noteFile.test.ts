import { expect, test } from "vitest";
import { joinNote, setHeader, splitNote } from "../../src/server/memory/noteFile.js";

test("a file without a header is all text, a rule at the top included", () => {
  for (const text of ["", "# Boats\n", "---\n\nA rule, then prose.\n---\n", "---\ntitle: never closed\n"]) {
    expect(splitNote(text)).toMatchObject({ header: { lines: [] }, body: text });
  }
});

test("the text comes back byte for byte, with CRLF and no final newline", () => {
  const body = "\n# Boats\r\n\r\n---\r\nkeel: oak\r\n---\r\nno newline at the end";
  const { header } = splitNote("");
  setHeader(header, "title", "Boats");
  expect(splitNote(joinNote(header, body)).body).toBe(body);
  const windows = "---\r\ntitle: Boats\r\n---\r\n" + body;
  const read = splitNote(windows);
  expect(read.body).toBe(body);
  expect(joinNote(read.header, read.body)).toBe(windows);
});

test("lines LoR does not know stay as written, in place", () => {
  const text = "---\ntags:\n  - sea\n# mine\ntitle: Boats\naliases: [Ships]\n---\nx\n";
  const { header, body } = splitNote(text);
  setHeader(header, "title", "Boats");
  expect(joinNote(header, body)).toBe(text);
  setHeader(header, "title", "Small boats");
  setHeader(header, "person", "Ada Example");
  setHeader(header, "digest", null);
  expect(joinNote(header, body)).toBe("---\ntags:\n  - sea\n# mine\ntitle: Small boats\naliases: [Ships]\nperson: Ada Example\n---\nx\n");
});

test("any title survives a round trip", () => {
  for (const title of ["Boats: a list", "2026-12-22", "true", "\"quoted\"", "O'Hara", "'single'", "- dash", "a #tag", "ends with:", "Été", "100%", "[x]", "back\\slash", "* star"]) {
    const { header } = splitNote("");
    setHeader(header, "title", title);
    expect(splitNote(joinNote(header, "x")).header.values.get("title"), title).toBe(title);
  }
});
