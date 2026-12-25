// T3's sidebar has a token of its own, which opens /api/v1/cards and nothing else (v1.ts, `authorized`).
// LOR_AGENT_TOKEN opens every page, message and place LoR holds, and a web page's memory is no home for that.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { errorMessage, log } from "./log.js";

let token = "";

/** The token, or "" before boot and when its file is unusable: then only LOR_AGENT_TOKEN opens the cards. */
export const cardsToken = (): string => token;

/** Make the file if there is none, and take the token from it. It is never replaced: delete the file and restart to do that. */
export function loadCardsToken(file: string): void {
  token = "";
  try {
    try {
      writeFileSync(file, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
    const text = readFileSync(file, "utf8").trim();
    if (!/^[0-9a-f]{64}$/.test(text)) throw new Error(`${file} does not hold 64 hex digits`);
    token = text;
  } catch (err) {
    log("error", "no cards token: T3's sidebar cannot reach the cards", { err: errorMessage(err) });
  }
}
