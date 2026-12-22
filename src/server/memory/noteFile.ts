// A note file: optional `key: value` lines between `---` fences, then the text. LoR reads
// title, the subject and digest from them, and leaves every other line as it found it.

export interface Header {
  /** The lines between the fences, as written. */
  lines: string[];
  values: Map<string, string>;
  newline: string;
  /** The file has no fences at all. */
  bare: boolean;
}

const LINE = /^([A-Za-z_][\w -]*):(?:[ \t]+(.*?)|)[ \t]*$/;

function unquote(value: string): string {
  if (/^".*"$/.test(value)) {
    try {
      return String(JSON.parse(value));
    } catch {
      return value.slice(1, -1);
    }
  }
  return /^'.*'$/.test(value) ? value.slice(1, -1).replaceAll("''", "'") : value;
}

export function splitNote(source: string): { header: Header; body: string } {
  const text = source.replace(/^\uFEFF/, "");
  const none = { header: { lines: [], values: new Map<string, string>(), newline: "\n", bare: true }, body: text };
  const open = /^---[ \t]*(\r?\n)/.exec(text);
  if (!open) return none;
  const lines: string[] = [];
  let at = open[0].length;
  while (at < text.length) {
    const end = text.indexOf("\n", at);
    const line = text.slice(at, end < 0 ? text.length : end).replace(/\r$/, "");
    at = end < 0 ? text.length : end + 1;
    if (/^---[ \t]*$/.test(line)) {
      const values = new Map<string, string>();
      for (const l of lines) {
        const m = LINE.exec(l);
        if (m && !values.has(m[1]!)) values.set(m[1]!, unquote(m[2] ?? ""));
      }
      return { header: { lines, values, newline: open[1]!, bare: false }, body: text.slice(at) };
    }
    // A rule at the top of ordinary text is not a header.
    if (line.trim() && !LINE.test(line) && !/^(\s|#|- )/.test(line)) return none;
    lines.push(line);
  }
  return none;
}

const quote = (value: string) =>
  /^[\p{L}\p{N}][^\p{Cc}]*$/u.test(value) && !/: |:$| #|\s$|^(true|false|null|yes|no|on|off|~|[\d.eE+-]+)$/i.test(value)
    ? value
    : JSON.stringify(value);

/** Set one line in place, or remove it with null. */
export function setHeader(header: Header, key: string, value: string | null): void {
  if (value !== null && header.values.get(key) === value) return;
  const at = header.lines.findIndex((l) => LINE.exec(l)?.[1] === key);
  if (value === null) {
    if (at >= 0) header.lines.splice(at, 1);
    header.values.delete(key);
    return;
  }
  const line = `${key}: ${key === "digest" ? value : quote(value)}`;
  if (at >= 0) header.lines[at] = line;
  else header.lines.push(line);
  header.values.set(key, value);
}

export function joinNote(header: Header, body: string): string {
  return ["---", ...header.lines, "---", ""].join(header.newline) + body;
}
