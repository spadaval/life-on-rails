// Web client for `/device/assistant` (lor-112k): types, fetch wrappers, contract state rules,
// and a lightweight client hook that keeps the navigation badge, Today and Assistant in sync.
import { useCallback, useEffect, useRef, useState } from "react";
import { parseSubmissionResult, type SubmissionRequest } from "../shared/assistantSubmission.js";

export const ASSISTANT_ENDPOINT = "/device/assistant";
export const ASSISTANT_CHANGED = "lor:assistant-changed";

/** Old links often specify only an item or filter. A reply opens the conversation. */
export function assistantTab(search: { tab?: "inbox" | "queue"; view?: string; item?: string; reply?: string }) {
  return search.tab ?? (search.reply || !(search.view || search.item) ? "inbox" : "queue");
}

export type WorkState =
  | "proposed"
  | "ready"
  | "running"
  | "needs_you"
  | "later"
  | "done"
  | "dismissed";

export type WorkPriority = "high" | "normal" | "low";

export interface Work {
  id: string;
  title: string;
  state: WorkState;
  priority: WorkPriority;
  why: string;
  source_thread: string | null;
  source_link: string | null;
  project: string | null;
  result: string | null;
  worker_thread: string | null;
  updated_at: string;
  version: number;
}

export interface AssistantMessage {
  id: string;
  t: string;
  direction: "in" | "out";
  text: string;
  thread: string | null;
  read: boolean;
}

export interface AssistantSnapshot {
  work: Work[];
  messages: AssistantMessage[];
  unread: number;
}

export type AssistantAction =
  | { action: "approve"; id: string; version: number }
  | { action: "later"; id: string; version: number }
  | { action: "dismiss"; id: string; version: number }
  | { action: "priority"; id: string; version: number; priority: WorkPriority }
  | { action: "answer"; id: string; version: number; text: string }
  | { action: "send"; text: string; reply_to?: string }
  | { action: "read"; id: string };

export const PRIORITIES: readonly WorkPriority[] = ["high", "normal", "low"];

const PRIORITY_RANK: Record<WorkPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

const STATE_RANK_RUNNABLE: Record<string, number> = {
  running: 0,
  ready: 1,
};

/** Contract: approve is allowed on proposed and later only. */
export const canApprove = (state: WorkState): boolean => state === "proposed" || state === "later";

/** Contract: later (defer) is allowed on proposed, ready and needs_you. */
export const canDefer = (state: WorkState): boolean =>
  state === "proposed" || state === "ready" || state === "needs_you";

/** Contract: dismiss is allowed on proposed, ready, needs_you and later. */
export const canDismiss = (state: WorkState): boolean =>
  state === "proposed" || state === "ready" || state === "needs_you" || state === "later";

/** Contract: priority is allowed on open work excluding running. */
export const canReprioritize = (state: WorkState): boolean =>
  state === "proposed" || state === "ready" || state === "needs_you" || state === "later";

/** Contract: answer is allowed on needs_you only (answers and queues). */
export const canAnswer = (state: WorkState): boolean => state === "needs_you";

export const isOpenWork = (state: WorkState): boolean => state !== "done" && state !== "dismissed";

export type WorkGroup = "needs_you" | "proposed" | "runnable" | "later" | "closed";

export function workGroup(state: WorkState): WorkGroup {
  if (state === "needs_you") return "needs_you";
  if (state === "proposed") return "proposed";
  if (state === "running" || state === "ready") return "runnable";
  if (state === "later") return "later";
  return "closed";
}

export function sortWorkByPriority(items: readonly Work[]): Work[] {
  return [...items].sort((a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1));
}

export interface WorkCounts {
  needsYou: number;
  proposed: number;
  running: number;
  ready: number;
  runnable: number;
  later: number;
  done: number;
  dismissed: number;
  closed: number;
  open: number;
  active: number;
}

export interface PartitionedWork {
  needsYou: Work[];
  proposed: Work[];
  runnable: Work[];
  later: Work[];
  closed: Work[];
  counts: WorkCounts;
}

