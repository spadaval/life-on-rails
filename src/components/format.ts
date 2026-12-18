// Display helpers shared by the routes. Times render in the browser's zone,
// which is the owner's.
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 90 * 60) return `${Math.round(s / 60)}m ago`;
  if (s < 36 * 3600) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Only a live timer is visible at its exact start. Clip elapsed fill without changing the editor's bounds. */
export function elapsedBlocks<T extends { t_start: string; t_end: string | null }>(blocks: T[], now: number) {
  return blocks.filter((b) => {
    const start = Date.parse(b.t_start);
    return start < now || (start === now && b.t_end === null);
  }).map((b) => b.t_end && Date.parse(b.t_end) > now ? { ...b, t_end: new Date(now).toISOString() } : b);
}

export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

const round1 = (n: number) => String(Math.round(n * 10) / 10);

/** Committed hours formatted for display: positive time under 0.05h reads "<0.1", never "0". */
export function hoursAmount(hours: number): string {
  if (hours <= 0) return "0";
  const r = Math.round(hours * 10) / 10;
  return r > 0 ? String(r) : "<0.1";
}

/**
 * Weekly committed hours as a fact. Zero hours reads "No data yet", never 0 against a target:
 * an empty week is as likely a silent phone as time not spent. Any positive time stays positive.
 */
export function weekHoursLabel(hours: number, target: number | null, suffix = ""): string {
  if (hours > 0) {
    const h = hoursAmount(hours);
    if (!target) return `${h}h${suffix}`;
    const met = hours >= target ? " · Target met" : "";
    return `${h} / ${round1(target)}h${suffix}${met}`;
  }
  return target ? `No data yet · ${round1(target)}h a week` : "No data yet";
}

/** A sensor observation never enters either count. An unset frequency has no target to display. */
export function habitLogLabel(h: { frequency: number | null; frequency_horizon: string | null; logged: number; logged_today: number }): string {
  const weekly = h.frequency_horizon === "week";
  const count = weekly ? h.logged : h.logged_today;
  return `${count}${h.frequency ? ` of ${h.frequency}` : ""} logged ${weekly ? "in the last 7 days" : "today"}`;
}

export function pct(x: number | null | undefined): string {
  return x === null || x === undefined ? "—" : `${Math.round(x * 100)}%`;
}

const ymdUtc = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const dayDiff = (a: string, b: string) => Math.round((ymdUtc(a).getTime() - ymdUtc(b).getTime()) / 86_400_000);

/** "15 Oct", for a local calendar date. */
export const shortDate = (ymd: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(ymdUtc(ymd));

/** A due date the way a list reads it: Today, Tomorrow, a weekday within the week, else the date. */
export function dueLabel(ymd: string, today: string): string {
  const d = dayDiff(ymd, today);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d > 1 && d < 7) return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(ymdUtc(ymd));
  return shortDate(ymd);
}

/** "Fri 16 Oct". */
export const longDate = (ymd: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(ymdUtc(ymd));

/** The longest the one next action may be: the wall shows it at its largest size, and Today on one line. */
export const BRIEF_LEAD_MAX = 60;

/** Common abbreviations whose trailing period does not end a sentence. */
const BRIEF_ABBREV = /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof|vs|etc|e\.g|i\.e)\.$/i;
const MERIDIEM = /\b[ap]\.m\.$/i;

/**
 * The first sentence of a brief's first line, whole. Short complete sentences like "Call Mom."
 * end at their punctuation; common abbreviations like "Dr." in "Dr. Lee at 3" do not, and
 * "a.m." / "p.m." continue the sentence when followed by a lowercase/numeric continuation
 * ("Meet at 9 a.m. at the station.") while still ending it before a new sentence ("Meet at 9 a.m. Bring ID.").
 */
export function briefSentence(body: string): string {
  const line = body.trim().split("\n")[0] ?? "";
  for (const m of line.matchAll(/[.!?](?=\s|$)/g)) {
    const end = m.index! + 1;
    const prefix = line.slice(0, end);
    if (m[0] === ".") {
      if (BRIEF_ABBREV.test(prefix)) continue;
      if (MERIDIEM.test(prefix) && /^\s+[a-z0-9]/.test(line.slice(end))) continue;
    }
    return prefix;
  }
  return line;
}

/**
 * A brief's one next action, and everything after it. The agent writes the action as the first
 * sentence, and Today, the phone and the wall display all show the `lead` from here, so they agree.
 * It is never longer than BRIEF_LEAD_MAX: a longer sentence (a brief from before the write rule, or the
 * owner's own edit) is cut at a word, and then `rest` keeps the whole text so nothing is lost.
 */
export function splitBrief(body: string): { lead: string; rest: string } {
  const text = body.trim();
  const sentence = briefSentence(text);
  if (sentence.length <= BRIEF_LEAD_MAX) return { lead: sentence, rest: text.slice(sentence.length).trim() };
  const cut = sentence.slice(0, BRIEF_LEAD_MAX - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : cut.length);
  return { lead: `${atWord.replace(/[\s,;:]+$/, "")}…`, rest: text };
}
