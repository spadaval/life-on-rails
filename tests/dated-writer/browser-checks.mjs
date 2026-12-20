// Assertions run in T3's shared preview browser, after real keyboard/button input.
// See docs/dated-writer.md for the synthetic sequence. Never import on a live app.
const check = (ok, message) => { if (!ok) throw Error(message); };
const weekText = () => document.querySelector('textarea[aria-label="Week note"]')?.value;
export function installReplyLoss() {
  check(['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '3979', 'synthetic loopback fixture only');
  const original = window.fetch.bind(window), requests = [];
  let drop = true;
  window.__datedBrowserRequests = requests;
  window.fetch = async (...args) => {
    const response = await original(...args);
    if ((args[1]?.method || 'GET') === 'POST' && String(args[0]).includes('_serverFn')) {
      requests.push(args[1]?.body);
      if (drop) { drop = false; throw new TypeError('Synthetic dropped reply after publication'); }
    }
    return response;
  };
  return { installed: true };
}
export function checkWeekDraft(expected) {
  check(weekText() === expected, 'exact week draft preserved');
  return { draft: weekText() };
}
export function checkReviewRetry(expected) {
  const requests = window.__datedBrowserRequests;
  check(requests.length >= 2 && requests[0] === requests[1], 'same bytes, base and operation ID after reply loss');
  check(weekText() === expected, 'later draft preserved through retry');
  return { case: 'review-lost-reply', requests: requests.length, sameRequest: true, draft: weekText() };
}
export function checkWeekUnavailable(expected) {
  check(document.body.innerText.includes('Week note unavailable'), 'unavailable state displayed');
  check(weekText() === expected, 'unavailable refresh preserves draft');
  check([...document.querySelectorAll('[data-section="note"] button')].find(b => b.textContent.trim() === 'Save note').disabled, 'unavailable save disabled');
  return { case: 'week-unavailable', draft: weekText() };
}
export async function checkNotesDraft(expected, unavailable = false) {
  const { EditorView } = await import("/node_modules/@codemirror/view/dist/index.js");
  const content = document.querySelector('.cm-content');
  const draft = EditorView.findFromDOM(content).state.doc.toString();
  check(draft === expected, 'exact CodeMirror draft preserved');
  if (unavailable) check(/unavailable|could not be verified/.test(document.body.innerText), 'unavailable state displayed');
  return { case: 'notes-draft', draft, unavailable };
}

export function checkEarlierDraftSaved(expected) {
  checkWeekDraft(expected);
  check(document.body.innerText.includes('Earlier draft saved. Your newer text is still unsaved'), 'earlier receipt cannot claim newer text saved');
  check(![...document.querySelectorAll('[data-section="note"] button')].find(b => b.textContent.trim() === 'Save note').disabled, 'newer draft can be saved');
  return { case: 'earlier-receipt', draft: expected, newerDraftUnsaved: true };
}
export function checkComparisonDraft(expected) {
  checkWeekDraft(expected);
  check(![...document.querySelectorAll('[data-section="note"] button')].find(b => b.textContent.trim() === 'Save note').disabled, 'reverted draft remains dirty against new comparison base');
  check(document.activeElement === document.querySelector('textarea[aria-label="Week note"]'), 'comparison returns focus to editor');
  return { case: 'comparison-base', draft: expected, dirty: true };
}
export function checkScopedNotes(slug, graph = false) {
  const text = document.body.innerText;
  check(text.includes('Dated pages unavailable'), 'scoped outage is explicit');
  check(!text.includes('Could not find ' + slug), 'unavailable date is not reported missing');
  check(!text.includes('Your first note will appear here'), 'ordinary index is retained');
  if (graph) check(![...document.querySelectorAll('[data-slug]')].some(n => /^(days|weeks)\//.test(n.dataset.slug)), 'stale dates excluded from graph');
  return { case: 'scoped-notes', slug, graph, scoped: true };
}
export function checkUnavailableReturn(slug) {
  const result = checkScopedNotes(slug);
  check(!document.querySelector('.cm-content'), 'return from Graph cannot mount an unavailable dated head');
  return { ...result, case: 'dated-return-after-graph' };
}
