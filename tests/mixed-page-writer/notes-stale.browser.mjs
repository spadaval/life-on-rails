// Real mounted Notes editors in the guarded mixed Vite fixture. Only response
// delivery is held/lost; competing writes and retry receipts use real stores.
import { EditorView } from '@codemirror/view';

const assert = (ok, why) => { if (!ok) throw Error(why); };
const painted = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
async function until(check, why) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw Error(why);
}

export async function runNotesStaleTrial(slug) {
  assert(location.origin === 'http://127.0.0.1:3985', 'guarded loopback mixed fixture only');
  assert(['topics/airship', 'days/2026-12-01', 'notes/control'].includes(slug), 'fictional fixture slug only');
  assert(new URL(location.href).searchParams.get('slug') === slug, 'open the selected fixture page');
  const realFetch = window.fetch.bind(window), writes = [], gates = [], results = [];
  let nextRead, nextWrite;
  const gate = (kind, { error, pending = false } = {}) => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const g = { release, wait, error, pending, arrived: false, delivered: false };
    gates.push(g);
    if (kind === 'read') nextRead = g; else nextWrite = g;
    return g;
  };
  window.fetch = async (input, init) => {
    const request = new Request(input instanceof Request ? input : new URL(input, location.href), init);
    assert(new URL(request.url).origin === location.origin, 'refuse external fetch');
    const encoded = new URL(request.url).pathname.split('/_serverFn/')[1];
    const fn = encoded ? JSON.parse(atob(encoded)).export : '';
    const write = fn.startsWith('savePageFn_'), read = fn.startsWith('pageHeadFn_');
    const held = write ? nextWrite : read ? nextRead : null;
    if (write) nextWrite = null;
    if (read) nextRead = null;
    const entry = write ? { input: await request.clone().text() } : null;
    if (entry) writes.push(entry);
    const response = await realFetch(input, init);
    const responseText = (write || held) ? await response.clone().text() : '';
    if (entry) entry.response = responseText;
    if (held) {
      held.response = responseText;
      held.arrived = true;
      await held.wait;
      held.delivered = true;
      if (held.error) throw TypeError(held.error);
      if (held.pending) {
        // Exercise the client pending branch after a real durable publication.
        // Real publication-pending boundaries are covered by clients.test.ts.
        assert(responseText.includes('"s":"saved"'), 'pending rehearsal requires a real saved reply');
        return new Response(responseText.replace('"s":"saved"', '"s":"pending"'), {
          status: response.status, headers: response.headers,
        });
      }
    }
    return response;
  };
  const api = async (method = 'GET', data) => {
    const response = await realFetch('/api/v1/pages/' + slug, {
      method, headers: { authorization: 'Bearer fictional-rrlc-token', 'content-type': 'application/json' },
      ...(data ? { body: JSON.stringify({ thread: 'fictional-stale-trial', ...data }) } : {}),
    });
    assert(response.ok, 'fictional API write/read refused: ' + await response.clone().text());
    return response.json();
  };
  const editor = () => EditorView.findFromDOM(document.querySelector('.cm-content'));
  const mounted = editor();
  assert(mounted, 'mounted CodeMirror required');
  const text = () => editor()?.state.doc.toString();
  const type = body => editor().dispatch({ changes: { from: 0, to: editor().state.doc.length, insert: body } });
  const status = () => document.querySelector('[aria-live="polite"]')?.textContent ?? '';
  const saved = () => status().includes('Saved') && !status().includes('Not saved');
  const click = label => {
    const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
    assert(b && !b.disabled, 'missing enabled button: ' + label); b.click();
  };
  const arrive = g => until(() => g.arrived, 'response did not reach barrier');
  const release = async g => { g.release(); await until(() => g.delivered, 'response not delivered'); await painted(); };
  const exact = expected => assert(editor() === mounted && text() === expected, 'exact bytes and mounted editor must survive');
  const checkSaved = async expected => {
    await until(async () => saved() && text() === expected && (await api()).body === expected, 'draft did not autosave: ' + status());
    exact(expected);
  };
  let sequence = 0;
  const reset = async () => {
    const base = `# Fictional stale trial ${++sequence} 雪\n\nLeft: open\n\nRight: open\n`;
    await api('PUT', { base: (await api()).version, body: base });
    window.dispatchEvent(new Event('focus'));
    await until(() => saved() && text() === base, 'clean editor did not load the new baseline');
    exact(base);
    return base;
  };
  const staleFailure = async ({ undo = false, conflict = false } = {}) => {
    const base = await reset();
    const theirs = base.replace('Left: open', 'Left: agent');
    const mine = base.replace(conflict ? 'Left: open' : 'Right: open', conflict ? 'Left: owner' : 'Right: owner');
    await api('PUT', { base: (await api()).version, body: theirs });
    const refused = gate('write'), failedHead = gate('read', { error: 'Fictional head comparison failed' });
    const start = writes.length;
    type(mine); await arrive(refused);
    assert(refused.response.includes('stale-base'), 'save must be definitely refused as stale-base');
    if (undo) type(base);
    await release(refused); await arrive(failedHead); await release(failedHead);
    await until(() => status().includes('Fictional head comparison failed'), 'failed comparison must be visible');
    exact(undo ? base : mine);
    assert((await api()).body === theirs, 'refused draft must never publish');
    return { base, theirs, mine, start };
  };
  try {
    // This fails on the original catch: another edit is latched behind attempt.
    const first = await staleFailure();
    const newer = first.mine + '\nNewer owner text ☁\n';
    type(newer);
    await checkSaved(first.theirs.replace('Right: open', 'Right: owner') + '\nNewer owner text ☁\n');
    assert(writes.length === first.start + 3, 'new draft should refuse, compare, then save once');
    assert(writes[first.start].input !== writes[first.start + 1].input, 'fresh refused request must be released');
    results.push('fresh stale refusal plus failed head allows further-edit autosave');

    for (const focus of [false, true]) {
      const s = await staleFailure();
      const count = writes.length;
      if (focus) window.dispatchEvent(new Event('focus')); else click('Reread current page');
      await checkSaved(s.theirs.replace('Right: open', 'Right: owner'));
      assert(writes.length === count + 1, 'reread must compare before writing and never resend refused bytes');
      results.push((focus ? 'focus' : 'explicit reread') + ' compares without resending refused request');
    }

    for (const recovery of ['reread', 'save', 'navigation']) {
      const s = await staleFailure({ undo: true });
      if (recovery === 'reread') click('Reread current page');
      else if (recovery === 'save') click('Try saving again');
      else {
        const link = [...document.querySelectorAll('a[href]')].find(a => new URL(a.href).searchParams.get('view') === 'graph');
        assert(link, 'Graph link required'); link.click();
      }
      await until(() => document.querySelector('[aria-label="Settle the clash"]'), 'undo equal to old base must require a choice');
      exact(s.base);
      assert(new URL(location.href).searchParams.get('view') !== 'graph', 'navigation must retain unresolved undo');
      assert((await api()).body === s.theirs, 'undo must not overwrite a different head');
      click('Keep yours'); await painted(); click('Done'); await checkSaved(s.base);
      results.push('undo during stale write survives failed comparison and ' + recovery);
    }

    const conflict = await staleFailure({ conflict: true });
    click('Reread current page');
    await until(() => document.querySelector('[aria-label="Settle the clash"]'), 'different edits must clash');
    exact(conflict.mine);
    assert((await api()).body === conflict.theirs, 'different edits must not overwrite silently');
    click('Keep yours'); await painted(); click('Done'); await checkSaved(conflict.mine);
    results.push('different edits require a choice');

    // Both kinds of uncertainty keep the exact operation through a failed
    // retry. SQL has no receipts; its lost-reply case resolves by a head read.
    for (const pending of slug === 'notes/control' ? [false] : [false, true]) {
      const base = await reset(), submitted = base + '\nIdentified draft 雪\n';
      const reply = gate('write', pending ? { pending: true } : { error: 'Fictional lost transport reply' });
      const start = writes.length;
      type(submitted); await arrive(reply); type(base); await release(reply);
      await until(() => status().includes('Not saved.'), 'uncertainty must remain visible');
      exact(base);
      const published = await api();
      assert(published.body === submitted, 'real publication required before losing acknowledgement');
      if (slug === 'notes/control') {
        click('Reread current page'); await checkSaved(base);
      } else {
        await window.setTrialOutage(true);
        const unavailable = gate('write');
        click('Try saving again'); await arrive(unavailable); await release(unavailable);
        assert(unavailable.response.includes('topic-writer-unavailable'), 'real disconnected repository must refuse retry');
        await until(() => status().includes('Not saved.'), 'refused retry must remain unresolved');
        exact(base);
        await window.setTrialOutage(false);
        assert(writes[start].input === writes[start + 1].input, 'refused outage retry must preserve exact base/body/operation ID');
        assert((await api()).version === published.version, 'refused retry must not advance the head');
        const retry = gate('write', { error: 'Fictional outage during retry' });
        click('Try saving again'); await arrive(retry); await release(retry);
        await until(() => status().includes('Fictional outage during retry'), 'retry outage must stay unresolved');
        exact(base);
        assert(writes[start].input === writes[start + 2].input, 'retry transport failure must preserve exact base/body/operation ID');
        assert((await api()).version === published.version, 'retry must not publish twice');
        click('Try saving again'); await checkSaved(base);
        assert(writes[start].input === writes[start + 3].input, 'successful retry must preserve exact identity');
        assert(writes[start + 3].response.includes('"s":' + published.version), 'retry must acknowledge original receipt');
      }
      assert((await api()).version === published.version + 1, 'only the intentional undo may advance the head after acknowledgement');
      results.push((pending ? 'pending publication' : 'lost reply') + ' retains undo and exact retry identity');
    }
    return { slug, passed: results.length, results, editorWrites: writes.length };
  } finally {
    for (const g of gates) g.release();
    window.fetch = realFetch;
  }
}
