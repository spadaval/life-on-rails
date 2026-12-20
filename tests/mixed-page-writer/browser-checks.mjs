// Import only in the dedicated :3985 fixture, driven through an isolated browser.
import { EditorView } from '@codemirror/view';
const check = (ok, message) => { if (!ok) throw Error(message); };
const painted = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
let mounted;
const editor = () => EditorView.findFromDOM(document.querySelector('.cm-content'));
const text = () => editor()?.state.doc.toString();
export function rememberEditor(expected) {
  check(location.origin === 'http://127.0.0.1:3985', 'isolated mixed fixture only');
  check(text() === expected, 'exact initial CodeMirror bytes');
  mounted = editor();
  return { slug: new URL(location.href).searchParams.get('slug'), bytes: expected.length };
}
export async function focusAndCheck(expected, { topics = false, dated = false } = {}) {
  check(mounted && text() === expected, 'remember mounted editor after typing');
  const original = window.fetch.bind(window), finished = new Set();
  let pending = 0;
  window.fetch = async (...args) => {
    const request = new Request(args[0] instanceof Request ? args[0] : new URL(args[0], location.href), args[1]);
    check(new URL(request.url).origin === location.origin, 'fixture refuses external fetch');
    const encoded = new URL(request.url).pathname.split('/_serverFn/')[1];
    const fn = encoded ? JSON.parse(atob(encoded)).export : '';
    const tracked = /^(getNotesFn_|pageHeadFn_)/.test(fn);
    if (tracked) pending++;
    try { const response = await original(...args); if (tracked) await response.clone().text(); return response; }
    finally { if (tracked) { finished.add(fn.split('_')[0]); pending--; } }
  };
  try {
    window.dispatchEvent(new Event('focus'));
    const deadline = Date.now() + 20_000;
    while (pending || !finished.has('getNotesFn') || !finished.has('pageHeadFn')) {
      check(Date.now() < deadline, 'both route and editor reads must finish');
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    await painted();
    check(editor() === mounted, 'same CodeMirror instance after BOTH reads');
    check(text() === expected, 'exact dirty draft preserved');
    const body = document.body.innerText;
    check(body.includes('Topic pages unavailable') === topics, 'distinct topic outage');
    check(body.includes('Dated pages unavailable') === dated, 'distinct dated outage');
    check(!body.includes('Could not find '), 'unavailable slug is not missing');
    const slug = new URL(location.href).searchParams.get('slug');
    if ((topics && slug === 'topics/airship') || (dated && /^(days|weeks)\//.test(slug))) check(!document.querySelector('a[href*="version="]'), 'stale history cleared');
    return { exactDraft: true, sameEditor: true, settled: [...finished], topics, dated };
  } finally { window.fetch = original; }
}
export function checkRefusedDraft(expected) {
  check(editor() === mounted && text() === expected, 'refused save kept exact mounted draft');
  check(document.body.innerText.includes('Not saved.'), 'refusal is visible');
  return { exactDraft: true, sameEditor: true, refused: true };
}
export function checkNoRemount() {
  check(!document.querySelector('.cm-content'), 'Graph, history or fresh navigation cannot mount a cached unavailable head');
  return { noStaleEditor: true };
}