/** Group work so owner actions, suggestions (proposed), and runnable/running work never blur together. */
export function partitionWork(items: readonly Work[]): PartitionedWork {
  const needsYou: Work[] = [];
  const proposed: Work[] = [];
  const runnable: Work[] = [];
  const later: Work[] = [];
  const closed: Work[] = [];
  let running = 0;
  let ready = 0;
  let done = 0;
  let dismissed = 0;

  for (const w of items) {
    if (w.state === "needs_you") needsYou.push(w);
    else if (w.state === "proposed") proposed.push(w);
    else if (w.state === "running") {
      running++;
      runnable.push(w);
    } else if (w.state === "ready") {
      ready++;
      runnable.push(w);
    } else if (w.state === "later") later.push(w);
    else if (w.state === "done") {
      done++;
      closed.push(w);
    } else {
      dismissed++;
      closed.push(w);
    }
  }

  const sortedRunnable = [...runnable].sort(
    (a, b) =>
      (STATE_RANK_RUNNABLE[a.state] ?? 2) - (STATE_RANK_RUNNABLE[b.state] ?? 2) ||
      (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1),
  );

  const sortedClosed = [...closed].sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return {
    needsYou: sortWorkByPriority(needsYou),
    proposed: sortWorkByPriority(proposed),
    runnable: sortedRunnable,
    later: sortWorkByPriority(later),
    closed: sortedClosed,
    counts: {
      needsYou: needsYou.length,
      proposed: proposed.length,
      running,
      ready,
      runnable: runnable.length,
      later: later.length,
      done,
      dismissed,
      closed: closed.length,
      open: needsYou.length + proposed.length + runnable.length + later.length,
      active: needsYou.length + proposed.length + runnable.length,
    },
  };
}

/**
 * The latest unread message ID to send in `{ action: "read", id }`, or null if everything is already read.
 * Messages are oldest first per contract.
 */
export function latestUnreadMessageId(messages: readonly AssistantMessage[], unread: number): string | null {
  const unreadOut = messages.filter((m) => m.direction === "out" && !m.read);
  if (unreadOut.length > 0) return unreadOut.at(-1)!.id;
  if (unread <= 0) return null;
  const anyUnread = messages.filter((m) => !m.read);
  if (anyUnread.length > 0) return anyUnread.at(-1)!.id;
  return messages.at(-1)?.id ?? null;
}

/** Validate a link before placing it in href: allow http(s), t3-thread, or site-relative paths only. */
export function safeHref(raw: string | null | undefined): { href: string; external: boolean } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return { href: trimmed, external: false };
  if (trimmed.startsWith("t3-thread://")) return { href: trimmed, external: false };
  try {
    const u = new URL(trimmed);
    if (u.protocol === "http:" || u.protocol === "https:") return { href: u.href, external: true };
  } catch {
    return null;
  }
  return null;
}

/** Turn a T3 thread id or link into a clickable href. */
export function threadHref(thread: string | null | undefined): { href: string; external: boolean } | null {
  if (!thread) return null;
  const trimmed = thread.trim();
  if (!trimmed) return null;
  const direct = safeHref(trimmed);
  if (direct) return direct;
  if (/^[a-zA-Z0-9._:-]+$/.test(trimmed)) return { href: `t3-thread://v1/${trimmed}`, external: false };
  return null;
}

/** Compact display token for a thread reference or URL. */
export function shortThreadLabel(thread: string): string {
  const clean = thread.trim().replace(/^t3-thread:\/\/v\d+\//i, "");
  if (clean.length <= 12) return clean;
  return clean.slice(0, 8);
}

/** Short label for a source link (hostname or clean relative path). */
export function sourceLinkLabel(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("t3-thread://")) return `T3 · ${shortThreadLabel(trimmed)}`;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const u = new URL(trimmed);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return trimmed;
  }
}

export function formatMessageTime(iso: string, nowMs: number, timezone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tzOpt = timezone ? { timeZone: timezone } : {};
  const dayFmt = new Intl.DateTimeFormat("en-GB", { ...tzOpt, year: "numeric", month: "2-digit", day: "2-digit" });
  const hmFmt = new Intl.DateTimeFormat("en-GB", { ...tzOpt, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const hm = hmFmt.format(d);
  if (dayFmt.format(d) === dayFmt.format(new Date(nowMs))) return hm;
  const dateFmt = new Intl.DateTimeFormat("en-GB", { ...tzOpt, day: "numeric", month: "short" });
  return `${dateFmt.format(d)} · ${hm}`;
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: unknown } | string; message?: unknown };
    if (body && typeof body === "object") {
      if (body.error && typeof body.error === "object" && typeof body.error.message === "string" && body.error.message.trim()) {
        return body.error.message;
      }
      if (typeof body.error === "string" && body.error.trim()) return body.error;
      if (typeof body.message === "string" && body.message.trim()) return body.message;
    }
  } catch {
    // Response was not JSON; fall back to HTTP status text.
  }
  return res.statusText ? `${res.status} ${res.statusText}` : `Request failed (${res.status})`;
}

