import { describe, expect, it } from "vitest";
import { MAX_POINT_GAP_MS, planReconstruction, supportOf } from "../../src/server/attribution/reconstruct.js";

const m = (min: number) => min * 60_000;

describe("supportOf", () => {
  it("joins points at most 15 minutes apart, and a lone point supports nothing", () => {
    expect(supportOf([m(0), m(10), m(25), m(60)], [])).toEqual([{ t: m(0), tEnd: m(25) }]);
    expect(supportOf([m(0), m(0) + MAX_POINT_GAP_MS + 1], [])).toEqual([]);
    expect(supportOf([m(5)], [{ t: m(30), tEnd: m(40) }])).toEqual([{ t: m(30), tEnd: m(40) }]);
  });
});

describe("planReconstruction", () => {
  const s = (t: number, tEnd: number, intentId: string, support = [{ t: m(t), tEnd: m(tEnd) }]) => ({ t: m(t), tEnd: m(tEnd), intentId, support });

  it("claims only supported, unprotected time, leaves conflicts unknown, and drops scraps under a minute", () => {
    const plan = planReconstruction(
      [s(0, 30, "a", [{ t: m(0), tEnd: m(20) }]), s(15, 40, "b"), s(50, 50.5, "a"), s(60, 90, "a")],
      [{ t: m(70), tEnd: m(80) }],
    );
    expect(plan.pieces).toEqual([
      { t: m(0), tEnd: m(15), intentId: "a", slice: 0 },
      { t: m(20), tEnd: m(40), intentId: "b", slice: 1 },
      { t: m(60), tEnd: m(70), intentId: "a", slice: 3 },
      { t: m(80), tEnd: m(90), intentId: "a", slice: 3 },
    ]);
    expect(plan.unsupported).toEqual([{ slice: 0, t: m(20), tEnd: m(30) }]);
    expect(plan.conflicts).toEqual([{ t: m(15), tEnd: m(20) }]);
    expect(plan.protected).toEqual([{ slice: 3, t: m(70), tEnd: m(80) }]);
  });

  it("does not count the same time twice for two slices with one label", () => {
    const plan = planReconstruction([s(0, 30, "a"), s(20, 40, "a")], []);
    expect(plan.pieces).toEqual([
      { t: m(0), tEnd: m(30), intentId: "a", slice: 0 },
      { t: m(30), tEnd: m(40), intentId: "a", slice: 1 },
    ]);
  });
});
