// What goes over the owner's channel (in-app inbox and WhatsApp fallback), as
// text. Pure: no database, no network.

export const MAX_MESSAGE_CHARS = 4096;

/** Long text as several messages, cut at a paragraph, then a line, then a space. */
export function splitMessage(text: string, max = MAX_MESSAGE_CHARS): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = [head.lastIndexOf("\n\n"), head.lastIndexOf("\n"), head.lastIndexOf(" ")].find((i) => i > max / 2) ?? max;
    parts.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

export interface SentEarlier {
  /** Local time, already formatted. */
  at: string;
  /** Which run sent it. */
  from: string;
  text: string;
  /** The task it was about, so "done" can be acted on. */
  intentId?: string | null;
}

export interface ReplyRef {
  id: string;
  /** Local date and time, already formatted. */
  at: string;
  direction: "in" | "out";
  text: string;
  thread?: string | null;
  intentId?: string | null;
}

export interface Inbound {
  /** Local date and time, already formatted. */
  at: string;
  /** Where he said it: "the app", "the dashboard", or "WhatsApp". */
  via: string;
  text: string;
  /** A file he sent, saved on this box. */
  file?: { kind: string; path: string; voice: boolean } | null;
  /** What is on his screen, when he asked from the dashboard. */
  about?: string | null;
  /** The message he is replying to, when sent as an in-app reply. */
  replyTo?: ReplyRef | null;
  sent: SentEarlier[];
}

/**
 * A message as the agent's thread receives it. The thread is compacted over
 * time, so everything it must not forget travels with every message: he is not
 * reading the thread, and only `lor message` reaches him.
 */
export function wrapInbound(m: Inbound): string {
  const replyRule = m.via === "WhatsApp"
    ? "only `lor message --whatsapp` replies to him on WhatsApp, including any question (use `lor message --whatsapp` only to reply to WhatsApp; default `lor message` posts to his LoR inbox; never use a question tool here)"
    : "only `lor message` reaches him in his LoR inbox, including any question (never use a question tool here; do not send to WhatsApp unless he explicitly asks)";
  const lines = [
    `[From Sumeet via ${m.via}, ${m.at}. He is not reading this thread: ${replyRule}. If this refers to something you don't remember, check \`lor message history\` first. Work that will take over a minute: send a short "on it" first.]`,
  ];
  if (m.about) lines.push("", `He is looking at: ${m.about}`);
  if (m.replyTo) {
    const who = m.replyTo.direction === "out"
      ? (m.replyTo.thread ? `assistant (${m.replyTo.thread})` : "assistant")
      : "Sumeet";
    const task = m.replyTo.intentId ? `, task ${m.replyTo.intentId}` : "";
    lines.push("", `In reply to message ${m.replyTo.id} (${m.replyTo.at}, ${who}${task}):`);
    lines.push(`> ${m.replyTo.text.replace(/\r?\n/g, "\n> ")}`);
  }
  if (m.sent.length > 0) {
    lines.push("", "Sent to him by other runs since his last message:");
    for (const s of m.sent) lines.push(`- ${s.at}, ${s.from}${s.intentId ? ` (task ${s.intentId})` : ""}: ${s.text}`);
  }
  lines.push("");
  if (m.file) {
    lines.push(m.file.voice
      ? `(A voice note, at ${m.file.path}. Transcribe it with the \`transcribe\` skill.)`
      : `(He sent a ${m.file.kind}, at ${m.file.path}.)`);
  }
  if (m.text) lines.push(m.text);
  return lines.join("\n");
}