export async function fetchAssistant(fetchImpl: typeof fetch = fetch): Promise<AssistantSnapshot> {
  const res = await fetchImpl(ASSISTANT_ENDPOINT, {
    method: "GET",
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const raw = (await res.json()) as Partial<AssistantSnapshot>;
  return {
    work: Array.isArray(raw.work) ? raw.work : [],
    messages: Array.isArray(raw.messages) ? raw.messages : [],
    unread: typeof raw.unread === "number" && Number.isFinite(raw.unread) ? raw.unread : 0,
  };
}

export async function postAssistant(payload: AssistantAction, fetchImpl: typeof fetch = fetch): Promise<{ ok: true }> {
  const res = await fetchImpl(ASSISTANT_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const raw = (await res.json().catch(() => ({ ok: true }))) as { ok?: boolean; error?: { message?: string } };
  if (raw && raw.ok === false && raw.error?.message) throw new Error(raw.error.message);
  return { ok: true };
}

/** Submission results have their own strict contract; generic success is not acceptance. */
export async function postAssistantSubmission(payload: SubmissionRequest, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const res = await fetchImpl(ASSISTANT_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  const result = parseSubmissionResult(JSON.parse(text), payload.submission.id);
  // V1 replies are flat and contain only fixed terms, UUIDs and the version.
  // Each colon belongs to one field. Reject repeats that JSON.parse collapsed.
  if (!result || text.split(":").length - 1 !== Object.keys(result).length) return null;
  const status = result.outcome === "accepted" ? 200 : result.outcome === "uncertain" ? 202 : 409;
  return res.status === status ? result : null;
}

export function announceAssistantChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ASSISTANT_CHANGED));
}

export interface UseAssistantResult {
  data: AssistantSnapshot | null;
  loading: boolean;
  error: string | null;
  busy: boolean;
  refresh: () => Promise<AssistantSnapshot | null>;
  act: (payload: AssistantAction) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/**
 * Client-side live view of `/device/assistant`. Never fetches during SSR.
 * When `silent` is true (nav badge, compact status), network errors stay quiet rather than alarming.
 */
export function useAssistantData(options?: { pollMs?: number; silent?: boolean }): UseAssistantResult {
  const pollMs = options?.pollMs ?? 60_000;
  const silent = options?.silent ?? false;
  const [data, setData] = useState<AssistantSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const latestRead = useRef(0);

  const refresh = useCallback(
    async (): Promise<AssistantSnapshot | null> => {
      // Focus, polling and post-action refreshes can overlap. Only the latest
      // started read may publish data or an error, even if an older one finishes last.
      const read = ++latestRead.current;
      try {
        const next = await fetchAssistant();
        if (!mounted.current || read !== latestRead.current) return null;
        setData(next);
        setError(null);
        setLoading(false);
        return next;
      } catch (err) {
        if (!mounted.current || read !== latestRead.current) return null;
        if (!silent) setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
        return null;
      }
    },
    [silent],
  );

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const onChanged = () => void refresh();
    const onFocus = () => void refresh();
    window.addEventListener(ASSISTANT_CHANGED, onChanged);
    window.addEventListener("focus", onFocus);
    const id = pollMs > 0 ? setInterval(() => void refresh(), pollMs) : null;
    return () => {
      mounted.current = false;
      // Also invalidate reads across effect restarts, when mounted becomes true again.
      latestRead.current++;
      window.removeEventListener(ASSISTANT_CHANGED, onChanged);
      window.removeEventListener("focus", onFocus);
      if (id) clearInterval(id);
    };
  }, [pollMs, refresh]);

  const act = useCallback(
    async (payload: AssistantAction): Promise<{ ok: true } | { ok: false; error: string }> => {
      setBusy(true);
      try {
        await postAssistant(payload);
        announceAssistantChanged();
        await refresh();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // The caller shows the action failure. Only a failed refresh makes the snapshot stale.
        await refresh();
        return { ok: false, error: msg };
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [refresh],
  );

  return { data, loading, error, busy, refresh, act };
}
