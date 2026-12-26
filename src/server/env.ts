// Config is the env file and nothing else (spec: Config). Under systemd the
// unit's EnvironmentFile has already set these; for scripts, tests, and the
// CLI we load the same file here. Existing variables are never overridden.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

export const ENV_FILE = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");

if (existsSync(ENV_FILE)) {
  try {
    process.loadEnvFile(ENV_FILE);
  } catch {
    // An unreadable env file is reported by whatever needs a missing value.
  }
}

const hm = z.string().regex(/^\d{2}:\d{2}$/);

const Env = z.object({
  DATABASE_URL: z.string().default("postgres:///life_on_rails?host=/var/run/postgresql"),
  LOR_BIND: z.string().default("127.0.0.1"),
  LOR_PORT: z.coerce.number().int().default(3847),
  LOR_SERVE_PORT: z.coerce.number().int().default(3848),
  LOR_OWNER_LOGIN: z.string().default(""),
  // The Git folder of Markdown files that are the originals of LoR's notes. Empty keeps notes in Postgres.
  LOR_VAULT_DIR: z.string().default(""),
  LOR_NOTEBOOK_DIR: z.string().default(""),
  LOR_NOTEBOOK_DRAFT_SECRET: z.string().default(""),
  // cloudflared's listener (scripts/serve.mjs, src/server/access.ts), on when the team and the audience are both set:
  // the Zero Trust team name, the Access application's audience tag, and the client id of the phone's Service Token (empty: none accepted).
  LOR_CF_PORT: z.coerce.number().int().default(3851),
  LOR_CF_ACCESS_TEAM: z.string().default(""),
  LOR_CF_ACCESS_AUD: z.string().default(""),
  LOR_CF_ACCESS_SERVICE_ID: z.string().default(""),
  // The phone's WhatsApp backup upload on the home network: the LAN address its listener binds (empty: off), and the secret both ends sign with.
  LOR_LAN_BACKUP_BIND: z.string().default(""),
  LOR_LAN_BACKUP_PORT: z.coerce.number().int().default(3850),
  LOR_LAN_BACKUP_TOKEN: z.string().default(""),
  LOR_TZ: z.string().default("America/New_York"),
  LOR_WAKE_START: hm.default("08:00"),
  LOR_WAKE_END: hm.default("22:00"),
  LOR_CALENDAR_POLL_S: z.coerce.number().int().min(30).default(300),
  LOR_CONTACTS_POLL_S: z.coerce.number().int().min(60).default(21600),
  LOR_MAIL_POLL_S: z.coerce.number().int().min(30).default(60),
  // Country calling code for numbers written without one ("(415) 555-0100").
  LOR_PHONE_COUNTRY_CODE: z.string().regex(/^\d{1,3}$/).default("1"),
  LOR_AGENT_TOKEN: z.string().default(""),
  // The token for /api/v1/cards alone, which T3's sidebar reads. LoR makes the file at boot (cardsToken.ts).
  LOR_CARDS_TOKEN_FILE: z.string().default(path.join(path.dirname(ENV_FILE), "cards-token")),
  // "1" refuses every card write, for when the cards have moved to Atelier; reading them still works. "0" or unset is off, and
  // anything else, an empty value included, stops the boot, so a typo cannot leave writes open.
  LOR_CARDS_READ_ONLY: z.enum(["0", "1"]).default("0").transform((v) => v === "1"),
  LOR_WAKE_QUIET_S: z.coerce.number().int().min(0).default(180),
  LOR_WAKE_MAX_S: z.coerce.number().int().min(0).default(900),
  // WhatsApp: the phone uploads its encrypted nightly backup here; the key is the 64-digit backup key, alone in its file (0600).
  LOR_WHATSAPP_DIR: z.string().default(path.join(homedir(), ".local/share/life-on-rails/whatsapp")),
  LOR_WHATSAPP_KEY_FILE: z.string().default(path.join(homedir(), ".config/life-on-rails/whatsapp-key")),
  // The TRMNL X on the wall: the LAN address its listener binds (empty: off), the device's MAC, and the key it is given.
  LOR_TRMNL_BIND: z.string().default(""),
  LOR_TRMNL_PORT: z.coerce.number().int().default(3849),
  LOR_TRMNL_MAC: z.string().default(""),
  LOR_TRMNL_KEY: z.string().default(""),
  LOR_TRMNL_FIRMWARE: z.string().default(""),
  // The assistant thread serves the app even without the optional WhatsApp key and attachments.
  LOR_CHANNEL_KEY: z.string().default(""),
  LOR_CHANNEL_THREAD: z.string().default(""),
  // Inbound WhatsApp only. Both explicit values opt into authenticated MCP;
  // either alone refuses delivery. Never discover a server or borrow CLI auth.
  LOR_CHANNEL_T3_MCP_URL: z.string().default(""),
  LOR_CHANNEL_T3_MCP_TOKEN_FILE: z.string().default(""),
  // T3 accepts each message once: web, phone and WhatsApp sends, under this OS user's CLI authority. Both required;
  // any MCP setting conflicts. No CLI runs until a prepared delivery is sent.
  LOR_CHANNEL_T3_NATIVE_BASE_DIR: z.string().default(""),
  LOR_CHANNEL_T3_NATIVE_URL: z.string().default(""),
  LOR_CHANNEL_DIR: z.string().default(path.join(homedir(), ".local/share/life-on-rails/channel")),
  LOR_T3_BIN: z.string().default(path.join(homedir(), ".local/bin/t3")),
  // New launches only; empty restores the default. Validate at launch, never at boot.
  LOR_ASSISTANT_DIR: z.string().default(path.join(homedir(), "google/assistant")),
  GOOGLE_ACCOUNT: z.string().default(""),
  GOOGLE_OAUTH_CLIENT: z.string().default(path.join(homedir(), ".config/life-on-rails/google-client.json")),
  GOOGLE_TOKEN_FILE: z.string().default(path.join(homedir(), ".config/life-on-rails/google-token.json")),
  // A Google Maps Platform key with the Weather API on, for the phone's clock (empty: no weather).
  GOOGLE_MAPS_KEY: z.string().default(""),
});

export type Env = z.infer<typeof Env>;
export const env: Env = Env.parse(process.env);
