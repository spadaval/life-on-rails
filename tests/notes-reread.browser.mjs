// Import in the dedicated topic Vite rehearsal after runTopicBrowserTrial().
// All persistence is real. Only delivery of completed responses is held or lost.
import { EditorView } from "@codemirror/view";

const topic = "topics/airship";
const assert = (ok, message) => { if (!ok) throw new Error(message); };
async function until(check, message) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(message);
}
const painted = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export async function runNotesRereadTrial() {
  assert(location.origin === "http://127.0.0.1:3983", "use the isolated topic rehearsal on loopback :3983");
  assert(new URL(location.href).searchParams.get("slug") === topic, "open the fictional airship topic first");
  const realFetch = window.fetch.bind(window);
  const requests = [];
  const gates = [];
  const results = [];
  let nextRead = null;
  let nextWrite = null;
  const gate = (method, error = null) => {
    let release;
    const wait = new Promise((resolve) => { release = resolve; });
    const g = { arrived: false, delivered: false, error, release, wait };
    gates.push(g);
    if (method === "GET") nextRead = g; else nextWrite = g;
    return g;
  };
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(request.url).origin === location.origin, "trial refuses external fetch");
    const pathname = new URL(request.url).pathname;
    // Vite's function identity distinguishes head reads from loader refreshes.
    const fn = pathname.startsWith("/_serverFn/") ? JSON.parse(atob(pathname.split("/").at(-1))).export : "";
    const held = fn.startsWith("pageHeadFn_") ? nextRead : fn.startsWith("savePageFn_") ? nextWrite : null;
    if (held) {
      if (request.method === "GET") nextRead = null; else nextWrite = null;
    }
    const response = await realFetch(input, init);
    if (fn) requests.push({ method: request.method, fn, status: response.status, held: !!held });
    if (held) {
      await response.clone().text(); // The real read/write completed before the delivery barrier.
      held.arrived = true;
      await held.wait;
      held.delivered = true;
      if (held.error) throw new TypeError(held.error);
    }
    return response;
  };
  const api = async (method, body) => {
    const response = await realFetch("/api/v1/pages/" + topic, {
      method, headers: { authorization: "Bearer fictional-client-token", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify({ thread: "fictional-reread-trial", ...body }) } : {}),
    });
    assert(response.ok, "fictional page API refused");
    return response.json();
  };
  const editor = () => {
    const node = document.querySelector(".cm-content");
    assert(node, "draft editor was unmounted");
    return EditorView.findFromDOM(node);
  };
  const text = () => editor().state.doc.toString();
  const type = (body) => editor().dispatch({ changes: { from: 0, to: editor().state.doc.length, insert: body } });
  const status = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";
  const saved = () => status().includes("Saved") && !status().includes("Not saved");
  const writes = () => requests.filter((r) => r.method === "POST").length;
  const click = (label) => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
    assert(button && !button.disabled, "missing enabled button: " + label); button.click();
  };
  const follow = (slug) => {
    const link = [...document.querySelectorAll("a[href]")].find((a) => new URL(a.href).searchParams.get("slug") === slug);
    assert(link, "missing page link: " + slug); link.click();
  };
  const arrive = (g) => until(() => g.arrived, "real response never reached delivery barrier");
  const release = async (g) => { g.release(); await until(() => g.delivered, "response never released"); await painted(); };
  const checkSaved = async (draft) => {
    await until(async () => saved() && (await api("GET")).body === draft, "save was not acknowledged");
    assert(text() === draft, "exact draft changed");
  };
  const lostSave = async (label) => {
    const lost = gate("POST", label); lost.release();
    const draft = text() + "\n" + label + " ☁\n";
    type(draft);
    await until(() => status().includes(label), "lost reply did not leave an uncertain save");
    assert(text() === draft && (await api("GET")).body === draft, "lost reply changed real persistence or draft");
    return draft;
  };
  try {
    // Returning exactly to the saved version is a save boundary, even without a POST.
    const initial = text();
    const undoFailure = gate("GET", "Fictional refusal before undo");
    type(initial + "\nDiscard this line");
    window.dispatchEvent(new Event("focus")); await arrive(undoFailure);
    const beforeUndo = writes();
    type(initial); await until(saved, "discarded edit did not settle");
    await release(undoFailure);
    assert(saved() && text() === initial && writes() === beforeUndo, "a stale read marked an unchanged page unsaved");
    results.push("late error after returning to unchanged bytes");

    // A keystroke during a write must not leave a second save armed if its reply disappears.
    const refused = gate("POST", "Fictional lost reply while typing");
    const attempted = initial + "\nFirst change ☁\n";
    const newerDraft = attempted + "Still typing\n";
    const startCount = writes();
    type(attempted); await arrive(refused);
    type(newerDraft); await release(refused);
    await until(() => status().includes("Fictional lost reply while typing"), "save uncertainty was hidden");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert(writes() === startCount + 1, "a typing timer automatically retried an uncertain save");
    assert(text() === newerDraft && (await api("GET")).body === attempted, "uncertainty replaced a draft or the committed body");
    assert(status().includes("Fictional lost reply while typing"), "uncertainty was cleared before reread");
    type(attempted); window.dispatchEvent(new Event("focus")); await checkSaved(attempted);
    assert(writes() === startCount + 1, "acknowledging the committed draft sent a second write");
    results.push("typing during an unconfirmed save preserves both versions without retry");

    // A failed focus reread delivered after autosave must not turn Saved into an error.
    let draft = text() + "\nLate focus failure ☁\n";
    const oldFailure = gate("GET", "Fictional obsolete focus refusal");
    type(draft); window.dispatchEvent(new Event("focus")); await arrive(oldFailure);
    await checkSaved(draft);
    await release(oldFailure);
    assert(saved(), "late focus error replaced a successful autosave: " + status());
    results.push("late focus error after autosave");

    // Neither an old head nor focus during a write may change its state/base.
    const oldHead = gate("GET");
    const saveReply = gate("POST");
    draft += "\nHeld save\n";
    type(draft); window.dispatchEvent(new Event("focus")); await arrive(oldHead);
    await arrive(saveReply);
    assert(status().includes("Saving"), "save did not start");
    const readsBefore = requests.filter((r) => r.method === "GET").length;
    window.dispatchEvent(new Event("focus")); await painted();
    assert(requests.filter((r) => r.method === "GET").length === readsBefore, "focus reread during a write");
    await release(oldHead);
    assert(status().includes("Saving"), "late head replaced an in-flight save: " + status());
    draft += "\nTyping while save reply is held\n"; type(draft);
    await release(saveReply); await checkSaved(draft);
    assert(!document.querySelector('[aria-label="Settle the clash"]'), "our own save became a conflict");
    results.push("late head during save; typing uses the acknowledged base");

    // A late success must not clear a newer uncertain save or retry it on focus.
    const staleSuccess = gate("GET");
    const lost = gate("POST", "Fictional newer lost reply"); lost.release();
    draft += "\nNewer lost reply\n";
    type(draft); window.dispatchEvent(new Event("focus")); await arrive(staleSuccess);
    await until(() => status().includes("Fictional newer lost reply"), "new save did not lose its reply");
    await release(staleSuccess);
    assert(status().includes("Fictional newer lost reply") && text() === draft, "old success cleared newer save refusal");
    const attempts = writes();
    window.dispatchEvent(new Event("focus"));
    await until(saved, "focus did not acknowledge the published draft");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert(writes() === attempts && text() === draft, "focus retried uncertain save or changed draft");
    results.push("late success preserves newer lost reply; focus only reads");

    // Overlapping manual rereads: the latest outcome owns both successes and errors.
    for (const latestFails of [true, false]) {
      draft = await lostSave("Fictional setup lost reply " + latestFails);
      const older = gate("GET", latestFails ? null : "Fictional obsolete manual refusal");
      click("Reread current page"); await arrive(older);
      if (latestFails) {
        const newer = gate("GET", "Fictional latest read refusal"); newer.release();
        click("Reread current page");
        await until(() => status().includes("Fictional latest read refusal"), "newer read did not refuse");
      } else {
        click("Reread current page"); await until(saved, "newer read did not acknowledge save");
      }
      await release(older);
      assert(latestFails ? status().includes("Fictional latest read refusal") : saved(), "old manual read overwrote newer outcome");
      assert(text() === draft, "overlapping reads changed exact draft");
      if (latestFails) { click("Reread current page"); await until(saved, "explicit recovery reread failed"); }
    }
    results.push("newer manual read wins over old success and old error");

    // Real nonconflicting agent changes still merge under the current owner draft.
    const before = await api("GET");
    draft = before.body + "\nOwner's separate last line\n";
    const firstLine = before.body.split("\n")[0];
    const competing = before.body.replace(firstLine, firstLine.includes("skyship") ? "# Airship ☁" : "# Fictional skyship ☁");
    await api("PUT", { base: before.version, body: competing });
    type(draft); window.dispatchEvent(new Event("focus"));
    draft = competing + "\nOwner's separate last line\n";
    await checkSaved(draft);
    results.push("real concurrent nonconflicting agent edit merges");

    // An obsolete error must also leave a genuine stale-base clash and its choices intact.
    const conflictBase = await api("GET");
    const titleLine = conflictBase.body.split("\n")[0];
    draft = conflictBase.body.replace(titleLine, "# Owner vessel ☁");
    const obsoleteClashRead = gate("GET", "Fictional obsolete clash refusal");
    type(draft); window.dispatchEvent(new Event("focus")); await arrive(obsoleteClashRead);
    await api("PUT", { base: conflictBase.version, body: conflictBase.body.replace(titleLine, "# Agent vessel ☁") });
    await until(() => document.querySelector('[aria-label="Settle the clash"]'), "real competing edit did not clash");
    await release(obsoleteClashRead);
    assert(!status().includes("Not saved.") && text() === draft, "late error changed the newer clash or exact draft");
    follow("notes/outside"); await painted();
    assert(new URL(location.href).searchParams.get("slug") === topic, "navigation discarded a clash");
    click("Keep yours"); await painted(); click("Done"); await checkSaved(draft);
    results.push("real stale-base clash survives late error and navigation; owner chooses draft");

    // Clean navigation writes nothing; dirty navigation waits and protects newer typing.
    const cleanAttempts = writes(); follow("notes/outside");
    await until(() => new URL(location.href).searchParams.get("slug") === "notes/outside", "clean navigation blocked");
    follow(topic); await until(() => new URL(location.href).searchParams.get("slug") === topic && text() === draft, "return to topic failed");
    assert(writes() === cleanAttempts, "clean navigation saved a page");
    const navigationSave = gate("POST");
    draft += "\nNavigation save\n"; type(draft); follow("notes/outside"); await arrive(navigationSave);
    assert(new URL(location.href).searchParams.get("slug") === topic, "navigation left an in-flight draft");
    draft += "\nTyped during navigation save\n"; type(draft);
    await release(navigationSave); await checkSaved(draft);
    assert(new URL(location.href).searchParams.get("slug") === topic, "navigation discarded newer typing");
    const refusedNavigation = gate("POST", "Fictional navigation lost reply"); refusedNavigation.release();
    draft += "\nRefused navigation draft\n"; type(draft); follow("notes/outside");
    await until(() => status().includes("Fictional navigation lost reply"), "navigation save did not refuse");
    assert(new URL(location.href).searchParams.get("slug") === topic && text() === draft, "refused navigation discarded draft");
    click("Reread current page"); await checkSaved(draft);
    follow("notes/outside"); await until(() => new URL(location.href).searchParams.get("slug") === "notes/outside", "recovered navigation blocked");
    follow(topic); await until(() => new URL(location.href).searchParams.get("slug") === topic && text() === draft, "saved navigation draft missing");
    results.push("clean navigation; dirty navigation waits; refused navigation keeps exact draft");
    return { passed: true, results, final: await api("GET"), exactDraft: draft, requests };
  } finally {
    for (const g of gates) g.release();
    window.fetch = realFetch;
  }
}
