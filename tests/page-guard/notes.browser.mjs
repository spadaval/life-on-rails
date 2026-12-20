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
  let release, arrived = false, writes = 0;
  const barrier = new Promise(resolve => { release = resolve; });
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(request.url).origin === location.origin, "external fetch refused");
    const save = request.method === "POST" && new URL(request.url).pathname.startsWith("/_serverFn/");
    const response = await realFetch(input, init);
    if (save && ++writes === 1) {
      await response.clone().text(); // Real guard refusal, before delivery to the mounted editor.
      arrived = true;
      await barrier;
    }
    return response;
  };
  const draft = "Latest mounted ordinary draft 雪\nTyped while the refused reply was held.\n";
  try {
    await window.damageGuard();
    type("Earlier attempted draft\n");
    await until(() => button("Save now"), "draft did not become editable");
    button("Save now").click();
    await until(() => arrived, "guard did not refuse the save");
    type(draft); release();
    await until(() => status().includes("missing installation metadata"), "actionable refusal was not shown");
    assert(status().includes("Not saved") && status().includes("separate copy"), "save outcome or recovery action missing");
    assert(!/lor_(topic|dated)_writer|42P01|SELECT|\/tmp\//.test(status()), "SQL or paths exposed");
    assert(text() === draft && document.querySelector(".cm-content") === node, "latest mounted draft was replaced");
    window.dispatchEvent(new Event("focus"));
    // A completed, unchanged-head reread moves this dirty draft from error
    // back to unsaved. The old retry button alone would not prove a read ran.
    await until(() => button("Save now"), "focus reread did not settle");
    assert(text() === draft && document.querySelector(".cm-content") === node, "focus discarded draft");
    (button("Try saving again") ?? button("Save now")).click();
    await until(() => writes === 2 && status().includes("Not saved"), "manual retry did not refuse");
    const link = [...document.querySelectorAll("a[href]")].find(a => new URL(a.href).searchParams.get("slug") === goodSlug);
    assert(link, "healthy page navigation missing"); link.click();
    await until(() => writes === 3 && status().includes("Not saved"), "navigation did not verify the dirty save");
    assert(new URL(location.href).searchParams.get("slug") === "notes/control", "navigation discarded a refused draft");
    assert(text() === draft && document.querySelector(".cm-content") === node, "navigation replaced the mounted draft");
    return { passed: true, writes, exactDraft: text(), status: status() };
  } finally { release(); window.fetch = realFetch; }
}
