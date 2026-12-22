// Run from the synthetic release fixture after building the application.
// The browser sees the shipped routes, with no fixture-specific code in the app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The earlier journal exercise may have left an unannotated editor head.
// Compare the actual two write times, independent of how long the suite took.
function savedHistory(prior, rows, expected) {
  const [last, ...retained] = rows;
  assert.equal(last.via, 'ui');
  assert(!last.note);
  assert.equal(last.body, expected.body);
  assert.equal(last.version, expected.version);
  assert.equal(last.version, prior[0].version + 1);
  const elapsed = Date.parse(last.created_at) - Date.parse(prior[0].created_at);
  assert(Number.isFinite(elapsed));
  const amended = prior[0].via === 'ui' && !prior[0].note && elapsed >= 0 && elapsed < 600_000;
  assert.deepEqual(retained, amended ? prior.slice(1) : prior);
  return amended;
}

export async function browserChecks({ app, origin, playwright, executablePath, outage: changeMarker, read, history, pageVersions, saveShot, mode, missing = [], fileConflict,
  topic = 'topics/airship', journal, ordinary = 'notes/control', brief, surfaces = [], visit = null }) {
  const loaded = await import(pathToFileURL(playwright).href);
  const chromium = loaded.chromium ?? loaded.default?.chromium;
  assert(chromium, 'Provide the installed Playwright entry module');
  const server = readFileSync(app + '/dist/server/server.js', 'utf8');
  const names = new Map();
  for (const [, hash, method] of server.matchAll(/"([a-f0-9]{64})":\s*\{\s*functionName:\s*"(\w+?)_createServerFn_handler"/g))
    names.set(hash, method);
  for (const name of ['savePageFn', 'getNotesFn', 'pageHeadFn']) {
    assert([...names.values()].includes(name), 'Missing shipped handler ' + name);
  }
  const handler = url => names.get(new URL(url).pathname.split('/_serverFn/')[1]);
  const checks = [], failures = [];
  const site = new URL(origin);
  assert.equal(site.hostname, '127.0.0.1');
  assert.equal(site.protocol, 'http:');
  assert.equal(site.origin, origin);
  // A deep TMPDIR breaks Chromium's profile socket. /tmp is private to this fixture.
  const browser = await chromium.launch({ executablePath, env: { ...process.env, TMPDIR: '/tmp' }, headless: true, args: ['--disable-background-networking'] });
  assert(journal && brief, 'Pass the release fixture date identities');
  const cases = [['topic', topic, journal], ['journal', journal, topic]];
  const notice = which => which === 'topic' ? 'Topic pages unavailable' : 'Dated pages unavailable';
  const go = async (page, slug, suffix = '') => {
    const response = await page.goto(origin + '/notes?slug=' + encodeURIComponent(slug) + suffix, { waitUntil: 'domcontentloaded' });
    assert.equal(response?.status(), 200);
  };
  const firstEditor = new WeakMap();
  const current = page => editor(page).evaluate(node => node.cmTile?.root?.view?.state.doc.toString());
  const painted = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const editor = page => page.locator('.cm-content').first();
  const nav = (page, name) => page.locator('nav[aria-label="Show"]').getByText(name, { exact: true }).click();
  const saved = page => page.getByText('Saved', { exact: true }).first().waitFor();
  const refused = page => page.getByText(/^Not saved\./).first().waitFor();
  const retry = page => page.getByRole('button', { name: /^(Try saving again|Save now)$/ }).click();
  const requests = new WeakMap();
  async function settle(page) {
    const pending = requests.get(page);
    const until = Date.now() + 20_000;
    do {
      await painted(page);
      if (Date.now() > until) throw Error('Application reads did not settle');
    } while (pending.size);
  }
  async function create(width = 1240) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, serviceWorkers: 'block' });
    const pending = new Set();
    requests.set(page, pending);
    page.on('request', r => { if (handler(r.url())) pending.add(r); });
    page.on('requestfinished', r => pending.delete(r));
    page.on('requestfailed', r => pending.delete(r));
    page.setDefaultTimeout(20_000);
    page.on('pageerror', () => failures.push('uncaught'));
    page.on('response', r => {
      if (['stylesheet', 'script'].includes(r.request().resourceType()) && !r.ok()) failures.push('asset');
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
      failures.push('unexpected origin');
      return route.abort();
    });
    return page;
  }
  async function mounted(page, slug) {
    await go(page, slug);
    await editor(page).waitFor();
    await page.waitForFunction(() => {
      const node = /** @type {Element & { cmTile?: { root?: { view?: unknown } } }} */ (document.querySelector('.cm-content'));
      return !!node?.cmTile?.root?.view;
    });
    assert.equal(await current(page), (await read(slug)).body.replace(/\r\n?/g, '\n'));
    firstEditor.set(page, await editor(page).evaluateHandle(node => ({ node, view: node.cmTile.root.view })));
  }
  async function edit(page, body) {
    await editor(page).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(body);
    await unchanged(page, body);
  }
  async function unchanged(page, body) {
    const same = await editor(page).evaluate((node, first) =>
      node === first.node && node.cmTile.root.view === first.view, firstEditor.get(page));
    assert.equal(same, true, 'The mounted editor was replaced');
    assert.equal(await current(page), body);
  }
  async function focus(page, body, absent = []) {
    const settled = ['getNotesFn', 'pageHeadFn'].map(name =>
      page.waitForResponse(r => handler(r.url()) === name).then(async response => {
        await response.finished();
        await response.body();
      }));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await Promise.all(settled);
    for (const [group] of cases) {
      await page.getByText(notice(group), { exact: false }).first().waitFor({ state: absent.includes(group) ? 'visible' : 'hidden' });
    }
    await painted(page);
    await unchanged(page, body);
  }
  // The caller can hold a marker offline across browser, API and worker
  // checks. Only undo changes made by this browser session.
  const disconnected = new Set();
  async function outage(name, offline) {
    assert.equal(disconnected.has(name), !offline);
    await changeMarker(name, offline);
    if (offline) disconnected.add(name);
    else disconnected.delete(name);
  }
  const restore = async () => { for (const name of disconnected) await outage(name, false); };
  try {
    const destination = async (page, slug, enabled) => {
      const [path, command] = slug.startsWith('topics/') ? ['Wiki/' + slug, 'lor-topic']
        : slug.startsWith('days/') || slug.startsWith('weeks/') ? ['Journal/' + slug, 'lor-journal']
        : ['Wiki/authored/' + slug, 'lor-topic'];
      const text = await page.locator('body').innerText();
      assert.equal(text.includes(path + '.md'), enabled, 'verified destination for ' + slug);
      assert.equal(text.includes(command + ' review ' + slug), enabled, 'local file command for ' + slug);
    };
    // The fixture has a reciprocal link between each publisher and the ordinary page.
    // An unavailable page must disappear from both directions and from missing targets.
    const connections = async (page, slugs, missing = []) => {
      const panel = page.locator('section.panel').filter({ has: page.getByText('Connections', { exact: true }) });
      await panel.waitFor({ state: 'attached' });
      for (const name of ['Links here', 'Links to']) {
        const section = panel.locator('section').filter({ has: page.locator('h4').filter({ hasText: name }) });
        assert.equal(await section.count(), 1);
        const actual = await section.locator('a').evaluateAll(links =>
          links.map(link => new URL(link.href).searchParams.get('slug')).sort());
        assert.deepEqual(actual, [...slugs].sort(), name);
        assert.equal(await section.locator('h4 span').textContent(), String(slugs.length));
      }
      const unwritten = panel.locator('section').filter({ has: page.getByText('Not written yet', { exact: true }) });
      assert.equal(await unwritten.count(), Number(missing.length > 0));
      assert.deepEqual(await unwritten.locator('li').allTextContents(), missing);
    };
    const controlLinks = ` [[${topic}]] and [[${journal}]] and [[notes/unwritten]]`;
    const publishedLinks = ` [[${ordinary}]] and [[notes/unwritten]]`;
    if (mode === 'subjects') {
      assert(['settled', 'warm', 'cold'].includes(visit));
      const online = !missing.includes('topic');
      for (const { route, title, action, slug, phrase, waiting } of surfaces) {
        const page = await create();
        const response = await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
        assert.equal(response?.status(), 200);
        await page.getByText(title, { exact: true }).first().waitFor();
        const link = page.getByRole('link', { name: action, exact: true });
        if (online) await link.waitFor();
        else if (action === 'Open in Notes') await page.getByText('Notes unavailable', { exact: true }).waitFor();
        await settle(page);
        const rendered = await page.locator('body').innerText();
        assert.equal(await link.count(), Number(online));
        if (waiting) assert(rendered.includes(waiting));
        if (online) {
          assert.equal(new URL(await link.getAttribute('href'), origin).searchParams.get('slug'), slug);
          assert(rendered.includes(phrase), 'missing text on ' + route.split('?')[0]);
        } else {
          assert(!rendered.includes(slug) && !rendered.includes(phrase));
          assert(!await page.locator('a').evaluateAll((links, name) =>
            links.some(a => new URL(a.href).searchParams.get('slug') === name), slug));
        }
        await saveShot(page, 'subject-' + visit + '-' + slug.replaceAll('/', '-'));
        await page.close();
        checks.push({ slug, online });
      }
      assert.deepEqual(failures, []);
      return checks;
    }
    if (mode === 'retain-latest') {
      for (const [group, slug] of [['topic', topic], ['journal', journal]]) {
        const page = await create();
        const posts = [];
        page.on('requestfinished', req => {
          if (handler(req.url()) === 'savePageFn') posts.push(Math.round(req.timing().responseEnd));
        });
        await mounted(page, slug);
        await destination(page, slug, true);
        const head = await read(slug);
        const before = await pageVersions(slug);
        assert.equal(before[0].version, head.version);
        assert.equal(before[0].body, head.body);
        const original = head.body.replace(/\r\n?/g, '\n');
        const latest = original + '\nLatest offline decision ☁';
        await settle(page);
        await outage(group, true);
        try {
          for (const text of [original + '\nSuperseded offline idea', latest]) {
            const response = page.waitForResponse(res => handler(res.url()) === 'savePageFn');
            await edit(page, text);
            await (await response).finished();
            await refused(page);
            await settle(page);
            await unchanged(page, text);
          }
          assert.equal(posts.length, 2);
          assert.deepEqual(await pageVersions(slug), before);
          await saveShot(page, 'latest-' + group + '-retained');
        } finally { await outage(group, false); }
        await retry(page);
        await saved(page);
        await settle(page);
        await unchanged(page, latest);
        const result = await read(slug);
        assert.equal(result.body, latest);
        assert.equal(result.version, head.version + 1);
        const retried = await pageVersions(slug);
        const retryAmended = savedHistory(before, retried, result);
        assert.equal(posts.length, 3);
        const next = latest + '\nBack online';
        const response = page.waitForResponse(res => handler(res.url()) === 'savePageFn');
        await edit(page, next);
        await (await response).finished();
        await saved(page);
        await settle(page);
        await unchanged(page, next);
        const healthy = await read(slug);
        assert.equal(healthy.version, result.version + 1);
        assert.equal(healthy.body, next);
        const nextAmended = savedHistory(retried, await pageVersions(slug), healthy);
        assert.equal(posts.length, 4);
        await saveShot(page, 'latest-' + group + '-saved');
        await page.close();
        checks.push({ group, slug, version: healthy.version, lastDraft: true, retryAmended, nextAmended, saveHttpMs: posts });
      }
      assert.deepEqual(failures, []);
      return checks;
    }
    if (mode === 'ownership') {
      for (const { slug, path, command } of surfaces) {
        const page = await create();
        await mounted(page, slug);
        const text = await page.locator('body').innerText();
        assert.equal(text.includes('Markdown original:'), path !== null);
        if (path !== null) {
          assert(text.includes(path));
          assert(text.includes(command + ' review ' + slug));
        }
        const versions = await history(slug);
        await page.getByRole('button', { name: /^History \(/ }).click();
        const links = page.getByRole('link', { name: /^Version \d+$/ });
        await links.first().waitFor();
        assert.deepEqual((await links.allTextContents()).map(t => Number(t.split(' ')[1])), versions);
        await page.getByRole('link', { name: 'Version ' + versions.at(-1), exact: true }).click();
        await page.getByText('You are looking at an old version.', { exact: true }).waitFor();
        assert.equal(await editor(page).count(), 0);
        await page.getByRole('link', { name: 'Version ' + versions[0], exact: true }).click();
        await editor(page).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('version'), null);
        assert.equal(new URL(page.url()).searchParams.get('history'), 'true');
        assert.equal(await current(page), (await read(slug)).body.replace(/\r\n?/g, '\n'));
        await saveShot(page, 'ownership-' + slug.replaceAll('/', '-'));
        await settle(page);
        await page.close();
        checks.push({ slug, versions, fileDestination: path, oldVersionReadOnly: true });
      }
      assert.deepEqual(failures, []);
      return checks;
    }
    if (mode === 'cold') {
      for (const [group, slug] of cases) {
        const page = await create();
        if (missing.includes(group)) {
          await go(page, slug);
          await page.getByText(notice(group), { exact: false }).first().waitFor();
          await painted(page);
          assert.equal(await editor(page).count(), 0);
          assert.equal(await page.locator('a[href*="version="]').count(), 0);
          assert(!(await page.locator('body').innerText()).includes('Could not find '));
          await destination(page, slug, false);
          await nav(page, 'Graph');
          await page.getByText('Nothing selected', { exact: true }).waitFor();
          await page.locator('svg g[data-slug="' + ordinary + '"]').waitFor();
          assert.equal(await page.locator('svg g[data-slug="' + slug + '"]').count(), 0);
        } else {
          await mounted(page, slug);
          await destination(page, slug, true);
          const body = 'Cold restart edits ' + group + ' ☁' + publishedLinks;
          await edit(page, body);
          await saved(page);
          assert.equal((await read(slug)).body, body);
        }
        await settle(page);
        await page.close();
      }
      const page = await create(390);
      await mounted(page, ordinary);
      const connected = cases.filter(([name]) => !missing.includes(name)).map(([, slug]) => slug);
      await connections(page, connected, ['notes/unwritten']);
      const body = 'Ordinary cold SQL edit ' + missing.join(' ') + controlLinks;
      await edit(page, body);
      await saved(page);
      assert.equal((await read(ordinary)).body, body);
      await settle(page);
      await page.close();
      assert.deepEqual(failures, []);
      return { missing, ordinaryEditable: true, connected };
    }
    if (mode === 'conflict') {
      const page = await create();
      await mounted(page, topic);
      await destination(page, topic, true);
      assert((await current(page)).includes('Published from a text editor'));
      const published = (await read(topic)).body;
      const prior = await history(topic);
      const draft = 'In the browser: keep this paragraph. ☁';
      await fileConflict('write', published);
      await edit(page, draft);
      await refused(page);
      await unchanged(page, draft);
      const warning = await page.getByText(/^Not saved\./).first().innerText();
      assert(warning.includes('lor-topic review ' + topic));
      assert(!warning.includes('lor-journal'));
      assert.equal((await read(topic)).body, published);
      assert.deepEqual(await history(topic), prior);
      await saveShot(page, 'web-and-file');
      // The fixture author keeps both drafts outside the checkout and chooses the published version.
      await fileConflict('keep', published, await current(page));
      await settle(page);
      await page.close();
      assert.deepEqual(failures, []);
      return { webDraftPreserved: true, diskDraftPreserved: true, version: prior[0] };
    }
    for (const [group, slug] of cases) {
      const other = group === 'journal' ? 'topic' : 'journal';
      const page = await create();
      await mounted(page, slug);
      await destination(page, slug, true);
      await connections(page, [ordinary], ['notes/unwritten']);
      const before = await history(slug);
      const body = 'Keep both lines for ' + group + ' ☁\n\nEven when offline  café e\u0301!' + publishedLinks;
      await outage(group, true);
      await edit(page, body);
      await refused(page);
      await unchanged(page, body);
      await destination(page, slug, false);
      assert.equal(await page.locator('a[href*="version="]').count(), 0);
      await focus(page, body, [group]);
      await connections(page, []);
      assert(!(await page.locator('a[href*="version="]').count()));
      assert(!(await page.locator('body').innerText()).includes('Could not find '));
      await destination(page, slug, false);
      await saveShot(page, group + '-retained');
      await outage(other, true);
      await focus(page, body, ['topic', 'journal']);
      await connections(page, []);
      await saveShot(page, group + '-double');
      const saving = page.waitForResponse(r => handler(r.url()) === 'savePageFn');
      await nav(page, 'Graph');
      await (await saving).finished();
      await refused(page);
      assert.equal(new URL(page.url()).searchParams.get('slug'), slug);
      assert(!new URL(page.url()).searchParams.has('view'));
      await unchanged(page, body);
      await outage(other, false);
      await focus(page, body, [group]);
      await connections(page, []);
      await outage(group, false);
      await focus(page, body, []);
      await connections(page, [ordinary], ['notes/unwritten']);
      await destination(page, slug, true);
      assert.deepEqual(await history(slug), before);
      await retry(page);
      await saved(page);
      assert.equal((await read(slug)).body, body);
      const after = await history(slug);
      assert.equal(after[0], before[0] + 1);
      checks.push({ group, retained: true, connectionsRestored: true, doubleOutage: true, blockedNav: true, before, after });
      await settle(page);
      await page.close();
    }
    for (const [group, slug, healthy] of cases) {
      await outage(group, true);
      const page = await create(390);
      await mounted(page, healthy);
      const body = 'A working page beside an outage, ' + group + ' ☁' + publishedLinks;
      await edit(page, body);
      await saved(page);
      assert.equal((await read(healthy)).body, body);
      await settle(page);
      await go(page, slug);
      await page.getByText(notice(group), { exact: false }).first().waitFor();
      await painted(page);
      assert.equal(await editor(page).count(), 0);
      assert.equal(await page.locator('a[href*="version="]').count(), 0);
      await nav(page, 'Graph');
      await page.waitForURL(u => u.searchParams.get('view') === 'graph');
      await painted(page);
      // Navigation keeps the selection in the URL even when the node is omitted.
      await page.getByText('Nothing selected', { exact: true }).waitFor();
      await page.locator('svg g[data-slug="' + healthy + '"]').waitFor();
      await page.locator('svg g[data-slug="' + ordinary + '"]').waitFor();
      assert.equal(await page.locator('svg g[data-slug="' + slug + '"],aside a[href*="version="]').count(), 0);
      await nav(page, 'Pages');
      await page.waitForURL(u => !u.searchParams.has('view'));
      await painted(page);
      assert.equal(await editor(page).count(), 0);
      await go(page, slug, '&version=1');
      await page.getByText(notice(group), { exact: false }).first().waitFor();
      assert.equal(await editor(page).count(), 0);
      const text = await page.locator('body').innerText();
      assert(!text.includes('Could not find ') && !text.includes('Keep both lines for'));
      await settle(page);
      await page.close();
      await restore();
      checks.push({ group, unaffectedEdit: true, omitted: true });
    }
    for (const [group] of cases) await outage(group, true);
    {
      const page = await create(390);
      await mounted(page, ordinary);
      await connections(page, [], ['notes/unwritten']);
      const body = 'Ordinary SQL note with both repositories disconnected ☁' + controlLinks;
      await edit(page, body);
      await saved(page);
      assert.equal((await read(ordinary)).body, body);
      await settle(page);
      await connections(page, [], ['notes/unwritten']);
      await saveShot(page, 'ordinary-double');
      await nav(page, 'Graph');
      await page.waitForURL(u => u.searchParams.get('view') === 'graph');
      await painted(page);
      await page.locator('svg g[data-slug="' + ordinary + '"]').waitFor();
      await page.locator('svg g[data-slug="' + brief + '"]').waitFor();
      assert.equal(await page.locator('svg g[data-slug^="topics/"],svg g[data-slug^="days/"],svg g[data-slug^="weeks/"],svg g[data-slug="' + topic + '"]').count(), 0);
      await settle(page);
      await page.close();
      checks.push({ ordinary: true, doubleOutage: true });
    }
    await restore();
    for (const [group, slug] of cases) {
      for (const recoverBy of ['retry', 'focus']) for (const scenario of ['unchanged', 'undo', 'continue']) {
        console.log('Lost reply', group, recoverBy, scenario);
        const page = await create();
        await mounted(page, slug);
        const before = await history(slug);
        const original = await current(page);
        const accepted = Promise.withResolvers();
        const hold = Promise.withResolvers();
        const calls = [];
        await page.route('**/_serverFn/**', async route => {
          const req = route.request();
          if (handler(req.url()) !== 'savePageFn') return route.fallback();
          calls.push(req.postData());
          if (calls.length > 1) return route.fallback();
          try {
            const response = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
            assert.equal(response.status(), 200);
            await response.body();
            accepted.resolve(true);
            await hold.promise;
          } catch (error) { accepted.reject(error); }
          return route.abort('failed');
        });
        const body = 'Accepted first, no reply for ' + group + ' ' + scenario + ' ☁' + publishedLinks;
        const finalBody = scenario === 'unchanged' ? body : scenario === 'undo' ? original : 'Newer typing ' + body;
        try {
          await edit(page, body);
          let deadline;
          try {
            await Promise.race([accepted.promise, new Promise((_, reject) => {
              deadline = setTimeout(() => reject(Error('The real save never arrived')), 20_000);
            })]);
          } finally { clearTimeout(deadline); }
          assert.equal((await read(slug)).body, body);
          assert.equal((await history(slug))[0], before[0] + 1);
          if (scenario === 'undo') {
            await page.keyboard.press('Control+z');
            await unchanged(page, original);
          } else if (scenario === 'continue') await edit(page, finalBody);
        } finally { hold.resolve(true); }
        await refused(page);
        assert.equal(calls.length, 1);
        if (recoverBy === 'focus') {
          // Focus can settle a lost reply if the server already has the submitted bytes.
          await focus(page, finalBody);
        } else {
          await retry(page);
        }
        await saved(page);
        const first = recoverBy === 'retry' ? 2 : 1;
        if (recoverBy === 'retry') assert.equal(calls[0], calls[1]);
        assert.match(calls[0], /operationId/);
        assert.equal(calls.length, first + Number(scenario !== 'unchanged'));
        if (scenario !== 'unchanged') assert.notEqual(calls[0], calls.at(-1));
        const after = await history(slug);
        assert.equal(after[0], before[0] + (scenario === 'unchanged' ? 1 : 2));
        assert.equal((await read(slug)).body, finalBody);
        checks.push({ group, recoverBy, scenario, posts: calls.length, before, after });
        await settle(page);
        await page.close();
      }
    }
    assert.deepEqual(failures, []);
    return checks;
  } finally {
    try { await browser.close(); } finally { await restore(); }
  }
}
