import { describe, expect, it } from "vitest";
import { descendantSet, hoursByIntent, mergeIntervals, mergedHours, weekWindow } from "../../src/server/hours.js";

const h = 3600_000;
const edge = (fromId: string, toId: string, kind = "measures") => ({ fromId, toId, kind });

describe("intervals", () => {
  it("merges overlapping and touching spans, so shared minutes count once", () => {
    const spans = [{ t: 9 * h, tEnd: 10 * h }, { t: 9.5 * h, tEnd: 10.5 * h }, { t: 10.5 * h, tEnd: 11 * h }];
    expect(mergeIntervals(spans)).toEqual([{ t: 9 * h, tEnd: 11 * h }]);
    expect(mergedHours(spans)).toBeCloseTo(2);
  });

  it("drops empty and backwards spans", () => {
    expect(mergeIntervals([{ t: 5, tEnd: 5 }, { t: 9, tEnd: 3 }])).toEqual([]);
  });
});

describe("descendantSet", () => {
  it("is the intent and everything that counts toward it, by measures links only", () => {
    const set = descendantSet("g", [edge("p", "g"), edge("t", "p"), edge("x", "other"), edge("b", "g", "blocks"), edge("d", "p", "derived_from")]);
    expect([...set].sort()).toEqual(["g", "p", "t"]);
  });

  it("walks a cycle once", () => {
    expect([...descendantSet("a", [edge("b", "a"), edge("a", "b")])].sort()).toEqual(["a", "b"]);
  });
});

describe("hoursByIntent", () => {
  const span = (intentId: string, from: number, to: number) => ({ intentId, t: from * h, tEnd: to * h });

  it("gives a goal its own hours and its descendants', and a child only its own", () => {
    const hours = hoursByIntent(["goal", "project", "task"], [edge("project", "goal"), edge("task", "project")],
      [span("goal", 1, 2), span("project", 3, 5), span("task", 6, 6.5)], 0, 24 * h);
    expect(hours.get("goal")).toBe(3.5);
    expect(hours.get("project")).toBe(2.5);
    expect(hours.get("task")).toBe(0.5);
  });

  it("counts time two descendants both hold once", () => {
    const hours = hoursByIntent(["goal"], [edge("a", "goal"), edge("b", "goal")], [span("a", 1, 3), span("b", 2, 4)], 0, 24 * h);
    expect(hours.get("goal")).toBe(3);
  });

  it("clips a span to the window and leaves out what is outside it", () => {
    const hours = hoursByIntent(["g"], [], [span("g", 8, 12), span("g", 30, 31)], 10 * h, 24 * h);
    expect(hours.get("g")).toBe(2);
  });

  it("is zero, not missing, for an intent with no committed time", () => {
    expect(hoursByIntent(["g"], [], [], 0, h).get("g")).toBe(0);
  });

  it("keeps short positive commitments above zero, including a ten-second slice across the window start", () => {
    const s = 1000;
    const oneMinute = hoursByIntent(["g"], [], [{ intentId: "g", t: h, tEnd: h + 60 * s }], 0, 24 * h).get("g")!;
    const tenSecondsIn = hoursByIntent(["g"], [], [{ intentId: "g", t: 10 * h - 50 * s, tEnd: 10 * h + 10 * s }], 10 * h, 24 * h).get("g")!;
    expect(oneMinute).toBeGreaterThan(0);
    expect(oneMinute).toBeCloseTo(1 / 60, 6);
    expect(tenSecondsIn).toBeGreaterThan(0);
    expect(tenSecondsIn).toBeCloseTo(10 / 3600, 6);
  });
});

describe("weekWindow", () => {
  it("starts at local midnight six days before today, across a clock change", () => {
    // Sun 1 Nov 2026 is the end of daylight time in Los Angeles; the window opens on Thu 29 Oct, still on PDT.
    const now = new Date("2026-11-04T20:00:00Z");
    const w = weekWindow(now, "America/Los_Angeles");
    expect(w.from.toISOString()).toBe("2026-10-29T07:00:00.000Z");
    expect(w.to).toBe(now);
  });
});
