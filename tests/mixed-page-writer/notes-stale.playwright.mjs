// Explicit fixture only. This runner never starts a service, seeds a database,
// uses a shared browser, or permits a request beyond the loopback fixture.
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const root = process.env.LOR_MIXED_UI_ROOT ?? '';
assert(root.startsWith('/tmp/lor-mixed-ui-') && path.isAbsolute(root) && path.normalize(root) === root, 'explicit fixture root required');
assert.equal(process.env.LOR_ENV_FILE, '/dev/null');
assert.equal(process.env.LOR_NO_JOBS, '1');
assert.equal(process.env.LOR_TEST_SKIP_BOOT, '1');
const fixture = JSON.parse(await readFile(path.join(root, 'fixture.json'), 'utf8'));
assert.equal(fixture.url, process.env.LOR_TOPIC_SOURCE_URL);
assert.equal(fixture.url, process.env.DATABASE_URL);
assert.equal(fixture.url, process.env.LOR_TEST_DATABASE_URL);
const database = new URL(fixture.url);
assert(database.pathname.endsWith('_test') && database.searchParams.get('host') === process.env.PGHOST, 'explicit synthetic socket database only');
assert.equal(process.env.LOR_AGENT_TOKEN, 'fictional-rrlc-token');
const modulePath = process.env.LOR_PLAYWRIGHT_MODULE;
assert(modulePath && path.isAbsolute(modulePath), 'set LOR_PLAYWRIGHT_MODULE to the installed Playwright module');
const loaded = await import(pathToFileURL(modulePath).href);
const chromium = loaded.chromium ?? loaded.default?.chromium;
assert(chromium, 'expected a Playwright module exporting chromium');
const browser = await chromium.launch({ headless: true });
try {
  for (const slug of ['notes/control', fixture.topicSlug, fixture.daySlug]) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const repository = slug === fixture.topicSlug ? 'topic' : slug === fixture.daySlug ? 'journal' : null;
    let offline = false;
    try {
      await context.exposeBinding('setTrialOutage', async (_, unavailable) => {
        assert(repository && typeof unavailable === 'boolean' && unavailable !== offline, 'only the selected fictional repository can disconnect');
        const onlinePath = path.join(root, repository), offlinePath = onlinePath + '-offline';
        await rename(unavailable ? onlinePath : offlinePath, unavailable ? offlinePath : onlinePath);
        offline = unavailable;
      });
      await context.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:3985' ? route.continue() : route.abort());
      const page = await context.newPage();
      await page.goto('http://127.0.0.1:3985/notes?slug=' + encodeURIComponent(slug));
      await page.locator('.cm-content').waitFor();
      console.log(JSON.stringify(await page.evaluate(async slug => {
        const { runNotesStaleTrial } = await import('/tests/mixed-page-writer/notes-stale.browser.mjs');
        return runNotesStaleTrial(slug);
      }, slug)));
    } finally {
      try { if (offline) await rename(path.join(root, repository + '-offline'), path.join(root, repository)); }
      finally { await context.close(); }
    }
  }
} finally { await browser.close(); }
