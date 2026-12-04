import { expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { deleteBlock, recategorizeBlock } from "../../src/server/attribution/blocks.js";
import { lockBlocks, syncFill } from "../../src/server/attribution/fill.js";
import { ingest } from "../../src/server/device.js";
import { Refused } from "../../src/server/errors.js";
import { createIntent } from "../../src/server/intents.js";
import { addPlace, addRule, deleteRule, listApps, listRules } from "../../src/server/places.js";
import { getToday } from "../../src/server/today.js";
import { uuidv7 } from "../../src/shared/ids.js";
import { dbDescribe } from "./helpers.js";

const ui = { via: "ui" as const };
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 9, 14, h, m));
const hm = (d: Date) => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;

const app = (name: string, pkg: string, from: Date, to: Date) => ({
  id: uuidv7(), t_start: from.toISOString(), t_end: to.toISOString(), device: "pixel", source: "android", app: pkg,
  calendar_id: null, title: name, url: null, payload: { kind: "app" }, intent_hint: null,
});
const fix = (when: Date, lat = 35.8553, lon = -78.8752) => ({
  id: uuidv7(), t_start: when.toISOString(), t_end: null, device: "pixel", source: "android", app: null,
  calendar_id: null, title: null, url: null, payload: { kind: "location", lat, lon, accuracy_m: 12 }, intent_hint: null,
});

async function lane() {
  const rows = await sql<{ id: string; origin: string; t_start: Date; t_end: Date; intent: string | null; title: string | null; ruled: boolean; committed: boolean }[]>`
    SELECT b.id, b.origin, b.t_start, b.t_end, i.title AS intent, b.title,
      b.rule_id IS NOT NULL AS ruled, b.committed
    FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id ORDER BY b.t_start`;
  return rows.map((r) => ({ ...r, line: `${r.origin} ${hm(r.t_start)}-${hm(r.t_end)} ${r.intent ?? "-"}${r.ruled ? " ?" : ""}` }));
}

