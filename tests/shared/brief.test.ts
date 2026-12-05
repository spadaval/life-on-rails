import { describe, expect, it } from "vitest";
import { BRIEF_LEAD_MAX, briefSentence, splitBrief } from "../../src/components/format.js";

describe("splitBrief", () => {
  it("takes the first sentence of the first line, and leaves the rest of the line in the rest", () => {
    const { lead, rest } = splitBrief("Finish the spec before 14:00. Lena is waiting.\n\n- 09:30 standup");
    expect(lead).toBe("Finish the spec before 14:00.");
    expect(rest).toBe("Lena is waiting.\n\n- 09:30 standup");
  });

  it("does not split inside a time or a number", () => {
    expect(splitBrief("Run 12.5 km at 8.30 today.").lead).toBe("Run 12.5 km at 8.30 today.");
  });

  it("takes the whole first line when it has no full stop", () => {
    expect(splitBrief("Book the flights\n## This week\n- more")).toEqual({ lead: "Book the flights", rest: "## This week\n- more" });
  });

  it("leaves nothing to open on a one-line brief", () => {
    expect(splitBrief("  A quiet day.  \n")).toEqual({ lead: "A quiet day.", rest: "" });
  });

  it("does not end the action at a short prefix like Dr., but recognizes short complete sentences", () => {
    expect(splitBrief("Dr. Lee at 3 about the knee")).toEqual({ lead: "Dr. Lee at 3 about the knee", rest: "" });
    expect(splitBrief("Dr. Lee at 3. Bring the X-rays.")).toEqual({ lead: "Dr. Lee at 3.", rest: "Bring the X-rays." });
    expect(splitBrief("Call Mom. She needs your answer before she books her train ticket tomorrow.")).toEqual({
      lead: "Call Mom.",
      rest: "She needs your answer before she books her train ticket tomorrow.",
    });
    expect(briefSentence("Call Mom. She needs your answer before she books her train ticket tomorrow.")).toBe("Call Mom.");
  });

  it("keeps a.m./p.m. continuations in the action while still ending a sentence at a time", () => {
    expect(splitBrief("Meet at 9 a.m. at the station. Bring ID.")).toEqual({
      lead: "Meet at 9 a.m. at the station.",
      rest: "Bring ID.",
    });
    expect(splitBrief("Meet at 9 a.m. Bring ID.")).toEqual({
      lead: "Meet at 9 a.m.",
      rest: "Bring ID.",
    });
    expect(splitBrief("Call at 6 p.m. today. Agenda in mail.")).toEqual({
      lead: "Call at 6 p.m. today.",
      rest: "Agenda in mail.",
    });
    expect(splitBrief("Call at 6 p.m. Agenda in mail.")).toEqual({
      lead: "Call at 6 p.m.",
      rest: "Agenda in mail.",
    });
  });

  it("keeps the action to 60 characters: a longer one is cut at a word, and the rest keeps every word", () => {
    expect(BRIEF_LEAD_MAX).toBe(60);
    const exact = `${"x".repeat(59)}.`;
    expect(splitBrief(`${exact} Why.`)).toEqual({ lead: exact, rest: "Why." });

    const long = "Give Hawthorne Property Management written notice of the move-out before Friday. Two days left.\n\n- 09:30 standup";
    const { lead, rest } = splitBrief(long);
    expect(lead).toBe("Give Hawthorne Property Management written notice of the…");
    expect(lead.length).toBeLessThanOrEqual(60);
    expect(rest).toBe(long);
    expect(briefSentence(long)).toBe("Give Hawthorne Property Management written notice of the move-out before Friday.");
    expect(splitBrief("y".repeat(200)).lead).toBe(`${"y".repeat(59)}…`);
  });
});
