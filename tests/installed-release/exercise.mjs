import { createInterface } from 'node:readline';
// Called only by the disposable release script. Keep every connection on its own Unix socket.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, symlink, rename, realpath, stat, writeFile, readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import postgres from 'postgres';

const [root, playwright] = process.argv.slice(2);
const { env } = process;
assert.match(root, /^\/.*\/lor-two-histories\.[0-9A-Za-z]{8}$/);
assert.equal(root, await realpath(root));
assert.equal((await stat(root)).mode & 0o777, 0o700);
assert.equal((await stat(root)).uid, process.getuid());
assert.equal(env.PGHOST, root + '/socket');
assert.equal(env.PGPORT, '5432');
assert.equal(env.LOR_ENV_FILE, '/dev/null');
assert.equal(env.LOR_NO_JOBS, '1');
assert.equal(env.HOME, root + '/home');
assert.equal(env.DATABASE_URL, 'postgres:///wiki_release_source_test?host=' + env.PGHOST);
assert.equal(env.LOR_TEST_DATABASE_URL, env.DATABASE_URL);
const { localDatabase, checkConnection, archiveGit: git } = await import('../../scripts/page-archive.ts');
const { DATED_CONFIRMATION } = await import('../../scripts/dated-writer.ts');
const { InstalledTopicWriter: Topic, TOPIC_CONFIRMATION } = await import('../../scripts/installed-topic-writer.ts');

const app = process.cwd();
const today = new Date().toISOString().slice(0, 10);
const thursday = new Date(today + 'T00:00:00Z');
thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
const weekNumber = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
const topic = 'topics/airship', nested = 'topics/maps/harbor', day = 'days/' + today,
  week = `weeks/${thursday.getUTCFullYear()}-w${String(weekNumber).padStart(2, '0')}`, brief = 'briefs/' + today;
