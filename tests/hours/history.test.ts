import { describe, expect, it } from "vitest";
import { evidenceKind } from "../../src/server/habitEvidence.js";
import { type HabitDay, habitProgress, habitWeeks, historyWeeks, hoursIn } from "../../src/server/history.js";
import { weekWindow } from "../../src/server/hours.js";

const LA = "America/Los_Angeles";
const h = 3600_000;

describe("historyWeeks", () => {
  it("is four comparable rolling weeks, oldest first, the last one the headline window up to now", () => {
    const now = new Date("2026-10-14T19:00:00Z"); // noon Wed in LA
    const weeks = historyWeeks(now, LA);
    expect(weeks.map((w) => [w.from, w.to, w.current])).toEqual([
      ["2026-09-17", "2026-09-23", false],
      ["2026-09-24", "2026-09-30", false],
      ["2026-10-01", "2026-10-07", false],
      ["2026-10-08", "2026-10-14", true],
    ]);
    // The current week is exactly the rolling seven local days the headline hours use.
    expect(weeks[3]!.start).toEqual(weekWindow(now, LA).from);
    expect(weeks[3]!.end).toEqual(now);
    // Each week starts at a local midnight and ends where the next starts: no gap, no overlap.
    for (let i = 0; i < 3; i++) expect(weeks[i]!.end).toEqual(weeks[i + 1]!.start);
    expect(weeks[0]!.start.toISOString()).toBe("2026-09-17T07:00:00.000Z");
  });

  it("follows local midnights across the end of daylight time", () => {
    // Sunday 1 November 2026 is 25 hours long in LA.
    const now = new Date("2026-11-05T20:00:00Z");
    const weeks = historyWeeks(now, LA);
    const w = weeks.find((x) => x.from <= "2026-11-01" && x.to >= "2026-11-01")!;
    expect(w.start.toISOString()).toBe("2026-10-30T07:00:00.000Z"); // PDT midnight
    expect(weeks[3]!.start.toISOString()).toBe("2026-10-30T07:00:00.000Z");
    expect(weeks[2]!.end.toISOString()).toBe("2026-10-30T07:00:00.000Z");
    // The week before the change ends at a PDT midnight; the week after it starts at a PST one.
    expect(historyWeeks(new Date("2026-11-12T20:00:00Z"), LA)[3]!.start.toISOString()).toBe("2026-11-06T08:00:00.000Z");
  });
});

describe("hoursIn", () => {
  it("clips to the window and counts shared minutes once", () => {
    const spans = [{ t: 9 * h, tEnd: 11 * h }, { t: 10 * h, tEnd: 12 * h }];
    expect(hoursIn(spans, 0, 24 * h)).toBeCloseTo(3);
    expect(hoursIn(spans, 10.5 * h, 24 * h)).toBeCloseTo(1.5);
    expect(hoursIn(spans, 12 * h, 24 * h)).toBe(0);
  });
});

const days = (logged: number[], sensed: (string | null)[] = []): HabitDay[] =>
  logged.map((n, i) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, logged: n, sensed: sensed[i] ?? null }));

describe("habit targets", () => {
  const weeks = historyWeeks(new Date("2026-10-28T19:00:00Z"), LA); // 1–7, 8–14, 15–21, 22–28 October

  it("a daily habit counts days that met the count, out of seven", () => {
    const d = days([1, 2, 0, 1, 1, 0, 2, ...Array(21).fill(0)]);
    const w = habitWeeks(d, weeks, 2, "day");
    expect(w[0]).toMatchObject({ from: "2026-10-01", logged: 7, done: 2, of: 7 });
    expect(habitWeeks(d, weeks, 1, "day")[0]).toMatchObject({ done: 5, of: 7 });
  });

  it("a weekly habit counts logs against its number, on any days", () => {
    const d = days([0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, ...Array(14).fill(0)]);
    expect(habitWeeks(d, weeks, 3, "week")[1]).toMatchObject({ logged: 3, done: 3, of: 3 });
    expect(habitProgress(d, 3, "week")).toEqual({ done: 0, of: 3, label: "0 of 3 in the last 7 days" });
  });

  it("sensed evidence alone never logs a day, adds to a count or moves a target", () => {
    const quiet = days(Array(28).fill(0));
    const sensed = days(Array(28).fill(0), Array(28).fill("9,000 steps · 1 workout"));
    expect(habitWeeks(sensed, weeks, 1, "day")).toEqual(habitWeeks(quiet, weeks, 1, "day"));
    expect(habitWeeks(sensed, weeks, 2, "week")).toEqual(habitWeeks(quiet, weeks, 2, "week"));
    expect(habitProgress(sensed, 1, "day")).toEqual({ done: 0, of: 1, label: "0 of 1 today" });
    expect(habitProgress(sensed, 2, "week").done).toBe(0);
  });
});

describe("evidenceKind", () => {
  it("is the chosen sensor, none when none was chosen, else the one the title names", () => {
    expect(evidenceKind(null, "Walk or work out")).toBe("movement");
    expect(evidenceKind("none", "Walk or work out")).toBeNull();
    expect(evidenceKind("calls", "Stay close to family")).toBe("calls");
    expect(evidenceKind(null, "PT exercises")).toBeNull();
  });
});
