import { describe, expect, it } from "vitest";
import {
  PATTERN_MIN_ENTRIES, type ReviewDay, type StepCandidate, calendarWeek, checkinPatterns, explainGaps, pickNextSteps, reviewWeeks, samePointBefore,
  timeSource, weekLabel, weekNoteSlug,
} from "../../src/server/review.js";

const LA = "America/Los_Angeles";

describe("weeks", () => {
  it("is the local calendar week, Monday to Sunday, cut at now while it runs", () => {
    const now = new Date("2026-12-10T20:00:00Z"); // Thu 10 Dec, 12:00 PST
    const { week, prev } = reviewWeeks(undefined, now, LA);
    expect([week.from, week.to, week.iso, week.current, week.days_begun]).toEqual(["2026-12-07", "2026-12-13", "2026-W50", true, 4]);
    expect(week.start.toISOString()).toBe("2026-12-07T08:00:00.000Z");
    expect(week.end).toEqual(now);
    expect([prev.from, prev.to, prev.current, prev.days_begun]).toEqual(["2026-11-30", "2026-12-06", false, 7]);
    expect(prev.end.toISOString()).toBe("2026-12-07T08:00:00.000Z");
    // Any day of a week opens it.
    expect(reviewWeeks("2026-12-02", now, LA).week.from).toBe("2026-11-30");
  });

  it("refuses a week that has not begun, and a bad date", () => {
    const now = new Date("2026-12-10T20:00:00Z");
    expect(() => reviewWeeks("2026-12-14", now, LA)).toThrow(/has not begun/);
    expect(() => reviewWeeks("2026-13-01", now, LA)).toThrow(/bad date/);
  });

  it("keeps local midnights across the end of daylight time: the week of 1 Nov is 169 hours", () => {
    const w = calendarWeek("2026-10-28", new Date("2026-12-01T00:00:00Z"), LA);
    expect([w.from, w.to]).toEqual(["2026-10-26", "2026-11-01"]);
    expect(w.start.toISOString()).toBe("2026-10-26T07:00:00.000Z"); // PDT
    expect(w.end.toISOString()).toBe("2026-11-02T08:00:00.000Z"); // PST
    expect((w.end.getTime() - w.start.getTime()) / 3600_000).toBe(169);
  });

  it("compares a running week with the same weekday and time the week before", () => {
    const now = new Date("2026-12-10T20:00:00Z");
    const { week, prev } = reviewWeeks(undefined, now, LA);
    expect(samePointBefore(week, prev, now, LA).toISOString()).toBe("2026-12-03T20:00:00.000Z");
    const past = reviewWeeks("2026-12-01", now, LA);
    expect(samePointBefore(past.week, past.prev, now, LA)).toEqual(past.prev.end);
  });

  it("labels weeks and names their note", () => {
    expect(weekLabel("2026-12-07", "2026-12-13")).toBe("7–13 Dec 2026");
    expect(weekLabel("2026-11-30", "2026-12-06")).toBe("30 Nov – 6 Dec 2026");
    expect(weekLabel("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(weekNoteSlug("2026-12-28")).toBe("weeks/2026-w53");
    expect(weekNoteSlug("2026-12-07")).toBe("weeks/2026-w50");
  });
});

describe("timeSource", () => {
  it("is the agent's for inferred blocks and agent labels, a rule's for auto rules, else the owner's", () => {
    expect(timeSource("inferred", "agent")).toBe("agent");
    expect(timeSource("auto_activity", "agent")).toBe("agent");
    expect(timeSource("auto_activity", "rule")).toBe("rule");
    expect(timeSource("manual", "ui")).toBe("owner");
    expect(timeSource(null, "ui")).toBe("owner");
  });
});

const cand = (c: Partial<StepCandidate> & Pick<StepCandidate, "rule" | "text">): StepCandidate => ({
  task_id: null, project_id: null, project: null, why: c.rule, order: 0, ...c,
});

describe("pickNextSteps", () => {
  it("takes overdue, then due, then behind-target, then quiet; at most three; one per task and project", () => {
    const picks = pickNextSteps([
      cand({ rule: "quiet", text: "Write the outline", project_id: "p3" }),
      cand({ rule: "behind", text: "Draft chapter 2", project_id: "p1", order: -2 }),
      cand({ rule: "due", text: "Pay rent", task_id: "t2", order: 20 }),
      cand({ rule: "overdue", text: "Renew passport", task_id: "t1", order: 10 }),
      cand({ rule: "overdue", text: "File taxes", task_id: "t0", order: 5 }),
    ]);
    expect(picks.map((p) => p.text)).toEqual(["File taxes", "Renew passport", "Pay rent"]);
    expect(picks[0]).not.toHaveProperty("order");
  });

  it("skips a second pick of the same project or task, and anything without text", () => {
    const picks = pickNextSteps([
      cand({ rule: "due", text: "Fix the tile", task_id: "t1", project_id: "p1", order: 1 }),
      cand({ rule: "behind", text: "Fix the tile", task_id: "t1", project_id: "p1" }),
      cand({ rule: "quiet", text: "Another step of p1", project_id: "p1" }),
      cand({ rule: "quiet", text: "  ", project_id: "p2" }),
      cand({ rule: "quiet", text: "Plan the trip", project_id: "p3" }),
    ]);
    expect(picks.map((p) => [p.rule, p.text])).toEqual([["due", "Fix the tile"], ["quiet", "Plan the trip"]]);
  });

  it("is empty when nothing qualifies", () => {
    expect(pickNextSteps([])).toEqual([]);
  });
});

const day = (date: string, hours: number, more: Partial<ReviewDay> = {}): ReviewDay => ({
  date, label: date, future: false, hours, by_source: { owner: hours, agent: 0, rule: 0 }, uncounted_hours: 0, phone_records: 10,
  habit_logs: 0, done: [], checkins: [], href: "", ...more,
});

describe("explainGaps", () => {
  it("says which days have not begun, which had no phone data, which had sensed time left uncounted, and an empty week before", () => {
    const gaps = explainGaps([
      day("2026-12-07", 2),
      day("2026-12-08", 0, { phone_records: 0 }),
      day("2026-12-09", 1, { uncounted_hours: 1.5 }),
      day("2026-12-10", 0),
      day("2026-12-11", 0, { future: true, phone_records: 0 }),
    ], 0);
    expect(gaps.map((g) => g.dates)).toEqual([[], ["2026-12-08"], ["2026-12-10"], ["2026-12-09"], []]);
    expect(gaps[0]!.text).toMatch(/has not begun/);
    expect(gaps[1]!.text).toMatch(/Nothing arrived from the phone/);
    expect(gaps[3]!.text).toMatch(/^1\.5h of sensed time/);
    expect(gaps[4]!.text).toMatch(/week before/);
  });

  it("says nothing for a full week of counted time", () => {
    expect(explainGaps([day("2026-12-07", 2), day("2026-12-08", 1)], 3)).toEqual([]);
  });
});

describe("checkinPatterns", () => {
  const hours = new Map([["d1", 5], ["d2", 5], ["d3", 1], ["d4", 0], ["d5", 4]]);
  const e = (d: string, hm: string, energy: number | null, mood: number | null = null) => ({ day: d, hm, energy, mood });

  it("describes nothing below the minimum, and says how many it needs", () => {
    const few = [e("d1", "09:00", 4), e("d2", "09:00", 4), e("d3", "15:00", 2)];
    expect(checkinPatterns(few, hours)).toEqual({ lines: [], needed: expect.stringMatching(new RegExp(`after ${PATTERN_MIN_ENTRIES} entries`)) });
    expect(checkinPatterns([], hours)).toEqual({ lines: [], needed: null });
  });

  it("needs entries on enough different days", () => {
    const sameDays = Array.from({ length: 10 }, (_, i) => e(i % 2 ? "d1" : "d2", "09:00", 3));
    expect(checkinPatterns(sameDays, hours).lines).toEqual([]);
  });

  it("with enough entries, compares days with more counted time and mornings, with their counts and no score", () => {
    const xs = [
      e("d1", "09:00", 4), e("d1", "18:00", 4), e("d2", "08:00", 5), e("d2", "20:00", 4),
      e("d3", "10:00", 2), e("d3", "16:00", 2), e("d4", "11:00", 3), e("d4", "21:00", 1), e("d5", "13:00", 4),
    ];
    const { lines, needed } = checkinPatterns(xs, hours);
    expect(needed).toBeNull();
    // Days with entries hold 0, 1, 4, 5, 5 hours: the middle is 4h. 5 entries on d1, d2, d5 (avg 4.2); 4 on d3, d4 (avg 2.0).
    expect(lines[0]).toEqual({ measure: "energy", text: "Energy you noted averaged 4.2 of 5 on days with 4h or more counted (5 entries), and 2.0 on days with less (4)." });
    // Before noon: 09, 08, 10, 11 (4, 5, 2, 3 = 3.5); from noon: 18, 20, 16, 21, 13 (4, 4, 2, 1, 4 = 3.0).
    expect(lines[1]).toEqual({ measure: "energy", text: "Energy noted before noon averaged 3.5 (4 entries); from noon on, 3.0 (5)." });
    expect(lines.every((l) => !/score/i.test(l.text))).toBe(true);
    // Mood has no entries, so it says nothing about mood.
    expect(lines.some((l) => l.measure === "mood")).toBe(false);
  });
});
