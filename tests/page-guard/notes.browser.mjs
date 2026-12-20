import { EditorView } from "@codemirror/view";

const assert = (ok, message) => { if (!ok) throw Error(message); };
async function until(check, message) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw Error(message);
}

export async function checkGuardDraft(goodSlug) {
  assert(location.origin === "http://127.0.0.1:3997", "isolated guard fixture required");
  const node = document.querySelector(".cm-content"), editor = EditorView.findFromDOM(node);
  assert(editor, "mounted Notes editor required");
  const text = () => editor.state.doc.toString();
  const type = body => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: body } });
  const status = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";
  const button = label => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === label);
  const realFetch = window.fetch.bind(window);
  const writes = [];
  const earlier = "Earlier attempted draft\n";
  const draft = "Latest mounted ordinary draft 雪\nTyped while the refused reply was held.\n";
  const actionable = () => status().startsWith("Not saved.") && status().includes("missing installation metadata") &&
    status().includes("separate copy") && button("Try saving again");
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(request.url).origin === location.origin, "external fetch refused");
    const encoded = new URL(request.url).pathname.split("/_serverFn/")[1];
    const fn = encoded ? JSON.parse(atob(encoded)).export : "";
    const save = request.method === "POST" && fn.startsWith("savePageFn_");
    let entry;
    if (save) {
      entry = {};
      entry.barrier = new Promise(resolve => { entry.release = resolve; });
      writes.push(entry);
      entry.input = await request.clone().text();
    }
    const response = await realFetch(input, init);
    if (entry) {
      try {
        // Read every complete wire reply before delivering it to the mounted editor.
        entry.evidence = await window.decodeGuardSave(writes.indexOf(entry), entry.input, await response.clone().text());
        entry.httpStatus = response.status;
      } catch (err) { entry.error = err.message; }
      entry.arrived = true;
      await entry.barrier;
      entry.delivered = true;
    }
    return response;
  };
  const arrive = async index => {
    await until(() => writes[index - 1]?.arrived, `save ${index} response did not arrive`);
    const entry = writes[index - 1];
    assert(!entry.error, `save ${index} evidence could not be decoded: ${entry.error}`);
    assert(writes.length === index, `save ${index} overlapped another write`);
    const { request, reply } = entry.evidence;
    assert(request.slug === "notes/control" && request.base === 4, `save ${index} targeted a different page or base`);
    assert(request.body === (index === 1 ? earlier : draft), `save ${index} did not submit ${index === 1 ? "earlier" : "latest"} draft`);
    assert(entry.httpStatus === 200 && reply.status === "refused" && reply.code === "page-guard-damaged",
      `save ${index} did not return page-guard-damaged refusal`);
    assert(typeof reply.message === "string" && reply.message.includes("missing installation metadata") &&
      reply.message.includes("separate copy"), `save ${index} refusal was not actionable`);
    assert(!/lor_(topic|dated)_writer|42P01|SELECT|\/tmp\//.test(JSON.stringify(reply)), `save ${index} exposed SQL or paths`);
    await until(() => status().startsWith("Saving"), `save ${index} did not clear the earlier status`);
    assert(!actionable(), `save ${index} reused an earlier refusal before delivery`);
    return entry;
  };
  const deliver = async (entry, index) => {
    entry.release();
    await until(() => entry.delivered && actionable(), `save ${index} did not show its new actionable refusal`);
    assert(status().includes(entry.evidence.reply.message), `save ${index} showed a different refusal`);
    assert(!/lor_(topic|dated)_writer|42P01|SELECT|\/tmp\//.test(status()), "SQL or paths exposed");
    assert(text() === draft && document.querySelector(".cm-content") === node && EditorView.findFromDOM(node) === editor,
      `save ${index} replaced the latest mounted draft`);
  };
  try {
    await window.damageGuard();
    type(earlier);
    await until(() => button("Save now"), "draft did not become editable");
    button("Save now").click();
    const first = await arrive(1);
    type(draft);
    await deliver(first, 1);
    window.dispatchEvent(new Event("focus"));
    // A completed, unchanged-head reread moves this dirty draft from error
    // back to unsaved. The old retry button alone would not prove a read ran.
    await until(() => button("Save now"), "focus reread did not settle");
    assert(text() === draft && document.querySelector(".cm-content") === node, "focus discarded draft");
    (button("Try saving again") ?? button("Save now")).click();
    await deliver(await arrive(2), 2);
    const link = [...document.querySelectorAll("a[href]")].find(a => new URL(a.href).searchParams.get("slug") === goodSlug);
    assert(link, "healthy page navigation missing"); link.click();
    await deliver(await arrive(3), 3);
    assert(new URL(location.href).searchParams.get("slug") === "notes/control", "navigation discarded a refused draft");
    assert(text() === draft && document.querySelector(".cm-content") === node, "navigation replaced the mounted draft");
    assert(writes.length === 3, "expected exactly three Notes saves");
    return { passed: true, writes: writes.length, saves: writes.map(e => ({ ...e.evidence, httpStatus: e.httpStatus })),
      exactDraft: text(), status: status() };
  } finally { for (const entry of writes) entry.release(); window.fetch = realFetch; }
}
