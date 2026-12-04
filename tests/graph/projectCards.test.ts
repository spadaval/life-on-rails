// The pure parts of a project's card (src/server/graph.ts): the outcome read from its page, and which
// open task is the one to do next.
import { describe, expect, it } from "vitest";
import { type GraphNode, firstParagraph, nextActionOrder, renderGraph } from "../../src/server/graph.js";

describe("firstParagraph", () => {
  it("skips the title and takes the first paragraph as one line", () => {
    expect(firstParagraph("# Offline maps\n\nDownload a region's trails and tiles\nbefore a hike.\n\n## Open questions\n- Which tile provider?\n")).toBe(
      "Download a region's trails and tiles before a hike.",
    );
  });

  it("takes text straight under a heading, without the heading", () => {
    expect(firstParagraph("## Why\nSo a hike works with no signal.\n")).toBe("So a hike works with no signal.");
  });

  it("drops wiki links, markdown links, emphasis and list marks, keeping their words", () => {
    expect(firstParagraph("See [[topics/tile-providers]] and [[people/maya|Maya]], the **spec** in [the doc](https://example.com/x) and `tiles`.")).toBe(
      "See tile providers and Maya, the spec in the doc and tiles.",
    );
    expect(firstParagraph("# Plan\n\n- [ ] Regions, not whole states\n- Vector tiles\n")).toBe("Regions, not whole states Vector tiles");
  });

  it("has nothing to say for an empty page or one of headings only, and cuts a long paragraph", () => {
    expect(firstParagraph("")).toBeNull();
    expect(firstParagraph("# Title\n\n## Section\n")).toBeNull();
    const long = firstParagraph("word ".repeat(200), 40)!;
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("…")).toBe(true);
  });
});

const task = (title: string, over: Partial<GraphNode> = {}): GraphNode =>
  ({ id: title, type: "task", title, status: "active", assignee: "owner", flagged_at: null, due_at: null, created_at: "2026-11-01T00:00:00.000Z", ...over }) as GraphNode;

describe("nextActionOrder", () => {
  it("puts what the owner can act on first: flagged, then by due date, then the oldest", () => {
    const rows = [
      task("undated, newer", { created_at: "2026-11-03T00:00:00.000Z" }),
      task("undated, older"),
      task("due later", { due_at: "2026-12-20T00:00:00.000Z" }),
      task("due sooner", { due_at: "2026-12-10T00:00:00.000Z" }),
      task("flagged", { flagged_at: "2026-12-01T00:00:00.000Z" }),
    ];
    expect(rows.sort(nextActionOrder).map((t) => t.title)).toEqual(["flagged", "due sooner", "due later", "undated, older", "undated, newer"]);
  });

  it("puts the agent's tasks after the owner's, and waiting ones last, whatever their dates", () => {
    const rows = [
      task("waiting, due first", { status: "waiting", due_at: "2026-12-01T00:00:00.000Z" }),
      task("the agent's, due first", { assignee: "agent", due_at: "2026-12-02T00:00:00.000Z" }),
      task("mine, undated"),
    ];
    expect(rows.sort(nextActionOrder).map((t) => t.title)).toEqual(["mine, undated", "the agent's, due first", "waiting, due first"]);
  });
});

describe("renderGraph", () => {
  it("prints a project's last change and next step under it, saying when one is read rather than written", () => {
    const project = { ...task("Offline maps"), type: "project", week_hours: 2, weekly_hour_target: null, tasks_done: 0, tasks_total: 0, parents: [] } as unknown as GraphNode;
    const md = renderGraph([project], {
      "Offline maps": {
        page: null, outcome: null, tasks: ["t1"],
        last_change: { text: "Done: Pick the tile provider", at: "2026-12-01T10:00:00.000Z", from: "task" },
        next_step: { text: "Benchmark a region download", from: "summary", task_id: null },
      },
    });
    expect(md).toContain("  - last change: Done: Pick the tile provider (from a finished task), 2026-12-01");
    expect(md).toContain("  - next step: Benchmark a region download\n");
  });
});
