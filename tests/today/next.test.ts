import { describe, expect, it } from "vitest";
import { type Candidate, rankCandidates, suggestFrom, workRunMinutes } from "../../src/server/nextAction.js";

const TZ = "America/New_York";
const today = "2026-10-14";
// Local hours on Wed 2026-10-14 in New York (EDT = UTC-4).
const at = (hour: number, minute = 0, day = 14) => Date.UTC(2026, 9, day, hour + 4, minute);

const cand = (title: string, over: Partial<Candidate> = {}): Candidate => ({
  intent_id: title, task_id: title, title, kind: "task", project: null, goals: [], due: null, overdue: false, flagged: false,
  estimate_min: null, guess_min: null, last_worked: null, at_place: false, created_at: "2026-10-01T00:00:00Z", ...over,
});
const ctx = { now: at(12), today, stretch_min: 60, place: null };

describe("one next action for a free stretch", () => {
  it("puts what is due first and says why", () => {
    const ranked = rankCandidates([cand("Tidy"), cand("Renew the passport", { due: "2026-10-14" }), cand("Pay the bill", { due: "2026-10-12", overdue: true })], ctx, TZ);
    expect(ranked.map((p) => [p.title, p.reason])).toEqual([
      ["Pay the bill", "Overdue since Mon 12 Oct."],
      ["Renew the passport", "Due today."],
      ["Tidy", "Next in your open tasks."],
    ]);
  });

  it("leaves out what is estimated longer than the stretch, and claims a fit only for an estimate", () => {
    const ranked = rankCandidates([
      cand("Write the report", { estimate_min: 120, due: today }),
      cand("Call back", { estimate_min: 15 }),
      cand("Sort receipts", { guess_min: 40 }),
      cand("Read the paper"),
    ], ctx, TZ);
    expect(ranked.map((p) => p.title)).toEqual(["Call back", "Read the paper", "Sort receipts"]);
    expect(ranked.map((p) => [p.length, p.fits])).toEqual([
      [{ minutes: 15, source: "estimate" }, true],
      [null, null],
      // A guess from past sessions is said as a guess, and never as fitting.
      [{ minutes: 40, source: "guess" }, null],
    ]);
  });

  it("weighs a goal short of its week, recent work and the place the phone is at", () => {
    const goal = (hours: number) => [{ id: "g", title: "Ship LoR", hours, target: 10 }];
    const ranked = rankCandidates([
      cand("Fix a bug", { goals: goal(2) }),
      cand("Water plants", { at_place: true }),
      cand("Draft post", { project: { id: "p", title: "Blog" }, last_worked: at(18, 0, 13) }),
    ], { ...ctx, place: "Home" }, TZ);
    expect(ranked.map((p) => [p.title, p.reason])).toEqual([
      ["Water plants", "You're at Home."],
      ["Fix a bug", "Ship LoR has 2h of its 10h this week."],
      ["Draft post", "You worked on Blog yesterday."],
    ]);
    // Without a place, being at it says nothing.
    expect(rankCandidates([cand("Water plants", { at_place: true })], ctx, TZ)[0]!.reason).toBe("Next in your open tasks.");
  });

  it("offers an alternative from another project, and a break when the stretch is short or there is none", () => {
    const p = (id: string) => ({ project: { id, title: id } });
    const ranked = rankCandidates([cand("A1", { ...p("A"), due: today }), cand("A2", { ...p("A"), flagged: true }), cand("B1", p("B"))], ctx, TZ);
    const stretch = { t_start: new Date(at(12)).toISOString(), t_end: new Date(at(13)).toISOString(), minutes: 60, starts_now: true };
    const s = suggestFrom(stretch, ranked, 0, true);
    expect([s.pick?.title, s.alternative?.title, s.rest]).toEqual(["A1", "B1", null]);

    expect(suggestFrom({ ...stretch, minutes: 20 }, ranked, 0, true).rest).toEqual({ minutes: 10, reason: "Only 20m free" });
    expect(suggestFrom(stretch, ranked, 125, true).rest).toEqual({ minutes: 15, reason: "2h 5m of work with no break" });
    const alone = suggestFrom(stretch, ranked.slice(0, 1), 0, true);
    expect([alone.alternative, alone.rest]).toEqual([null, { minutes: 15, reason: "Nothing else is open" }]);
  });

  it("says why there is nothing to start", () => {
    expect(suggestFrom(null, [], 0, false).note).toBe("No free stretch of 15 minutes is left today.");
    const stretch = { t_start: "", t_end: "", minutes: 30, starts_now: true };
    expect(suggestFrom(stretch, [], 0, false)).toMatchObject({ pick: null, note: "No open tasks or written next steps.", rest: { minutes: 15 } });
    expect(suggestFrom(stretch, [], 0, true).note).toBe("Every open task is estimated longer than 30m.");
  });

  it("measures the run of work that just ended, broken by a gap of ten minutes", () => {
    const b = (h1: number, m1: number, h2: number, m2: number) => ({ t: at(h1, m1), tEnd: at(h2, m2) });
    expect(workRunMinutes([b(9, 0, 10, 0), b(10, 5, 11, 0), b(11, 2, 11, 55)], at(12))).toBe(175);
    expect(workRunMinutes([b(9, 0, 10, 0), b(10, 30, 11, 55)], at(12))).toBe(85);
    // Ended more than ten minutes ago: no run.
    expect(workRunMinutes([b(9, 0, 11, 0)], at(12))).toBe(0);
  });
});