const groups = ['topic', 'journal'];
const source = env.DATABASE_URL;
const repository = root + '/vault';
const sourcePool = () => postgres({ ...localDatabase(source), max: 1, onnotice() {} });
let db = sourcePool();
const evidence = {};
async function measure(label, test) {
  const start = performance.now();
  const result = await test();
  const elapsed = Math.round(performance.now() - start);
  evidence[label] = { ms: elapsed, result };
  console.log(label + ' passed in ' + elapsed + ' ms');
  return result;
}
async function guard() {
  const identity = execFileSync('psql', ['-XwqAt', '-U', 'fixture_admin', '-d', 'wiki_release_source_test', '-c',
    "select current_setting('data_directory') where current_setting('listen_addresses')='' and inet_server_addr() is null"], { encoding: 'utf8' }).trim();
  assert.equal(identity, root + '/data');
  await db.begin(tx => checkConnection(tx, localDatabase(source)));
  const [self] = await db`SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls) AS ordinary
    FROM pg_roles WHERE rolname = current_user`;
  assert.equal(self.ordinary, true);
}
const controlBody = `See [[${topic}]] and [[${day}]] and [[notes/unwritten]].`;
async function seed() {
  // Include sparse versions, a second-level topic, an unrelated brief and a non-empty index.
  const entries = [topic, nested, day, week, 'notes/control', brief];
  const bodies = ['A fictional flight\r\n[[notes/control]] and [[notes/unwritten]]', 'Harbor ☁\r\n'.repeat(14000),
    'December log. [[notes/control]] and [[notes/unwritten]]', 'Earlier week', controlBody, 'Fictional forecast'];
  await db.begin(async tx => {
    for (const [i, slug] of entries.entries()) {
      const id = randomUUID(), body = bodies[i];
      await tx`INSERT INTO public.page (id,slug,title,body,head_version,created_at,updated_at)
        VALUES (${id}, ${slug}, ${slug}, ${body}, 4, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
      for (const version of [1, 4]) await tx`INSERT INTO public.page_version
        (page_id,version,title,body,via,source_ref,note,created_at) VALUES
        (${id},${version},${version === 4 ? slug : 'Former title'},${version === 4 ? body : 'Early ✓\r\n'},
         'agent','fictional release','', '2026-01-02T04:05:06.654321Z')`;
    }
  });
  await mkdir(repository);
  await git(null, ['init', '--template=', '--initial-branch=author', repository]);
  await mkdir(repository + '/.git/info', { recursive: true });
  await writeFile(repository + '/.git/info/exclude', '# Artist\n*.private\n/Journal/days/\n/Journal/weeks/\n/Wiki/topics/\n');
  await writeFile(repository + '/sketch.md', 'This edit was already staged.\n');
  await git(repository + '/.git', ['--work-tree=' + repository, 'add', 'sketch.md'], undefined, repository);
  await writeFile(repository + '/sketch.md', 'Leave these bytes alone.\n');
  return { entries: entries.length };
}
const index = () => readFile(repository + '/.git/index');

const at = (name, cwd = root) => cwd + '/' + name;
const target = kind => 'postgres:///wiki_release_' + kind + '_test?host=' + env.PGHOST;
function run(file, args, { options = {}, cwd = app, refused = false, input = undefined } = {}) {
  const result = spawnSync(file, args, {
    cwd, env: { ...env, ...options }, input, encoding: 'utf8', timeout: 45_000, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  if (refused) assert.equal(result.status, 1, 'expected an operator refusal');
  else assert.equal(result.status, 0, result.stderr.slice(-375));
  return result.stdout;
}
function operate(group, command, flags = {}, refused = false, url = source, repo = repository) {
  const isTopic = group === 'topic';
  const args = ['--import', 'tsx', 'scripts/' + (isTopic ? 'topic' : 'dated') + '-pages.ts', command,
    '--repository', repo, '--prefix', isTopic ? 'Wiki' : 'Journal'];
  if (isTopic || command !== 'mark') args.push('--database-url', url);
  if (!isTopic && command !== 'mark') args.push('--adapter', at('scripts/dated-files.ts', app));
  const result = run(process.execPath, [...args, ...Object.entries(flags).flatMap(([k, v]) => ['--' + k, String(v)])], { refused });
  return result && JSON.parse(result);
}
function settings(url = source, repo = repository, mode = 'git') {
  const dated = { DATABASE_URL: url, LOR_DATED_MODE: 'git', LOR_DATED_REPOSITORY: repo, LOR_DATED_PREFIX: 'Journal' };
  return mode === 'dated' ? dated : { ...dated, LOR_TOPIC_MODE: mode, LOR_TOPIC_REPOSITORY: repo, LOR_TOPIC_PREFIX: 'Wiki' };
}
async function environment(name, config) {
  const file = at(name + '.env');
  await writeFile(file, Object.entries(config).map(([k, v]) => k + '=' + v).join('\n') + '\n', { flag: 'wx' });
  // Both commands must actually receive the file. Avoid shadowing DATABASE_URL.
  return { LOR_ENV_FILE: file, DATABASE_URL: undefined, LOR_TEST_DATABASE_URL: undefined };
}
async function scheduled(options, kind) {
  const out = at('.local/share/life-on-rails/backup', env.HOME);
  const list = () => readdir(out).catch(err => { if (err.code !== 'ENOENT') throw err; return []; });
  const before = await list();
  const message = run('bash', [at('scripts/backup-postgres.sh', app)], { options, cwd: root });
  assert.equal(message.trim(), 'backup ok: ' + kind + ' set');
  const added = (await list()).filter(n => !before.includes(n));
  assert.equal(added.length, 1);
  await stat(at(added[0] + '/COMPLETE.json', out));
  return at(added[0], out);
}
async function install(group, confirmation, wanted) {
  operate(group, 'mark', { confirmation });
  const { members, pin } = operate(group, 'inspect');
  assert.deepEqual(members.map(m => m.slug), wanted);
  const inventory = at(group + '.json');
  await writeFile(inventory, JSON.stringify(members), { flag: 'wx' });
  if (group === 'topic') {
    const partial = at('partial.json');
    await writeFile(partial, JSON.stringify(members.slice(0, 1)), { flag: 'wx' });
    operate(group, 'activate', { inventory: partial, pin, confirmation }, true);
    assert.equal(operate(group, 'inspect').pin, pin);
  }
  const state = operate(group, 'activate', { inventory, pin, confirmation });
  assert.equal(state.active, true);
  assert.equal(state.projected, state.baseline);
  return { members: members.length, subsetRefused: group === 'topic' };
}
const dated = () => install('journal', DATED_CONFIRMATION, [day, week]);
const topics = () => install('topic', TOPIC_CONFIRMATION, [topic, nested]);

const origin = 'http://127.0.0.1:3987';
const credentials = { authorization: 'Bearer ' + env.LOR_AGENT_TOKEN };
async function read(slug) {
  const response = await fetch(origin + '/api/v1/pages/' + slug, { headers: credentials, redirect: 'error' });
  assert.equal(response.status, 200, 'page ' + slug);
  return response.json();
}
async function pageVersions(slug) {
  const rows = await db`SELECT to_jsonb(v) AS entry FROM page_version v JOIN page p ON v.page_id = p.id
    WHERE p.slug = ${slug} ORDER BY v.version DESC`;
  return rows.map(r => r.entry);
}
async function history(slug) {
  const result = await db`SELECT version FROM page_version JOIN page ON page_id = page.id
    WHERE slug = ${slug} ORDER BY version DESC`;
  return result.map(r => r.version);
}
async function serving(name, options, exercise) {
  const child = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: app, env: { ...env, ...options },
    stdio: ['ignore', 'pipe', 'pipe'] });
  const done = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  const lines = [];
  child.stdout.on('data', buf => lines.push(buf));
  child.stderr.on('data', buf => lines.push(buf));
  const listeners = async () => {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith('{')) continue;
      const data = JSON.parse(line);
      if (data.msg === 'listening' && data.hostname === '127.0.0.1' && data.port === 3987) return;
    }
    throw Error('Server stopped before binding');
  };
  let timer;
  try {
    await Promise.race([listeners(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Startup deadline')), 20_000);
    })]);
    clearTimeout(timer);
    // A production app binds after loading its bundle and awaits boot before that log message.
    const result = await exercise();
    assert.equal(child.exitCode, null);
    return result;
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill('SIGTERM');
    const status = await done;
    await writeFile(at('evidence/' + name + '.log'), Buffer.concat(lines), { flag: 'wx' });
    assert.equal(status.code, 0, 'unhealthy app process');
  }
}
const image = (page, name) => page.screenshot({ path: at('evidence/' + name + '.png') });
async function controls() {
  const slugs = [topic, nested, day, week, 'notes/control', brief];
  for (const slug of slugs) {
    const [row] = await db`SELECT body,head_version FROM page WHERE slug = ${slug}`;
    const head = await read(slug);
    assert.equal(head.body, row.body);
    const cli = run(process.execPath, ['cli/lor.mjs', 'page', 'read', slug]);
    assert.equal(head.version, row.head_version);
    const result = JSON.parse(cli);
    assert.equal(result.version, row.head_version);
    assert.equal(result.body, row.body);
  }
  return { api: slugs.length, cli: slugs.length };
}

const markers = new Map();
async function outage(which, disconnected) {
  assert(groups.includes(which));
  const from = repository + '/.git/lor-' + (which === 'journal' ? 'dated' : 'topic') + '-writer.json';
  const to = at(which + '.offline');
  if (disconnected) {
    assert(!markers.has(which));
    const original = await readFile(from);
    await rename(from, to);
    markers.set(which, original);
  } else if (markers.has(which)) {
    assert.deepEqual(await readFile(to), markers.get(which));
    await assert.rejects(stat(from), { code: 'ENOENT' });
    await rename(to, from);
    markers.delete(which);
  }
}
async function fileConflict(step, published, draft) {
  const file = fileFor(topic);
  const other = 'Another disk draft that must survive.\r\n';
  if (step === 'write') {
    assert.equal(await readFile(file, 'utf8'), published);
    await writeFile(file, other);
    return;
  }
  assert.equal(await readFile(file, 'utf8'), other);
  for (const [label, content] of [['browser', draft], ['disk', other]]) {
    const copy = at('evidence/' + label + '.md');
    await writeFile(copy, content, { flag: 'wx' });
    assert.equal(await readFile(copy, 'utf8'), content);
  }
  assert.equal(await readFile(file, 'utf8'), other);
  await writeFile(file, published);
}
async function browserTrial(mode = 'both', missing = [], extra = {}) {
  const { browserChecks } = await import('./browser.mjs');
  const before = new Map(markers);
  const result = await browserChecks({ app, origin, playwright, executablePath: '/usr/bin/google-chrome',
    outage, read, history, pageVersions, saveShot: image, mode, missing, fileConflict, journal: day, brief, ...extra });
  assert.deepEqual(markers, before, 'Browser changed an enclosing outage');
  return result;
}

const bin = env.HOME + '/.local/bin';
const fileSettings = env.HOME + '/.config/life-on-rails/env';
async function installHelpers() {
  await mkdir(bin, { recursive: true });
  await mkdir(env.HOME + '/.config/life-on-rails', { recursive: true });
  for (const group of groups) await symlink(at('scripts/lor-' + group + '.mjs', app), at('lor-' + group, bin));
}
async function switchSettings(options) {
  await writeFile(fileSettings + '.next', await readFile(options.LOR_ENV_FILE), { flag: 'wx' });
  await rename(fileSettings + '.next', fileSettings);
  return { ...options, LOR_ENV_FILE: fileSettings };
}
function helper(group, args, refused = false) {
  assert(groups.includes(group));
  // Exercise installed commands from a different directory with just the normal home and path.
  const result = spawnSync('lor-' + group, args, { cwd: env.HOME,
    env: { HOME: env.HOME, PATH: bin + ':' + env.PATH },
    timeout: 30_000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
  if (result.error) throw result.error;
  assert.equal(result.status, refused ? 1 : 0, result.stderr.slice(0, 180));
  return result.stdout;
}
const fileFor = (slug, repo = repository) => repo + (slug.startsWith('topics/') ? '/Wiki/'
  : slug.startsWith('days/') || slug.startsWith('weeks/') ? '/Journal/' : '/Wiki/authored/') + slug + '.md';
const localBody = 'Published from a text editor ☀\r\n[[notes/control]] without a final newline';
let acknowledgement;
async function diskEdit() {
  assert(helper('topic', ['status']).includes(nested));
  assert(helper('journal', ['status']).includes(day));
  const [base] = await history(topic);
  helper('topic', ['claim', topic, '--base', String(base), '--session', 'fictional-claim']);
  await writeFile(fileFor(topic), localBody);
  const review = helper('topic', ['review', topic]);
  const command = review.split('\n').find(l => l.startsWith("'lor-topic' import "));
  assert(command && review.includes('Published from a text editor'));
  // Extract fields from the fixture's single command. Never evaluate console or Markdown text.
  const args = command.split(' ').slice(1);
  assert.deepEqual(args.filter((_, i) => i <= 2 || !(i % 2)), ['import', topic, '--base', '--digest', '--installation', '--ack']);
  assert.equal(Number(args[3]), base);
  assert.match(args[5], /^[a-f0-9]{64}$/);
  assert.match(args[7], /^[a-f0-9-]{36}$/);
  assert.match(args[9], /^[a-f0-9]{64}$/);
  assert.equal(args.length, 10);
  acknowledgement = args;
  // The reply is deliberately discarded. The second process receives the same command.
  helper('topic', args);
  assert.match(helper('topic', args), /already-published/);
  const [row] = await db`SELECT head_version, body FROM page WHERE slug = ${topic}`;
  assert.equal(row.body, localBody);
  assert.equal(row.head_version, base + 1);
  assert.equal(await readFile(fileFor(topic), 'utf8'), localBody);
  return { version: row.head_version, sameReceipt: true };
}

async function occupied() {
  const { createServer } = await import('node:net');
  const listener = createServer(sock => sock.destroy());
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen({ host: '127.0.0.1', port: 3987 }, () => resolve(true));
  });
  try {
    const child = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const messages = [], errors = [];
    child.stdout.on('data', chunk => messages.push(chunk));
    child.stderr.on('data', chunk => errors.push(chunk));
    const done = new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
    const deadline = setTimeout(() => child.kill('SIGKILL'), 7_000);
    const { code, signal } = await done;
    clearTimeout(deadline);
    const reported = Buffer.concat(messages).toString().includes('"msg":"listening"');
    const refused = Buffer.concat(errors).toString().includes('EADDRINUSE');
    console.log({ code, signal, reported, refused });
    assert.equal(reported, false);
    assert.equal(signal, null);
    assert.notEqual(code, 0);
    assert(refused);
    return { rejectedBusyPort: true };
  } finally {
    await new Promise(resolve => listener.close(resolve));
  }
}

async function optionalPort() {
  const { createServer } = await import('node:net');
  const listener = createServer(socket => socket.destroy());
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen({ host: '127.0.0.1', port: 3988 }, () => resolve(true));
  });
  try {
    await serving('busy-secondary', { LOR_OWNER_LOGIN: 'synthetic', LOR_TRMNL_BIND: '127.0.0.1', LOR_TRMNL_PORT: '3988' },
      async () => assert.equal((await read('notes/control')).body, controlBody));
    const log = await readFile(at('evidence/busy-secondary.log'), 'utf8');
    for (const name of ['owner', 'trmnl']) assert(log.includes(name + ' listener not started'));
    assert(!log.includes('listening (owner only)') && !log.includes('listening (trmnl)'));
    return { primaryAvailable: true, unavailableListeners: 2 };
  } finally {
    await new Promise(resolve => listener.close(resolve));
  }
}

// Deliberately exercise the operator commands in separate processes after losing the source.
const destinations = {
  source: repository, before: at('pre-adoption'), restored: at('restored'), reversed: at('reversed'),
  admitted: at('admitted'), returned: at('returned'),
  linked: at('linked'), detached: at('detached'), earlier: at('earlier'), later: at('later'),
};
const names = Object.keys(destinations);
function allowConnections(key, allow) {
  assert(names.includes(key));
  const name = 'wiki_release_' + key + '_test';
  run('psql', ['-Xqw', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
    'ALTER DATABASE ' + name + ' ALLOW_CONNECTIONS ' + (allow ? 'true' : 'false')]);
  if (!allow) {
    const connected = execFileSync('psql', ['-XwqAt', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c',
      "select count(*) from pg_stat_activity where datname='" + name + "' and backend_type='client backend'"], { encoding: 'utf8' });
    assert.equal(connected.trim(), '0');
    const result = spawnSync('psql', ['-Xqw', '-d', name, '-c', 'select 1'], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not currently accepting connections/);
  }
}
async function inventory(key) {
  const conn = postgres({ ...localDatabase(target(key)), max: 1, onnotice() {} });
  try {
    return await conn.begin('isolation level repeatable read read only', async tx => {
      await checkConnection(tx, localDatabase(target(key)));
      await tx`SET LOCAL row_security = off`;
      await tx`SET LOCAL timezone = 'UTC'`;
      const tables = await tx`SELECT schemaname, tablename FROM pg_tables
        WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1, 2`;
      const measures = {};
      for (const { schemaname, tablename } of tables) {
        const name = schemaname + '.' + tablename;
        const projection = name === 'lor_topic_writer.control' ? tx`to_jsonb(r) - 'repository' - 'database_identity'`
          : name === 'lor_dated_writer.control' ? tx`to_jsonb(r) - 'repository'` : tx`to_jsonb(r)`;
        const rows = await tx`SELECT (${projection})::text AS data FROM ${tx(name)} r ORDER BY data`;
        measures[name] = rows.map(r => r.data);
      }
      assert(measures['public.page']?.length >= 6 && measures['public.page_version']?.length >= 12);
      return measures;
    });
  } finally { await conn.end(); }
}
async function checkRestoredGuards(destination) {
  const sql = copyConnection(destination);
  const slugs = destination === 'restored' ? [day, topic]
    : destination === 'admitted' ? [day, topic, 'projects/observatory']
    : ['linked', 'earlier', 'later'].includes(destination) ? [day, topic, 'projects/observatory', 'people/captain', 'projects/lanterns'] : [day];
  try {
    for (const slug of slugs) {
      const expected = { code: '55000', message: 'enrolled ' + (slug === day ? 'page' : 'topic') + ' requires the Git writer' };
      await assert.rejects(sql.begin(async tx => {
        await tx`UPDATE public.page SET body = 'Unpublished' WHERE slug = ${slug}`;
        throw Error('An unregistered page update was accepted');
      }), expected);
      await assert.rejects(sql.begin(async tx => {
        await tx`UPDATE public.page_version SET body = 'Unpublished'
          WHERE page_id = (SELECT id FROM public.page WHERE slug = ${slug})`;
        throw Error('An unregistered history update was accepted');
      }), expected);
    }
    return slugs.length * 2;
  } finally { await sql.end(); }
}
async function recover(set, from, into, whileOffline, capturedRows) {
  assert(names.includes(from) && names.includes(into) && from !== into);
  // Earlier backups can predate additional sends on the source.
  const before = capturedRows ?? await inventory(from);
  const repo = destinations[into];
  const commands = ['scripts/page-backup.mjs'];
  const args = ['--source', set, '--database-url', target(into), '--repository', repo];
  const confirmation = ['--confirmation', 'restore page backup into this empty database and new vault'];
  const offline = at(from + '-unavailable');
  await rename(destinations[from], offline);
  try {
    if (from === 'source') await db.end();
    allowConnections(from, false);
    run(process.execPath, [...commands, 'verify', '--source', set]);
    run(process.execPath, [...commands, 'restore', ...args, ...confirmation]);
    run(process.execPath, [...commands, 'validate', ...args]);
    const blockedWrites = await checkRestoredGuards(into);
    assert.deepEqual(await inventory(into), before);
    assert.equal((await git(repo + '/.git', ['ls-files'])).length, 0);
    const exclude = await readFile(repo + '/.git/info/exclude', 'utf8');
    const { format } = JSON.parse(await readFile(set + '/COMPLETE.json', 'utf8'));
    const expanded = ['lor-page-backup-2', 'lor-page-backup-3'].includes(format);
    for (const rule of ['/Journal/days/', '/Journal/weeks/', ...(into === 'before' ? [] : ['/Wiki/topics/']),
      ...(expanded ? ['/Wiki/authored/'] : [])])
      assert(exclude.split('\n').includes(rule));
    const state = operate('journal', 'files-status', {}, false, target(into), repo);
    assert(state.notes.find(n => n.slug === day));
    if (into !== 'before') {
      const draft = state.notes.find(n => n.slug === week);
      assert.equal(draft?.draft, weekDraft);
      assert.equal(draft.session?.id, 'fictional-week');
      const current = operate('topic', 'files-status', {}, false, target(into), repo);
      assert.equal(current.active, !['reversed', 'returned', 'detached'].includes(into));
      for (const original of displaced) assert(current.recovery.some(file => file.body === original));
    }
    // Retry, reverse and test the next generation before allowing either source back.
    if (whileOffline) await whileOffline();
    return { blockedWrites, tables: Object.keys(before).length, pages: before['public.page'].length,
      versions: before['public.page_version'].length, withoutSource: true, active: ['restored', 'admitted', 'linked', 'earlier', 'later'].includes(into) };
  } finally {
    try {
      allowConnections(from, true);
      if (from === 'source') db = sourcePool();
    } finally { await rename(offline, destinations[from]); }
  }
}
const weekDraft = 'Unpublished week draft.\r\nKeep both lines 雪\r\n';
async function claimWeek() {
  const [version] = await history(week);
  helper('journal', ['claim', week, '--base', String(version), '--session', 'fictional-week']);
  await writeFile(fileFor(week), weekDraft);
  assert.equal((await history(week))[0], version);
}

const afterReverse = 'This newer SQL edit must survive the next restore. 雪';
const laterDay = 'An independent journal save after topic reversal.\r\n';
async function change(slug, body, base, receipt = true) {
  const response = await fetch(origin + '/api/v1/pages/' + slug, {
    headers: { ...credentials, 'content-type': 'application/json' }, method: 'PUT', redirect: 'error',
    body: JSON.stringify({ body, base, ...(receipt ? { operation_id: randomUUID() } : {}), thread: env.LOR_THREAD }),
  });
  assert.equal(response.status, 200, await response.text());
  assert.equal((await read(slug)).body, body);
}
function copyConnection(name) {
  assert(names.includes(name));
  return postgres({ ...localDatabase(target(name)), max: 1, onnotice() {} });
}
async function reverseRestored() {
  const repo = destinations.restored, url = target('restored');
  const active = await switchSettings(await environment('afterRestore', settings(url, repo)));
  let sql = copyConnection('restored');
  try {
    await sql.begin(tx => checkConnection(tx, localDatabase(url)));
    const heads = () => sql`SELECT slug, head_version AS v FROM page WHERE slug IN (${topic},${day}) ORDER BY slug`;
    const [dateVersion, topicVersion] = await heads();
    assert.equal(topicVersion.slug, topic);
    assert.equal(dateVersion.slug, day);
    await serving('restored', active, async () => {
      assert.equal((await read(topic)).body, localBody);
      assert.equal(await readFile(fileFor(week, repo), 'utf8'), weekDraft);
      assert.notEqual((await read(week)).body, weekDraft);
      assert.match(helper('topic', acknowledgement), /already-published/);
      assert.deepEqual(Array.from(await heads()), [dateVersion, topicVersion]);
    });
    const writer = await Topic.open({ databaseUrl: url, repository: repo, prefix: 'Wiki' });
    try {
      operate('topic', 'reverse', {}, false, url, repo);
      await assert.rejects(writer.ensureFresh(), /inactive/);
    } finally { await writer.close(); }
    const off = await switchSettings(await environment('inactive', settings(url, repo, 'off')));
    helper('topic', ['status'], true);
    assert(helper('journal', ['status']).includes(week));
    await serving('reversed', off, async () => {
      const rejected = await fetch(origin + '/api/v1/pages/' + topic, {
        method: 'PUT', headers: { ...credentials, 'content-type': 'application/json' },
        body: JSON.stringify({ body: 'Must not be published', base: topicVersion.v,
          operation_id: randomUUID(), thread: env.LOR_THREAD }), redirect: 'error',
      });
      assert.equal(rejected.status, 409);
      assert.equal((await rejected.json()).error.code, 'operation-id-unsupported');
      assert.equal((await read(topic)).body, localBody);
      await change(topic, afterReverse, topicVersion.v, false);
      await change(day, laterDay, dateVersion.v);
      assert.equal((await read(brief)).body, 'Fictional forecast');
    });
    const [datedAfter, topicAfter] = await heads();
    assert.equal(datedAfter.v, dateVersion.v + 1);
    assert.equal(topicAfter.v, topicVersion.v + 1);
    assert.equal(await readFile(fileFor(topic, repo), 'utf8'), localBody);
    assert.equal(await readFile(fileFor(day, repo), 'utf8'), laterDay);
    assert.equal(await readFile(fileFor(week, repo), 'utf8'), weekDraft);
    const capture = await scheduled(off, 'matched');
    await sql.end();
    sql = null;
    const restored = await recover(capture, 'restored', 'reversed', async () => {
      const newRoot = destinations.reversed;
      const again = await switchSettings(await environment('afterReversal', settings(target('reversed'), newRoot, 'off')));
      await serving('afterReversal', again, async () => {
        assert.equal((await read(topic)).body, afterReverse);
        assert.equal((await read(day)).body, laterDay);
        assert.equal(await readFile(fileFor(topic, newRoot), 'utf8'), localBody);
        assert.equal(await readFile(fileFor(week, newRoot), 'utf8'), weekDraft);
        helper('topic', ['status'], true);
        assert(helper('journal', ['status']).includes(week));
      });
    });
    return { versions: [topicAfter.v, datedAfter.v], staleRefused: true, restored };
  } finally { await sql?.end(); }
}

// Interleave a real file edit at the publisher's deterministic pre-rename boundary.
const displaced = ['A local edit just before rename ☁\r\n', 'A second, newer disk edit\n'];
async function racedFile() {
  const slug = nested, file = fileFor(slug);
  const [first, second] = displaced;
  const published = 'The published nested page\r\n';
  let seen = 0;
  const writer = await Topic.open({ databaseUrl: source, repository, prefix: 'Wiki',
    async fileBoundary(point) {
      if (point === 'before-displace' && seen++ === 0) await writeFile(file, first);
    } });
  const [base] = await history(slug);
  try {
    await assert.rejects(writer.update({ slug, base, via: 'agent', sourceRef: 'fixture', body: published }, 'fictional-race'));
    assert.equal(seen, 1);
  } finally { await writer.close(); }
  const status = () => operate('topic', 'files-status');
  const resolve = (current, refuse = false) => operate('topic', 'resolve-files', {
    installation: current.installation, observed: current.observed,
    confirmation: 'retain all drafts and finish the published file',
  }, refuse);
  const original = status();
  assert(original.recovery.some(c => c.body === first));
  await writeFile(file, second);
  resolve(original, true);
  assert.equal(await readFile(file, 'utf8'), second);
  resolve(status());
  operate('topic', 'reconcile');
  const after = status();
  assert(after.recovery.some(c => c.body === first));
  assert(after.recovery.some(c => c.body === second));
  assert.equal(await readFile(file, 'utf8'), published);
  assert.equal((await history(slug))[0], base + 1);
  return { staleRefused: true, drafts: 2, version: base + 1 };
}

async function cold() {
  const results = [];
  for (const missing of [['topic'], ['journal'], ['topic', 'journal']]) {
    const config = settings();
    for (const group of missing) {
      const prefix = group === 'topic' ? 'LOR_TOPIC_' : 'LOR_DATED_';
      for (const key of Object.keys(config)) if (key.startsWith(prefix)) delete config[key];
    }
    const name = 'without-' + missing.join('-');
    const options = await environment(name, config);
    const result = await serving(name, options, async () => {
      for (const group of missing) {
        const slug = group === 'topic' ? topic : day;
        const response = await fetch(origin + '/api/v1/pages/' + slug, { headers: credentials, redirect: 'error' });
        assert.equal(response.status, 409);
        assert.equal((await response.json()).error.code, 'topic-writer-unavailable');
      }
      return browserTrial('cold', missing);
    });
    results.push(result);
  }
  return results;
}
try {
  await guard();
  await measure('occupied', occupied);
  await measure('seed', seed);
  await measure('secondary', optionalPort);
  const staged = await index();
  await measure('journal', dated);
  const initial = await environment('initial', settings(source, repository, 'dated'));
  await measure('datedBoot', () => serving('initial', initial, controls));
  const before = await scheduled(initial, 'dated');
  await measure('restoreBefore', () => recover(before, 'source', 'before'));
  await measure('topics', topics);
  await installHelpers();
  const active = await switchSettings(await environment('active', settings()));
  await measure('installedWeb', () => serving('browser', active, browserTrial));
  await measure('cold', cold);
  await measure('diskEdit', diskEdit);
  await measure('installedApi', () => serving('installed', active, controls));
  await measure('conflict', () => serving('fileConflict', active, () => browserTrial('conflict')));
  await measure('fileRace', racedFile);
  await claimWeek();
  const matched = await scheduled(active, 'matched');
  await measure('restoreActive', () => recover(matched, 'source', 'restored', () => measure('reverse', reverseRestored)));
  const { admissionChecks } = await import('./admission.mjs');
  const { subjectChecks } = await import('./subjects.mjs');
  const { deliveryChecks } = await import('./delivery.mjs');
  const harness = { root, app, source, origin, inventory, repository, topic, nested, day, week, brief, env, Topic, git,
    db: () => db, measure, run, operate, environment, settings, scheduled, serving, read, history, browserTrial,
    helper, fileFor, switchSettings, recover, target, destinations, copyConnection, outage, acknowledgement, weekDraft };
  await admissionChecks(harness);
  const phone = await subjectChecks(harness);
  await deliveryChecks(harness, phone);
  assert.deepEqual(await index(), staged);
  assert.equal(await readFile(repository + '/sketch.md', 'utf8'), 'Leave these bytes alone.\n');
  await writeFile(root + '/evidence/status.json', JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
} finally { await db.end(); }
