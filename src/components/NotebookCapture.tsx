import { useEffect, useId, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { Panel } from "./ui.js";
import { checkNotebookFileFn, createNotebookFileFn, getNotebookDraftKeyFn } from "../server/functions/notebookFiles.js";
import { importDraftKey, NotebookDrafts, type CaptureDraft, type CaptureText, type DraftSession, type Recovery } from "../shared/notebookDrafts.js";

const same = (a: CaptureText, b: CaptureText) => a.name === b.name && a.body === b.body;
const filename = (name: string) => /\.md$/i.test(name.trim()) ? name.trim() : `${name.trim()}.md`;
const errors = {
  disabled: "File access is off.", unavailable: "Can’t open the Notebook folder. Your draft is still here.",
  name: "Use a short name without a leading dot, slashes or control characters.",
  body: "Enter a note in plain text.", large: "Notebook files can be up to 1 MiB.",
};
const gitMessages = {
  off: "Local Git recording is off.", recorded: "Matching local Git copy confirmed.",
  missing: "No matching local Git copy. The ordinary file is confirmed.",
  conflict: "The older Git copy has different text. The ordinary file is confirmed.",
  unavailable: "Couldn’t confirm a local Git copy. The ordinary file is confirmed.",
};

export function useNotebookRecovery() {
  const [store, setStore] = useState<NotebookDrafts>();
  const [recoveries, setRecoveries] = useState<Recovery[]>([]);
  const [unreadable, setUnreadable] = useState(0);
  const [status, setStatus] = useState("Checking device recovery…");
  const refresh = async (drafts = store) => {
    if (!drafts) return;
    try {
      const result = await drafts.read();
      setRecoveries(result.drafts);
      setUnreadable(result.unreadable);
    } catch { setStatus("Device storage is blocked. Keep this tab open or copy your text before leaving."); }
  };
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await getNotebookDraftKeyFn();
        if (!active) return;
        if (!result.enabled) { setStatus("Device recovery is off. Keep this tab open or copy your text before leaving."); return; }
        const key = await importDraftKey(result.key);
        if (!active) return;
        const drafts = new NotebookDrafts(key, result.scope, window.localStorage);
        const found = await drafts.read();
        if (!active) return;
        setStore(drafts);
        setRecoveries(found.drafts);
        setUnreadable(found.unreadable);
        setStatus("Device recovery is available in this browser.");
      } catch {
        if (active) setStatus("Device recovery is unavailable. Reconnect and reload, or copy your text before leaving.");
      }
    })();
    return () => { active = false; };
  }, []);
  return { store, recoveries, unreadable, status, refresh };
}

