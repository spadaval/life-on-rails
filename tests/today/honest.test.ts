import { describe, expect, it } from "vitest";
import { elapsedBlocks, habitLogLabel, weekHoursLabel } from "../../src/components/format.js";
import { callsLine, evidenceKindFor, messagesLine, movementLine } from "../../src/server/habitEvidence.js";
import { type BreakdownBlock, type TodayView, dayBreakdown, renderToday } from "../../src/server/today.js";

describe("progress labels", () => {
  it("uses the habit’s own horizon, including zero today and no explicit target", () => {
    const logs = { logged: 3, logged_today: 0 };
    expect(habitLogLabel({ ...logs, frequency: 1, frequency_horizon: null })).toBe("0 of 1 logged today");
    expect(habitLogLabel({ ...logs, frequency: 2, frequency_horizon: "week" })).toBe("3 of 2 logged in the last 7 days");
    expect(habitLogLabel({ ...logs, frequency: null, frequency_horizon: "week" })).toBe("3 logged in the last 7 days");
  });

  it("marks a met target from the actual time, not the rounded label", () => {
    expect(weekHoursLabel(4.99, 5)).not.toContain("Target met");
    expect(weekHoursLabel(5, 5)).toBe("5 / 5h · Target met");
    expect(weekHoursLabel(13, 5)).toBe("13 / 5h · Target met");
  });
});

const H = 3_600_000;
const block = (from: number, to: number | null, over: Partial<BreakdownBlock> = {}): BreakdownBlock => ({
  t: from * H, tEnd: to === null ? null : to * H, committed: true, intent_id: "i", intent: "Ship it", system: false, ...over,
});

it("at the clock boundary shows a newly started timer but no zero-minute calendar fill", () => {
  const at = (hour: number) => new Date(hour * H).toISOString();
  const stay = { t_start: at(8), t_end: at(10) };
  const meeting = { t_start: at(9), t_end: at(10) };
  const timer = { t_start: at(9), t_end: null };
  expect(elapsedBlocks([stay, meeting], 9 * H)).toEqual([{ ...stay, t_end: at(9) }]);
  expect(stay.t_end).toBe(at(10));
  expect(elapsedBlocks([timer], 9 * H)).toEqual([timer]);
});

describe("where a day's time went", () => {
  it("always lists Work, Sleep, Leisure and Admin, in that order, at zero when nothing went to them", () => {
    const b = dayBreakdown([], 0, 24 * H);
    expect(b).toEqual({
      counted_s: 0, uncounted_s: 0, intents: [],
      categories: [{ title: "Work", seconds: 0 }, { title: "Sleep", seconds: 0 }, { title: "Leisure", seconds: 0 }, { title: "Admin", seconds: 0 }],
    });
  });

  it("counts committed time by category and by intent, and keeps uncommitted time out of the count", () => {
    const b = dayBreakdown(
      [
        block(0, 7, { intent_id: "s", intent: "Sleep", system: true }),
        block(9, 12, { intent_id: "w", intent: "Work", system: true }),
        block(12, 13, { intent_id: "m", intent: "Meetings", system: true }),
        block(13, 14),
        block(14, 14.5, { intent_id: "j", intent: "Jam Combo" }),
        block(15, 16),
        // A day at home: place time nobody labelled, and a calendar guess nobody confirmed.
        block(16, 20, { committed: false, intent_id: null, intent: null }),
        block(20, 21, { committed: false, intent_id: "m", intent: "Meetings", system: true }),
        // A running timer counts when it stops.
        block(21, null),
      ],
      0,
      24 * H,
    );
    expect(b.counted_s).toBe(13.5 * 3600);
    expect(b.uncounted_s).toBe(5 * 3600);
    expect(b.categories).toEqual([
      { title: "Work", seconds: 3 * 3600 }, { title: "Sleep", seconds: 7 * 3600 }, { title: "Leisure", seconds: 0 }, { title: "Admin", seconds: 0 },
      { title: "Meetings", seconds: 3600 },
    ]);
    expect(b.intents).toEqual([{ id: "i", title: "Ship it", seconds: 2 * 3600 }, { id: "j", title: "Jam Combo", seconds: 1800 }]);
  });

  it("clips a block to the day, and to now", () => {
    // Sleep from 22:00 the night before to 07:00, read at 06:00.
    const b = dayBreakdown([block(-2, 7, { intent_id: "s", intent: "Sleep", system: true })], 0, 6 * H);
    expect(b.categories[1]).toEqual({ title: "Sleep", seconds: 6 * 3600 });
    expect(b.counted_s).toBe(6 * 3600);
  });
});

describe("which sensor speaks to a habit", () => {
  it("reads it from the habit's title", () => {
    expect(evidenceKindFor("Walk or work out")).toBe("movement");
    expect(evidenceKindFor("Workout")).toBe("movement");
    expect(evidenceKindFor("Call home")).toBe("calls");
    expect(evidenceKindFor("Calling family")).toBe("calls");
    expect(evidenceKindFor("Message a friend")).toBe("messages");
    expect(evidenceKindFor("PT exercises")).toBeNull();
    expect(evidenceKindFor("Weekly admin sweep (30 min)")).toBeNull();
    // "recall" and "context" hold "call" and "text" without being them.
    expect(evidenceKindFor("Recall yesterday's context")).toBeNull();
  });
});

