// Run in the real /notes browser tab: import this module and call runTopicBrowserTrial().
// Uses the ordinary editor/server functions and API, no mocked persistence.
import { EditorView } from "@codemirror/view";

const topic = "topics/airship";
const assert = (ok, message) => { if (!ok) throw new Error(message); };
async function until(check, message) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(message);
}
export async function runTopicBrowserTrial() {
  assert(location.origin === "http://127.0.0.1:3983", "browser trial requires loopback :3983");
  assert(new URL(location.href).searchParams.get("slug") === topic, "open the fictional topic first");
  const realFetch = window.fetch.bind(window);
  let loseReply = false;
  const requests = [];
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(request.url).origin === location.origin, "trial refuses external fetch");
    const post = request.method === "POST";
    const lose = loseReply && post;
    if (lose) loseReply = false;
    const response = await realFetch(input, init);
    if (post) requests.push({ url: request.url, status: response.status, lost: lose });
    if (lose) throw new TypeError("Fictional lost save response after publication");
    return response;
  };
  const api = async (method, suffix, body) => {
    const response = await realFetch("/api/v1" + suffix, {
      method, headers: { authorization: "Bearer fictional-client-token", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify({ thread: "fictional-browser", ...body }) } : {}),
    });
    const data = await response.json();
    return { status: response.status, data };
  };
  const head = async () => (await api("GET", "/pages/" + topic)).data;
  const history = async () => (await api("GET", "/pages/" + topic + "?history=1")).data.results;
  const status = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";
  const editor = () => {
    const element = document.querySelector(".cm-content");
    assert(element, "real CodeMirror editor missing");
    // CodeMirror keeps its public EditorView available on the containing view.
    const view = EditorView.findFromDOM(element);
    assert(view, "CodeMirror view missing");
    return view;
  };
  const text = () => editor().state.doc.toString();
  const type = (body) => { const view = editor(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: body } }); };
  const click = (label) => {
    const button = [...document.querySelectorAll("button")].find((button) => button.textContent.trim() === label);
    assert(button, "missing button: " + label); button.click();
  };
  try {
    const original = (await head()).body;
    const first = original.replace("Fictional lift", "Fictional owner lift");
    type(first);
    await until(async () => (await head()).body === first && status().includes("Saved"), "UI save not acknowledged");
    assert(text() === first, "acknowledged editor text differs");
    const second = first.replace("owner lift", "owner amended lift");
    type(second);
    await until(async () => (await head()).body === second && status().includes("Saved"), "UI amend not acknowledged");
    const retained = await history();
    assert(JSON.stringify(retained.map((v) => v.version)) === "[6,4,1]", "UI amend retained wrong versions");
    assert(retained[0].via === "ui", "UI attribution missing");
    const changes = (await api("GET", "/changes?since=2025-01-01T00:00:00Z")).data;
    assert(changes.results.find((g) => g.kind === "page")?.items.find((p) => p.id === topic)?.summary.includes("v6"), "change feed lost amend head");
    const lostDraft = second.replace("owner amended lift", "lost response lift");
    loseReply = true; type(lostDraft);
    await until(() => status().includes("Not saved."), "lost response did not show failure");
    assert(text() === lostDraft, "lost reply discarded or changed exact draft");
    assert((await head()).body === lostDraft, "lost reply did not follow publication");
    const attempts = requests.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert(requests.length === attempts, "lost response was automatically retried");
    click("Reread current page");
    await until(() => status().includes("Saved") && !status().includes("Not saved"), "reread did not acknowledge published draft");
    assert(text() === lostDraft, "reread changed the published draft");
    const currentHead = await head();
    const conflictDraft = lostDraft.replace("lost response lift", "EXACT owner conflict lift");
    type(conflictDraft);
    const competing = lostDraft.replace("lost response lift", "competing agent lift");
    assert((await api("PUT", "/pages/" + topic, { base: currentHead.version, body: competing, operation_id: "browser-competing" })).status === 200, "competing agent edit failed");
    await until(() => document.querySelector('section[aria-label="Settle the clash"]'), "stale-base did not offer reread/merge conflict");
    assert(text() === conflictDraft, "stale-base changed the exact unsaved draft");
    assert((await head()).body === competing, "refused UI write overwrote competitor");
    click("Keep yours");
    await until(() => [...document.querySelectorAll("button")].some((button) => button.textContent === "Done" && !button.disabled), "conflict choice did not enable Done");
    click("Done");
    await until(async () => (await head()).body === conflictDraft && status().includes("Saved"), "deliberate conflict resolution did not save");
    assert(text() === conflictDraft, "resolution differs from chosen draft");
    const result = { passed: true, exactDrafts: [lostDraft, conflictDraft], retainedAmend: retained,
      final: await head(), finalHistory: await history(), changes: (await api("GET", "/changes?since=2025-01-01T00:00:00Z")).data,
      requests };
    return result;
  } finally { window.fetch = realFetch; }
}

/** After the operator disconnects the disposable Git directory, prove focus cannot
 * replace the active route and discard a failed draft. Restore Git before saving.
 */
export async function runDisconnectedDraftTrial() {
  assert(location.origin === "http://127.0.0.1:3983", "browser trial requires loopback :3983");
  assert(new URL(location.href).searchParams.get("slug") === topic, "open the fictional topic first");
  const doc = () => {
    const content = document.querySelector(".cm-content");
    assert(content, "disconnected read replaced the editor and lost its draft");
    return EditorView.findFromDOM(content);
  };
  const view = doc();
  const draft = view.state.doc.toString() + "\nEXACT disconnected draft ☁.\n";
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: draft } });
  await until(() => document.querySelector('[aria-live="polite"]')?.textContent.includes("Not saved."), "disconnected write did not refuse");
  assert(doc().state.doc.toString() === draft, "disconnected save changed the exact draft");
  const realFetch = window.fetch.bind(window);
  let focusReadDone = false;
  window.fetch = async (input, init) => {
    const req = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(req.url).origin === location.origin, "trial refuses external fetch");
    const response = await realFetch(input, init);
    if (req.method === "GET" && new URL(req.url).pathname.startsWith("/_serverFn/")) {
      // Wait for the serialized refusal too, not only its response headers.
      await response.clone().text(); focusReadDone = true;
    }
    return response;
  };
  try {
    window.dispatchEvent(new Event("focus"));
    await until(() => focusReadDone, "focus did not reread the current page");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    assert(doc().state.doc.toString() === draft, "failed focus reread discarded the exact draft");
    assert(document.querySelector('[aria-live="polite"]')?.textContent.includes("Not saved."), "failed reread claimed a save");
    return { passed: true, draft, status: document.querySelector('[aria-live="polite"]').textContent };
  } finally { window.fetch = realFetch; }
}
