// Grouping reconstructed pieces into sessions for reading (lor-1jxb): pure.
import { describe, expect, it } from "vitest";
import { type SessionBlock, evidenceTouches, groupSessions } from "../../src/server/attribution/sessions.js";

const M = 60_000;
const inferred = (id: string, from: number, to: number, intent = "A"): SessionBlock => ({ id, t: from * M, tEnd: to * M, origin: "inferred", intent_id: intent, committed: true });
const shape = (g: ReturnType<typeof groupSessions>) => g.map((s) => [s.blocks.join("+"), s.counted_s, s.between_s, s.excluded.join("+")]);

describe("groupSessions", () => {
  it("joins pieces of one label at most 15 minutes apart, and never counts the minutes between them", () => {
    expect(shape(groupSessions([inferred("a", 0, 10), inferred("b", 25, 30), inferred("c", 46, 50)], []))).toEqual([
      ["a+b", 900, 900, ""],
      ["c", 240, 0, ""],
    ]);
  });

  it("does not join across another label's counted time, but does across uncounted fill or the same label's timer", () => {
    const timerOther: SessionBlock = { id: "t", t: 10 * M, tEnd: 12 * M, origin: "manual", intent_id: "B", committed: true };
    expect(shape(groupSessions([inferred("a", 0, 10), timerOther, inferred("b", 12, 20)], []))).toEqual([["a", 600, 0, ""], ["b", 480, 0, ""]]);
    const fill: SessionBlock = { id: "f", t: 10 * M, tEnd: 12 * M, origin: "place", intent_id: "B", committed: false };
    const timerSame: SessionBlock = { id: "s", t: 12 * M, tEnd: 14 * M, origin: "manual", intent_id: "A", committed: true };
    // The same label's timer is not part of the session: it is the owner's, and the session does not count it.
    expect(shape(groupSessions([inferred("a", 0, 10), fill, timerSame, inferred("b", 14, 20)], []))).toEqual([["a+b", 960, 240, ""]]);
  });

  it("keeps labels apart, ignores open blocks, and takes in exclusions that overlap or touch the session", () => {
    const open: SessionBlock = { id: "o", t: 30 * M, tEnd: null, origin: "manual", intent_id: "A", committed: false };
    const groups = groupSessions([inferred("a", 0, 10), inferred("b", 10, 20, "B"), open], [
      { id: "x1", t: -5 * M, tEnd: 0 },
      { id: "x2", t: 21 * M, tEnd: 25 * M },
    ]);
    expect(shape(groups)).toEqual([["a", 600, 0, "x1"], ["b", 600, 0, ""]]);
  });
});

describe("evidenceTouches", () => {
  it("a point inside the span, or an interval that overlaps it", () => {
    expect(evidenceTouches({ t: 5, tEnd: null }, 0, 10)).toBe(true);
    expect(evidenceTouches({ t: 10, tEnd: null }, 0, 10)).toBe(true);
    expect(evidenceTouches({ t: 11, tEnd: null }, 0, 10)).toBe(false);
    expect(evidenceTouches({ t: 8, tEnd: 20 }, 0, 10)).toBe(true);
    expect(evidenceTouches({ t: 10, tEnd: 20 }, 0, 10)).toBe(false);
  });
});