describe("what was sensed, as a line", () => {
  const tz = "America/New_York";
  it("steps today, this week, and workouts", () => {
    expect(movementLine({ today: 4210, weekTotal: 21500, weekDays: 5, workouts: 2, lastDay: null })).toEqual({ line: "4,210 steps today · 21,500 steps in 7 days (5 days reported) · 2 workouts in the last 7 days", seen: true });
    expect(movementLine({ today: null, weekTotal: 1228, weekDays: 1, workouts: 0, lastDay: null }).line).toBe("1,228 steps in 7 days (1 day reported)");
  });

  it("a silent week says when the sensor last reported, and a sensor that never did names what is missing", () => {
    expect(movementLine({ today: null, weekTotal: 0, weekDays: 0, workouts: 0, lastDay: "2026-11-27" })).toEqual({ line: "No steps reported in the last 7 days. The last count came on 27 Nov.", seen: false });
    expect(movementLine({ today: null, weekTotal: 0, weekDays: 0, workouts: 0, lastDay: null }).line).toBe("No steps or workouts reported");
    expect(callsLine([], new Date("2026-11-15T18:23:00Z"), tz).line).toBe("No calls recorded in the last 7 days. The last was on 15 Nov.");
    expect(callsLine([], null, tz).line).toBe("No calls reported");
    expect(messagesLine({ sent: 0, people: [], last: null }, tz).line).toBe("No sent messages reported");
  });

  it("calls name the longest first, and messages the busiest conversations", () => {
    const calls = [
      { name: "Priya", at: new Date("2026-12-01T17:00:00Z"), duration_s: 300 },
      { name: "Amma", at: new Date("2026-12-02T17:00:00Z"), duration_s: 2520 },
    ];
    expect(callsLine(calls, null, tz).line).toBe("2 calls in the last 7 days · Amma 42m Wed, Priya 5m Tue");
    expect(messagesLine({ sent: 34, people: ["Neha", "Arjun", "Priya", "Lena", "Sam"], last: null }, tz).line).toBe("34 messages sent to 5 people in the last 7 days · Neha, Arjun, Priya and 2 more");
    expect(messagesLine({ sent: 1, people: ["Neha"], last: null }, tz).line).toBe("1 message sent to 1 person in the last 7 days · Neha");
    expect(messagesLine({ sent: 2, people: [], unnamed: 2, last: null }, tz).line).toBe("2 messages sent to 2 chats in the last 7 days");
    expect(messagesLine({ sent: 3, people: ["Neha"], unnamed: 2, last: null }, tz).line).toBe("3 messages sent to 3 chats in the last 7 days · Neha and 2 unnamed");
  });
});

describe("weekly hours display", () => {
  it("reserves No data yet for zero time and keeps short positive commitments positive", () => {
    expect(weekHoursLabel(0, null)).toBe("No data yet");
    expect(weekHoursLabel(0, 5)).toBe("No data yet · 5h a week");
    expect(weekHoursLabel(60 / 3600, null)).toBe("<0.1h");
    expect(weekHoursLabel(60 / 3600, 5)).toBe("<0.1 / 5h");
    expect(weekHoursLabel(10 / 3600, null)).toBe("<0.1h");
    expect(weekHoursLabel(10 / 3600, 5)).toBe("<0.1 / 5h");
    expect(weekHoursLabel(0.5, 5)).toBe("0.5 / 5h");
  });
});

describe("the day as text", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 9, 14, h + 4)).toISOString();
  const view = (now: string): TodayView => ({
    date: "2026-10-14", is_today: true, prev: "2026-10-13", next: "2026-10-15", now, timezone: "America/New_York",
    wake_start: at(8), wake_end: at(22), remaining_s: 14 * 3600, remaining_fraction: 1, running: null, planned: [], actual: [], gaps: [],
    day_start: at(0), day_end: at(24), coverage: null, phone: null, breakdown: dayBreakdown([], 0, 1), habits: [], reconstruction: { revision: "r", queued_at: null, exclusions: [] }, sessions: [],
  });

  it("at midnight says when the waking day starts, not that 14 hours are left", () => {
    const text = renderToday(view(at(0.5)));
    expect(text).toContain("The waking day starts at 08:00.");
    expect(text).not.toContain("Left in the waking day");
    expect(renderToday({ ...view(at(12)), remaining_s: 10 * 3600 })).toContain("Left in the waking day: 10h 0m.");
  });

  it("a day with nothing counted says No data yet, and unlabelled time is named as not counted", () => {
    const v = view(at(12));
    expect(renderToday(v)).toContain("No data yet: nothing on this day is counted.");
    const text = renderToday({ ...v, breakdown: { counted_s: 3600, uncounted_s: 23 * 3600, categories: [{ title: "Work", seconds: 3600 }], intents: [] } });
    expect(text).toContain("- Work (not a goal): 1h 0m");
    expect(text).toContain("- Not counted (unlabelled, or a guess nobody confirmed): 23h 0m");
  });
});