export function NotebookCapture({ store, source, recoveryStatus, onClose, onOpen }: {
  store?: NotebookDrafts; source?: Recovery; recoveryStatus: string; onClose: () => void; onOpen: () => void;
}) {
  const fieldId = useId();
  const [draft, setDraft] = useState<CaptureDraft>(source?.draft ?? { name: "", body: "" });
  const current = useRef(draft);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const session = useRef<DraftSession | undefined>(undefined);
  const revision = useRef(0);
  const [protection, setProtection] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState("");
  const [saved, setSaved] = useState<{ id: string; name: string; git: keyof typeof gitMessages; checked: boolean }>();
  const dirty = !!(draft.name || draft.body || draft.pending);
  useBlocker({ disabled: !dirty, shouldBlockFn: () => busy || !window.confirm("Leave this draft? Only a completed device checkpoint can be recovered.") });

  function update(next: CaptureDraft) {
    current.current = next;
    revision.current = session.current?.changed() ?? revision.current + 1;
    setDraft(next);
    setProtection("");
  }
  async function checkpoint(next = current.current, version = revision.current) {
    const target = session.current;
    if (!target) return;
    try {
      const written = await target.checkpoint(next, version);
      if (written && active.current && target === session.current && version === revision.current) setProtection("Protected on this device. Reconnect to this Notebook to recover after closing.");
    } catch {
      if (version === revision.current) setProtection("Couldn’t protect the latest edit on this device. An older checkpoint may remain. Keep this tab open or copy your text.");
    }
  }
  useEffect(() => {
    if (!store) return;
    session.current = store.session(source);
    revision.current = session.current.changed();
    // Checkpoint recovered content under a new ID before retiring its source.
    if (current.current.name || current.current.body) void checkpoint();
    return () => { session.current?.close(); session.current = undefined; };
  }, [store, source]);
  useEffect(() => {
    if (!dirty || !store) return;
    const timer = window.setTimeout(() => { void checkpoint(); }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, store]);

  async function confirm(attempt: CaptureText, result: { id: string; git: keyof typeof gitMessages }, checked: boolean) {
    if (!active.current) return;
    setNotice("");
    setConflict("");
    setSaved({ ...result, name: filename(attempt.name), checked });
    const confirmedRevision = revision.current;
    if (same(current.current, attempt)) {
      const target = session.current;
      try { await target?.discard(); }
      catch {
        target?.close();
        setNotice("The file is confirmed, but the device checkpoint could not be removed.");
      }
      if (!active.current) return;
      session.current = store?.session();
      // Storage cleanup can await a browser lock. Recheck after that await too.
      if (revision.current === confirmedRevision && same(current.current, attempt)) {
        update({ name: "", body: "" });
        return;
      }
    }
    update({ ...current.current, pending: undefined });
    await checkpoint();
    setNotice("The earlier text is saved. Your newer edit is still a draft.");
  }
  async function check(attempt: CaptureText, refused = false) {
    // An exclusive create refusal proves we did not publish. A lost reply
    // does not, so that attempt must stay available for another check.
    const unknown = async (message: string) => {
      if (!active.current) return;
      if (!refused) { setNotice(message); return; }
      setConflict(filename(attempt.name));
      update({ ...current.current, pending: undefined });
      await checkpoint();
      setNotice("That name is taken. The existing file couldn’t be checked and was left untouched. Choose a new file name.");
    };
    try {
      const result = await checkNotebookFileFn({ data: attempt });
      if (!active.current) return;
      if (result.error) return unknown(errors[result.error]);
      if (result.match === "match") { await confirm(attempt, result, true); return; }
      if (result.match === "uncertain") {
        return unknown("Can’t verify that file yet. Keep the draft and check again when the file can be read.");
      }
      update({ ...current.current, pending: undefined });
      await checkpoint();
      if (result.match === "mismatch") {
        setConflict(filename(attempt.name));
        setNotice("That file has different text. It was left untouched. Choose a new file name for your draft.");
      } else setNotice("No file found for that attempt. Your draft is here. Create file when you’re ready.");
    } catch { await unknown("Couldn’t verify the save. Keep the draft and use Check save after reconnecting."); }
  }
  async function submit() {
    if (busy) return;
    setBusy(true);
    setNotice("");
    const attempt = current.current.pending ?? { name: current.current.name, body: current.current.body };
    try {
      if (current.current.pending) { await check(attempt); return; }
      update({ ...current.current, pending: attempt });
      await checkpoint();
      if (!active.current) return;
      try {
        const result = await createNotebookFileFn({ data: attempt });
        if (!active.current) return;
        if (result.error === "conflict") await check(attempt, true);
        else if (result.error) {
          update({ ...current.current, pending: undefined });
          await checkpoint();
          setNotice(errors[result.error]);
        } else await confirm(attempt, result, false);
      } catch {
        setNotice("The save reply was lost. Checking the attempted file…");
        await check(attempt);
      }
    } finally { setBusy(false); }
  }
  async function discard() {
    if (dirty && !window.confirm("Discard this draft and its device checkpoint?")) return;
    setBusy(true);
    const discardedRevision = revision.current;
    try {
      await session.current?.discard();
      if (!active.current) return;
      if (revision.current === discardedRevision) onClose();
      else {
        session.current = store?.session();
        update({ ...current.current, pending: undefined });
        await checkpoint();
        setNotice("The older draft was discarded. Your newer edit is still here.");
      }
    } catch { setNotice("Couldn’t remove the device checkpoint. Your draft is still here."); }
    finally { setBusy(false); }
  }

  return <Panel framed title="New Markdown file" className="max-w-3xl">
    {saved && <div role="status" className="mb-4 space-y-2 [overflow-wrap:anywhere]">
      <p>{saved.checked ? "Matching file confirmed" : "File saved"}: Notebook / {saved.name}</p>
      <p>{gitMessages[saved.git]}</p>
      {!dirty && <Link onClick={onOpen} to="/notebook-files" search={{ file: saved.id }} className="btn btn-secondary min-h-12 inline-flex items-center">Open file</Link>}
    </div>}
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="text-small text-mute [overflow-wrap:anywhere]">Destination: Notebook{draft.name.trim() ? ` / ${filename(draft.name)}` : " · ordinary Markdown file"}</p>
      <label className="block">File name <span className="text-small text-mute">(.md added automatically)</span>
        <input autoFocus autoComplete="off" required className="input mt-1 block min-h-12 w-full" value={draft.name} onChange={(event) => update({ ...current.current, name: event.target.value })} />
      </label>
      <div><label htmlFor={`${fieldId}-body`} className="block">Note</label>
        <textarea id={`${fieldId}-body`} autoComplete="off" required className="input mt-1 block w-full leading-6" rows={9} value={draft.body} onChange={(event) => update({ ...current.current, body: event.target.value })} />
      </div>
      <p role="status" aria-live="polite" className="text-small text-mute">{store ? protection || (dirty ? "Latest edit has no completed device checkpoint yet." : "Device recovery is available in this browser.") : recoveryStatus}</p>
      {notice && <p role="alert">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="btn btn-primary min-h-12" formNoValidate={!!draft.pending} disabled={busy || (!draft.pending && (!draft.name.trim() || !draft.body.trim() || filename(draft.name) === conflict))}>
          {busy ? "Checking…" : draft.pending ? "Check save" : "Create file"}
        </button>
        <button type="button" className="btn btn-quiet min-h-12" disabled={busy} onClick={() => { void discard(); }}>{dirty ? "Discard draft" : "Close"}</button>
      </div>
    </form>
  </Panel>;
}
