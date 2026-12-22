// The job list. Each build step adds its jobs here.
import { sql } from "../../db/client.js";
import { applyAutoRules, fillWindow } from "../attribution/blocks.js";
import { channelConfigured, lastChannelPoll, pendingFlags, sendFlags } from "../channel/channel.js";
import { whatsappChannel } from "../channel/client.js";
import { lockBlocks, syncFill } from "../attribution/fill.js";
import { env } from "../env.js";
import { syncCalendars } from "../google/calendarSync.js";
import { SCOPES, hasScope } from "../google/auth.js";
import { googleCalendar } from "../google/client.js";
import { googleContacts } from "../google/contactsClient.js";
import { syncContacts } from "../google/contactsSync.js";
import { googleMail } from "../google/mailClient.js";
import { wakeSnoozed } from "../intents.js";
import { mailCheck } from "../mail/check.js";
import { vaultJob, vaultRoot } from "../memory/vault.js";
import { saveNotesToGit } from "../memory/vaultGit.js";
import { phoneWatch } from "../phoneWatch.js";
import { importWhatsapp, whatsappPending } from "../whatsapp/import.js";
import type { Job } from "./scheduler.js";

const startedAt = Date.now();

/** Mail needs the Gmail-headers scope on LoR's login (`pnpm google:auth --mail`). */
export function mailConfigured(): boolean {
  return hasScope(SCOPES.gmail);
}

/** The WhatsApp channel long-polls on its own; this reports on its health. */
const WHATSAPP_JOBS: Job[] = [
  {
    name: "channel",
    everyS: 300,
    run: async () => {
      const age = Date.now() - lastChannelPoll();
      if (age > 120_000) throw new Error("no answer from WhatsApp for over two minutes");
      return { last_poll_s: Math.round(age / 1000) };
    },
  },
];

/** The notes folder. Two jobs, so a push that fails does not hide a note that cannot be read. */
const VAULT_JOBS: Job[] = [
  { name: "notes_files", everyS: 60, run: async () => vaultJob(sql) },
  { name: "notes_git", everyS: 60, run: async () => saveNotesToGit() },
];

export const JOBS: Job[] = [
  ...(vaultRoot() ? VAULT_JOBS : []),
  ...(channelConfigured() ? WHATSAPP_JOBS : []),
  {
    // Flagged tasks go to the in-app inbox independent of WhatsApp config.
    name: "channel_flags",
    everyS: 30,
    shouldRun: async () => (await pendingFlags(sql)).length > 0,
    run: async () => sendFlags(sql),
  },
  {
    name: "heartbeat",
    everyS: 300,
    run: async () => ({ uptime_s: Math.round((Date.now() - startedAt) / 1000) }),
  },
  {
    // Its own job, not one of the channel's: with the channel off it still records each silence.
    name: "phone_watch",
    everyS: 300,
    run: async () => phoneWatch(sql, whatsappChannel),
  },
  {
    name: "calendar_poll",
    everyS: env.LOR_CALENDAR_POLL_S,
    run: async () => {
      const stats = await syncCalendars(sql, googleCalendar);
      const { from, to } = fillWindow(new Date());
      const fill = await sql.begin(async (tx) => {
        await lockBlocks(tx);
        const f = await syncFill(tx, from, to);
        return { ...f, auto_committed: await applyAutoRules(tx, from, to) };
      });
      return { ...stats, fill };
    },
  },
  {
    name: "contacts_poll",
    everyS: env.LOR_CONTACTS_POLL_S,
    run: async () => syncContacts(sql, googleContacts),
  },
  {
    name: "mail_check",
    everyS: env.LOR_MAIL_POLL_S,
    shouldRun: async () => mailConfigured(),
    run: async () => mailCheck(sql, googleMail),
  },
  {
    name: "whatsapp_import",
    everyS: 300,
    shouldRun: whatsappPending,
    run: async () => importWhatsapp(sql),
  },
  {
    // Tasks and projects put off until a date come back when it arrives.
    name: "wake_snoozed",
    everyS: 3600,
    run: async () => ({ woken: await wakeSnoozed(sql) }),
  },
];

/**
 * A job is stale when its last successful run is older than this. Jobs that
 * only run when there is something to do are never stale.
 */
export function staleAfterMs(job: Pick<Job, "everyS" | "dailyAt" | "shouldRun">): number {
  if (job.shouldRun || (!job.everyS && !job.dailyAt)) return Infinity;
  if (job.everyS) return job.everyS * 3 * 1000;
  return 26 * 3600_000;
}