dbDescribe("phone and place fill", () => {
  it("fills by precedence: own blocks, calendar, phone apps, then places; a rule's guess is marked ? and counts for nothing; a label survives a re-sync", async () => {
    const work = await createIntent(sql, { type: "goal", title: "Work" }, ui);
    const lor = await createIntent(sql, { type: "project", title: "Ship LoR" }, ui);
    const rest = await createIntent(sql, { type: "goal", title: "Rest" }, ui);
    await addPlace(sql, { name: "Office", lat: 35.8553, lon: -78.8752, intentId: work.id });
    await addRule(sql, { app: "pkg.t3", intentId: lor.id });
    await sql`INSERT INTO google_sync_state (calendar_id, summary) VALUES ('cal', 'cal') ON CONFLICT DO NOTHING`;
    await sql`INSERT INTO google_event ${sql({ calendar_id: "cal", event_id: "standup", title: "Standup", t_start: at(15), t_end: at(15, 30) })}`;
    await sql`INSERT INTO time_block (id, t_start, t_end, origin, title) VALUES (${uuidv7()}, ${at(13, 40)}, ${at(13, 50)}, 'manual', 'call')`;

    const fixes = [0, 20, 40, 60, 80, 100, 120, 140, 160, 180].map((m) => fix(new Date(at(13).getTime() + m * 60_000)));
    await ingest({
      device: "pixel",
      observations: [
        app("T3 Code", "pkg.t3", at(13, 30), at(13, 45)),
        app("YouTube", "pkg.youtube", at(14), at(14, 20)),
        app("Settings", "pkg.settings", at(14, 40), at(14, 41)),
        ...fixes,
      ],
    });
    expect((await lane()).map((b) => b.line)).toEqual([
      "place 12:50-13:30 Work ?",
      "auto_activity 13:30-13:40 Ship LoR ?",
      "manual 13:40-13:50 -",
      "place 13:50-14:00 Work ?",
      "auto_activity 14:00-14:20 -",
      "place 14:20-15:00 Work ?",
      "calendar 15:00-15:30 Meetings",
      "place 15:30-16:10 Work ?",
    ]);

    // Fill is evidence, not time spent: none of it is committed, guessed label or not.
    expect((await lane()).filter((b) => b.committed)).toEqual([]);
    expect(await sql`SELECT 1 FROM commitment`).toHaveLength(0);

    // Unlabelled phone time is shown but not asked about.
    const today = await getToday(sql, "2026-10-14", at(23));
    expect(today.phone).toMatchObject({ screen_s: 36 * 60, pickups: 3, glances: 1 });

    const youtube = (await lane()).find((b) => b.title === "YouTube 20m")!;
    await expect(deleteBlock(sql, youtube.id)).rejects.toBeInstanceOf(Refused);

    // Labelling with "remember" commits the block and makes the app a rule; a re-sync keeps the block and its label.
    await recategorizeBlock(sql, youtube.id, rest.id, ui, { remember: true });
    expect((await listRules(sql)).map((r) => [r.app ?? r.place, r.intent])).toEqual(
      expect.arrayContaining([["pkg.youtube", "Rest"], ["pkg.t3", "Ship LoR"], ["Office", "Work"]]),
    );
    expect((await listApps(sql, 3650, at(23))).find((a) => a.app === "pkg.youtube")).toMatchObject({ intent: "Rest", sessions: 1 });
    await sql.begin(async (tx) => {
      await lockBlocks(tx);
      await syncFill(tx, at(0), at(24));
    });
    const again = (await lane()).find((b) => b.title === "YouTube 20m")!;
    expect([again.id, again.intent, again.committed]).toEqual([youtube.id, "Rest", true]);
  });

  it("replacing a rule via addRule, addPlace, or remember updates recent and older guesses while preserving explicit owner choices", async () => {
    const first = await createIntent(sql, { type: "project", title: "Project A" }, ui);
    const second = await createIntent(sql, { type: "project", title: "Project B" }, ui);
    const third = await createIntent(sql, { type: "project", title: "Project C" }, ui);
    const manualChoice = await createIntent(sql, { type: "project", title: "Owner Pick" }, ui);

    const ruleA = await addRule(sql, { app: "pkg.editor", intentId: first.id });
    const now = new Date();
    const oldStart = new Date(now.getTime() - 30 * 86_400_000);
    const oldEnd = new Date(oldStart.getTime() + 15 * 60_000);
    // Insert a month-old rule-guessed block outside the 14-day relabel window.
    await sql`INSERT INTO time_block (id, t_start, t_end, origin, intent_id, rule_id, title)
      VALUES (${uuidv7()}, ${oldStart}, ${oldEnd}, 'auto_activity', ${first.id}, ${ruleA.id}, 'Editor 15m')`;

    const start1 = new Date(now.getTime() - 90 * 60_000);
    const end1 = new Date(now.getTime() - 75 * 60_000);
    const start2 = new Date(now.getTime() - 30 * 60_000);
    const end2 = new Date(now.getTime() - 15 * 60_000);
    await ingest({
      device: "pixel",
      observations: [
        app("Editor", "pkg.editor", start1, end1),
        app("Editor", "pkg.editor", start2, end2),
      ],
    });
    const initial = await lane();
    expect(initial).toHaveLength(3);
    expect(initial.every((b) => b.intent === "Project A" && b.ruled)).toBe(true);

    // Owner explicitly overrides the newest block (uncommitted); clear rule_id as an explicit choice.
    await sql`UPDATE time_block SET intent_id = ${manualChoice.id}, rule_id = NULL WHERE id = ${initial[2]!.id}`;

    // 1. Replace via addRule: both the 30-day-old block and the recent guessed block update to Project B; owner choice stays.
    await addRule(sql, { app: "pkg.editor", intentId: second.id });
    let after = await lane();
    expect([after[0]!.intent, after[0]!.ruled]).toEqual(["Project B", true]);
    expect([after[1]!.intent, after[1]!.ruled]).toEqual(["Project B", true]);
    expect([after[2]!.intent, after[2]!.ruled]).toEqual(["Owner Pick", false]);

    // 2. Replace via recategorizeBlock({ remember: true }) on a third session: remaining guessed blocks update to Project C.
    const start3 = new Date(now.getTime() - 150 * 60_000);
    const end3 = new Date(now.getTime() - 135 * 60_000);
    await ingest({ device: "pixel", observations: [app("Editor", "pkg.editor", start3, end3)] });
    const session3 = (await lane()).find((b) => b.t_start.getTime() === start3.getTime())!;
    await recategorizeBlock(sql, session3.id, third.id, ui, { remember: true });
    after = await lane();
    expect(after.find((b) => b.id === initial[0]!.id)?.intent).toBe("Project C");
    expect(after.find((b) => b.id === initial[1]!.id)?.intent).toBe("Project C");
    expect(after.find((b) => b.id === initial[2]!.id)?.intent).toBe("Owner Pick");

    // 3. Replace a place rule via addPlace: existing place-guessed block updates while explicit owner choice stays.
    await addPlace(sql, { name: "Studio", lat: 35.8553, lon: -78.8752, intentId: first.id });
    const studioBase = now.getTime() - 6 * 3_600_000;
    const studioFixes = [0, 20, 40, 60, 80, 100, 120].map((m) => fix(new Date(studioBase + m * 60_000), 35.8553, -78.8752));
    // Split the stay with a short manual block so place fill produces two Studio blocks.
    await sql`INSERT INTO time_block (id, t_start, t_end, origin, title)
      VALUES (${uuidv7()}, ${new Date(studioBase + 55 * 60_000)}, ${new Date(studioBase + 65 * 60_000)}, 'manual', 'break')`;
    await ingest({ device: "pixel", observations: studioFixes });
    const studioBlocks = (await lane()).filter((b) => b.origin === "place");
    expect(studioBlocks.length).toBeGreaterThanOrEqual(2);
    const p1 = studioBlocks[0]!.id;
    const p2 = studioBlocks[1]!.id;
    await sql`UPDATE time_block SET intent_id = ${manualChoice.id}, rule_id = NULL WHERE id = ${p2}`;
    await addPlace(sql, { name: "Studio", lat: 35.8553, lon: -78.8752, intentId: second.id });
    const placeBlocks = await sql<{ id: string; title: string | null }[]>`
      SELECT b.id, i.title FROM time_block b LEFT JOIN intent i ON i.id = b.intent_id WHERE b.id IN (${p1}, ${p2})`;
    expect(placeBlocks.find((r) => r.id === p1)?.title).toBe("Project B");
    expect(placeBlocks.find((r) => r.id === p2)?.title).toBe("Owner Pick");

    // 4. Deleting a rule clears uncommitted guesses of any age (including >14 days old) while preserving explicit owner choices.
    const activeAppRule = (await listRules(sql)).find((r) => r.app === "pkg.editor")!;
    await deleteRule(sql, activeAppRule.id);
    const afterDelete = await lane();
    expect(afterDelete.find((b) => b.id === initial[0]!.id)?.intent).toBeNull();
    expect(afterDelete.find((b) => b.id === initial[1]!.id)?.intent).toBeNull();
    expect(afterDelete.find((b) => b.id === initial[2]!.id)?.intent).toBe("Owner Pick");
  });
});
