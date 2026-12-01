// The one message LoR sends by itself: the phone has stopped reporting (lor-vszj).
// The sidebar's health line says so too, but only to someone looking at the
// dashboard, and three outages ran for days before anyone looked.
import type { Sql } from "../db/client.js";
import { addDays, localYmd } from "../shared/localTime.js";
import { phoneQuietMessage, phoneSilentMs } from "../shared/phoneSilence.js";
import { channelConfigured, sendMessage } from "./channel/channel.js";
import type { ChannelPort } from "./channel/client.js";
import { clockNow } from "./clock.js";
import { env } from "./env.js";
import { errorMessage, log } from "./log.js";
import { recordObservation, stableId } from "./observations.js";
import { wakeWindow } from "./today.js";

/** At most one silence message in this long, however many times the phone drops out. */
const MESSAGE_EVERY_MS = 24 * 3600_000;

/** When the phone last reported: its newest observation's arrival, the same reading as its row in /status's sources. Null when it never has. */
export async function phoneLastReport(db: Sql): Promise<string | null> {
  const [row] = await db<{ last: Date | null }[]>`
    SELECT max(ingested_at) AS last FROM observation WHERE source = 'android'`;
  return row?.last?.toISOString() ?? null;
}

/** Inside the owner's waking day. Yesterday's is checked too: a day that ends after midnight is still going at 00:30. */
function awake(now: Date): boolean {
  const today = localYmd(env.LOR_TZ, now);
  return [today, addDays(today, -1)].some((day) => {
    const { start, end } = wakeWindow(day);
    return now.getTime() >= start.getTime() && now.getTime() < end.getTime();
  });
}

export type PhoneWatchResult = {
  state: "never" | "reporting" | "quiet";
  /** A `quiet` or `back` observation was written by this run. */
  recorded: boolean;
  /** This run tried to send the message. */
  messaged: boolean;
  /** Why a silent phone got no message from this run. */
  held?: "already" | "asleep" | "daily-cap" | "channel-off" | "send-failed";
};

/**
 * One pass. Each silence is one `phone_link` observation, keyed by the last
 * arrival before it, so "already told him" survives a restart. The observation
 * is marked before the send: a send that times out may still have gone out, so
 * it is never tried twice for one silence.
 */
export async function phoneWatch(db: Sql, port: ChannelPort): Promise<PhoneWatchResult> {
  const now = clockNow();
  const since = await phoneLastReport(db);
  if (!since) return { state: "never", recorded: false, messaged: false };

  // First close the silence on record, if the phone has reported since it began. This comes
  // before asking whether the phone is silent now: when no pass ran while it was reporting
  // (LoR was down), the return is already old, and a new silence may have begun after it.
  const [latest] = await db<{ state: string; since: string }[]>`
    SELECT payload->>'state' AS state, payload->>'since' AS since FROM observation
    WHERE source = 'system' AND kind = 'phone_link' ORDER BY ingested_at DESC, id DESC LIMIT 1`;
  let returned = false;
  if (latest?.state === "quiet" && latest.since !== since) {
    // `since` was read through a JavaScript Date, so it has milliseconds where the column has
    // microseconds. Compared untruncated, the arrival that began the silence would count as after it.
    const [first] = await db<{ at: Date | null }[]>`
      SELECT min(ingested_at) AS at FROM observation
      WHERE source = 'android' AND date_trunc('milliseconds', ingested_at) > ${latest.since}::timestamptz`;
    const back = first?.at ?? new Date(since);
    returned = (
      await recordObservation(db, {
        id: stableId("phone_link", `back:${latest.since}`),
        tStart: back,
        tEnd: back,
        device: "lor",
        source: "system",
        title: "Phone data is arriving again",
        payload: { kind: "phone_link", state: "back", since: latest.since, back: back.toISOString() },
      })
    ).inserted;
  }
  if (phoneSilentMs(since, now.getTime()) === null) return { state: "reporting", recorded: returned, messaged: false };

  const id = stableId("phone_link", `quiet:${since}`);
  const { inserted } = await recordObservation(db, {
    id,
    tStart: new Date(since),
    device: "lor",
    source: "system",
    title: "Phone data stopped arriving",
    payload: { kind: "phone_link", state: "quiet", since, messaged: false },
  });
  const recorded = inserted || returned;
  const held = (why: PhoneWatchResult["held"]): PhoneWatchResult => ({ state: "quiet", recorded, messaged: false, held: why });

  const [mine] = await db<{ messaged: boolean }[]>`SELECT (payload->>'messaged')::boolean AS messaged FROM observation WHERE id = ${id}`;
  if (mine?.messaged) return held("already");
  if (!awake(now)) return held("asleep");
  const [last] = await db<{ at: string | null }[]>`
    SELECT max(payload->>'messaged_at') AS at FROM observation WHERE source = 'system' AND kind = 'phone_link'`;
  if (last?.at && now.getTime() - new Date(last.at).getTime() < MESSAGE_EVERY_MS) return held("daily-cap");
  if (!channelConfigured()) return held("channel-off");

  const marked = await db`
    UPDATE observation SET payload = payload || ${db.json({ messaged: true, messaged_at: now.toISOString() })}
    WHERE id = ${id} AND payload->>'messaged' = 'false' RETURNING id`;
  if (marked.length === 0) return held("already");
  try {
    await sendMessage(db, port, { text: phoneQuietMessage(new Date(since), now, env.LOR_TZ), thread: "lor:phone" });
  } catch (err) {
    log("error", "phone watch: the silence message was not sent, and will not be tried again for this silence", { since, err: errorMessage(err) });
    return { state: "quiet", recorded, messaged: true, held: "send-failed" };
  }
  return { state: "quiet", recorded, messaged: true };
}
