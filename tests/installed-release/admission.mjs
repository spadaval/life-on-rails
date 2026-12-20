// Expanded ownership on the same compiled application and scheduled backup command.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { ADMISSION_CONFIRMATION } from '../../scripts/installed-topic-writer.ts';

export async function admissionChecks(h) {
  const { root, app, source, repository, topic, nested, day, week, brief, env, Topic, git,
    measure, run, operate, environment, settings, scheduled, serving, read, history, browserTrial,
    helper, fileFor, switchSettings, recover, target, destinations, copyConnection, outage, acknowledgement, weekDraft } = h;
  const db = h.db();
  const member = 'projects/observatory', neighbor = 'projects/neighbor', second = 'drafts/walks/coast', bound = 'projects/bound';
  const origin = 'http://127.0.0.1:3987';
  const headers = { authorization: 'Bearer ' + env.LOR_AGENT_TOKEN, 'content-type': 'application/json' };
  const operator = (command, flags = {}, refused = false, url = source, repo = repository) => operate('topic', command, flags, refused, url, repo);
  const options = (databaseUrl = source, repo = repository) => ({ databaseUrl, repository: repo, prefix: 'Wiki' });
  const json = async (name, value) => {
    const file = root + '/' + name + '.json';
    await writeFile(file, JSON.stringify(value), { flag: 'wx' });
    return file;
  };
  async function api(path, method = 'GET', body, status = 200) {
    const response = await fetch(origin + '/api/v1/' + path, { method, headers, redirect: 'error',
      ...(body === undefined ? {} : { body: JSON.stringify({ ...body, thread: env.LOR_THREAD }) }) });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  const cli = args => JSON.parse(run(process.execPath, ['cli/lor.mjs', ...args]));
  const selection = async (slug, purpose = 'authored-note') => {
    const [row] = await db`SELECT id,slug FROM page WHERE slug=${slug}`;
    return [{ id: row.id, slug, purpose }];
  };
  let serial = 0;
  async function inspect(slug, purpose = 'authored-note') {
    const file = await json('selection-' + serial, await selection(slug, purpose));
    return operator('inspect-admission', { selection: file, 'operation-id': 'release-addition-' + serial++ });
  }
  async function killAt(approvalFile, point, action) {
    const child = spawn(process.execPath, ['--import', 'tsx', 'tests/installed-release/admission-worker.mjs',
      repository, approvalFile, point, action], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const logs = [];
    child.stdout.on('data', b => logs.push(b)); child.stderr.on('data', b => logs.push(b));
    const exit = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
    let deadline;
    try {
      await Promise.race([
        new Promise(resolve => child.once('message', message => { assert.equal(message.point, point); resolve(); })),
        exit.then(result => { throw Error('Admission stopped before checkpoint: ' + JSON.stringify(result) + Buffer.concat(logs)); }),
        new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Admission checkpoint deadline')), 20_000); }),
      ]);
      child.kill('SIGKILL');
      assert.equal((await exit).signal, 'SIGKILL');
    } finally {
      clearTimeout(deadline);
      if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exit; }
    }
  }
  const active = await switchSettings(await environment('expanded', settings()));
  const [baseline] = await db`SELECT marker,baseline,enrollment_pin,repository,prefix,database_identity FROM lor_topic_writer.control`;
  for (const key of ['marker', 'baseline', 'enrollment_pin']) assert.equal(typeof baseline[key], 'string');
  let retained;
  await measure('admissionReview', async () => {
    await appendFile(repository + '/.git/info/exclude', '/Wiki/authored/\n');
    // Seed only fictional ordinary pages. Preserve SQL microseconds and sparse versions.
    for (const slug of [member, neighbor, second, bound, 'drafts/digest', 'agent', 'me', 'messaging-rules', 'inbox', 'generated/report']) {
      const body = `Fictional ${slug} 雪\r\n` + (slug === member ? `[[${neighbor}]] and [[notes/unwritten]]` : 'Independent fixture text.');
      const [existing] = await db`SELECT id FROM page WHERE slug=${slug}`;
      const id = existing?.id ?? randomUUID();
      if (existing) {
        await db`DELETE FROM page_version WHERE page_id=${id}`;
        await db`DELETE FROM page WHERE id=${id}`;
      }
      await db`INSERT INTO page(id,slug,title,body,head_version,created_at,updated_at)
        VALUES (${id},${slug},${slug},${body},4,'2026-01-01T01:02:03.123456Z','2026-01-02T04:05:06.654321Z')`;
      for (const version of [1, 4]) await db`INSERT INTO page_version(page_id,version,title,body,via,source_ref,note,created_at)
        VALUES (${id},${version},${slug},${version === 4 ? body : 'Earlier fictional text\r\n'},'agent','fictional-source','retained','2026-01-02T04:05:06.654321Z')`;
    }
    const intent = randomUUID();
    await db`INSERT INTO intent(id,type,title) VALUES (${intent},'task','Fictional bound task')`;
    await db`UPDATE page SET intent_id=${intent} WHERE slug=${bound}`;
    await db`UPDATE page SET in_digest=true WHERE slug IN ('agent','me','messaging-rules','drafts/digest')`;
    const beforeMembers = await db`SELECT * FROM lor_topic_writer.member ORDER BY slug COLLATE "C"`;
    const rejected = [bound, 'drafts/digest', 'agent', 'me', 'messaging-rules', 'inbox', 'generated/report', brief];
    for (const slug of rejected) {
      const file = await json('rejected-' + serial++, await selection(slug));
      operator('inspect-admission', { selection: file, 'operation-id': 'refused-' + serial }, true);
    }
    const unknown = await json('unknown-purpose', await selection(member, 'unknown'));
    operator('inspect-admission', { selection: unknown, 'operation-id': 'unknown-purpose' }, true);
    const occupied = fileFor(member);
    await mkdir(occupied.slice(0, occupied.lastIndexOf('/')), { recursive: true });
    await writeFile(occupied, 'An editor already owns these bytes');
    await assert.rejects(Topic.inspectAdmission(options(), await selection(member), 'occupied'));
    // Preserve the occupied file as evidence, then clear its destination deliberately.
    const { rename } = await import('node:fs/promises');
    await rename(occupied, root + '/evidence/occupied.md');
    const pair = [...await selection(member), ...await selection(neighbor)].sort((a, b) => a.slug < b.slug ? -1 : 1);
    const pairFile = await json('two-note-selection', pair);
    await json('two-note-review', operator('inspect-admission', { selection: pairFile, 'operation-id': 'inspect-two-choose-one' }));
    const stale = await inspect(member), staleFile = await json('stale-approval', stale);
    await serving('before-admission', active, async () => {
      const head = await read(member);
      await api('pages/' + member, 'PUT', { base: head.version, body: head.body + '\r\nEarlier SQL writer finished.' });
    });
    operator('approve-admission', { approval: staleFile, confirmation: ADMISSION_CONFIRMATION }, true);
    assert.deepEqual(await db`SELECT * FROM lor_topic_writer.member ORDER BY slug COLLATE "C"`, beforeMembers);
    assert.equal(operator('admission-status').format, 2);
    // Compare the full page and history inventory across the actual admission.
    retained = await db`SELECT to_jsonb(p)::text AS row FROM page p ORDER BY slug COLLATE "C"`;
    const versions = await db`SELECT to_jsonb(v)::text AS row FROM page_version v ORDER BY page_id,version`;
    const sessionBase = (await history(nested))[0];
    helper('topic', ['claim', nested, '--base', String(sessionBase), '--session', 'held-admission']);
    await writeFile(fileFor(nested), 'Held topic session draft\r\n');
    const journalMarker = await readFile(repository + '/.git/lor-dated-writer.json');
    const approval = await inspect(member), file = await json('approved-addition', approval);
    await killAt(file, 'after-reservation', 'approve');
    assert(operator('admission-status').evidence.pending);
    const backupRoot = env.HOME + '/.local/share/life-on-rails/backup';
    const completed = async () => (await readdir(backupRoot)).filter(n => !n.startsWith('.')).sort();
    const oldSets = await completed();
    run('bash', [app + '/scripts/backup-postgres.sh'], { options: active, cwd: root, refused: true });
    assert.deepEqual(await completed(), oldSets);
    await assert.rejects(db`UPDATE page SET body='Must refuse reserved SQL write' WHERE slug=${member}`, { code: '55000' });
    operator('reconcile', {}, true);
    await killAt(file, 'after-ref', 'resume');
    operator('cancel-admission', { approval: file }, true);
    const result = operator('resume-admission', { approval: file });
    assert.deepEqual(operator('resume-admission', { approval: file }), result);
    assert.deepEqual(await db`SELECT to_jsonb(p)::text AS row FROM page p ORDER BY slug COLLATE "C"`, retained);
    assert.deepEqual(await db`SELECT to_jsonb(v)::text AS row FROM page_version v ORDER BY page_id,version`, versions);
    assert.deepEqual(await readFile(repository + '/.git/lor-dated-writer.json'), journalMarker);
    assert.equal(await readFile(fileFor(nested), 'utf8'), 'Held topic session draft\r\n');
    assert.equal(await readFile(fileFor(week), 'utf8'), weekDraft);
    const [controlAfter] = await db`SELECT marker,baseline,enrollment_pin,repository,prefix,database_identity FROM lor_topic_writer.control`;
    assert.deepEqual(controlAfter, baseline);
    const roles = await db`SELECT slug,in_digest,intent_id,entity_id FROM page ORDER BY slug COLLATE "C"`;
    await serving('expanded-controls', active, async () => {
      assert.match(run(process.execPath, ['cli/lor.mjs', 'context', '--md']), /Fictional agent/);
      assert.match(run(process.execPath, ['cli/lor.mjs', 'context', '--task', intent, '--md']), /Fictional agent/);
      assert.equal((await read(bound)).intent_id, intent);
      assert(cli(['page', 'search', 'observatory']).results.some(p => p.slug === member));
      for (const slug of [topic, member, neighbor, bound, day]) {
        const head = await read(slug), result = cli(['page', 'read', slug]);
        assert.equal(result.body, head.body); assert.equal(result.version, head.version);
      }
      assert.deepEqual(cli(['page', 'history', member]).results.map(v => v.version), await history(member));
      const original = await read(member), operation = 'compiled-api-admitted';
      const request = { base: original.version, body: original.body + '\nConfirmed API edit', operation_id: operation };
      await api('pages/' + member, 'PUT', request);
      assert.equal((await read(member)).version, original.version + 1);
      assert.equal((await api('pages/' + member, 'PUT', request, 409)).error.code, 'already-published');
      assert.equal((await api('pages/' + member, 'PUT', { ...request, operation_id: 'different-api-edit' }, 409)).error.code, 'stale-base');
      const command = ['cli/lor.mjs', 'page', 'update', member, '--base', String(original.version + 1), '--operation-id', 'compiled-cli-admitted'];
      const cliBody = request.body + '\nConfirmed CLI edit';
      run(process.execPath, command, { input: cliBody });
      assert.equal((await read(member)).body, cliBody);
      assert.equal((await read(member)).version, original.version + 2);
      const control = await read('notes/control'), dateHead = await read(day);
      await api('pages/notes/control', 'PUT', { base: control.version, body: 'Independent SQL control after the legacy trials.' });
      await api('pages/' + day, 'PUT', { base: dateHead.version,
        body: `Independent journal [[${neighbor}]] and [[notes/unwritten]]`, operation_id: 'admitted-journal-links' });
      const head = await read(neighbor);
      await api('pages/' + neighbor, 'PUT', { base: head.version,
        body: `Neighbor [[${member}]] and [[${day}]] and [[notes/unwritten]]` });
    });
    assert.deepEqual(await db`SELECT slug,in_digest,intent_id,entity_id FROM page ORDER BY slug COLLATE "C"`, roles);
    assert.match(helper('topic', acknowledgement), /already-published/);
    return { refusals: rejected.length + 3, killedAt: ['after-reservation', 'after-ref'], sparseHistoryPreserved: true,
      enrollmentPreserved: true, rolesUnchanged: true, pendingBackupRefused: true };
  });

  const browserOptions = { topic: member, ordinary: neighbor };
  const surfaces = [
    { slug: topic, path: 'Wiki/' + topic + '.md', command: 'lor-topic' },
    { slug: member, path: 'Wiki/authored/' + member + '.md', command: 'lor-topic' },
    { slug: neighbor, path: null }, { slug: bound, path: null },
    { slug: day, path: 'Journal/' + day + '.md', command: 'lor-journal' },
  ];
  await measure('admittedOwnership', () => serving('admitted-ownership', active,
    () => browserTrial('ownership', [], { ...browserOptions, surfaces })));
  await measure('admittedWeb', () => serving('admitted-browser', active, () => browserTrial('both', [], browserOptions)));
  await measure('admittedCold', async () => {
    for (const fault of ['marker', 'LOR_TOPIC_MODE', 'LOR_TOPIC_REPOSITORY', 'LOR_TOPIC_PREFIX', 'membership']) {
      const config = settings();
      let saved;
      if (fault === 'marker') await outage('topic', true);
      else if (fault === 'membership') {
        [saved] = await db`DELETE FROM lor_topic_writer.member WHERE slug=${member} RETURNING *`;
      } else delete config[fault];
      try {
        const cold = await environment('admitted-without-' + fault, config);
        await serving('admitted-without-' + fault, cold, async () => {
          await api('pages/' + member, 'GET', undefined, 409);
          const missing = await api('pages', 'POST', { slug: member, title: 'Must never recreate', body: 'No' }, 409);
          assert.equal(missing.error.code, 'topic-writer-unavailable');
          if (fault !== 'membership') await browserTrial('cold', ['topic'], browserOptions);
          else {
            // Unverifiable inventory withholds possible members but keeps exclusions and journal.
            assert.match((await read('agent')).body, /Fictional agent/);
            assert.equal((await read(bound)).slug, bound);
            assert.equal((await read(day)).slug, day);
          }
        });
      } finally {
        if (fault === 'marker') await outage('topic', false);
        if (saved) await db`INSERT INTO lor_topic_writer.member ${db(saved)}`;
      }
    }
    return { coldFaults: 5, missingMembershipCannotRecreate: true };
  });

  let importArgs;
  const authorImport = async () => {
    const base = (await history(member))[0];
    helper('topic', ['claim', member, '--base', String(base), '--session', 'admitted-file-edit']);
    const file = fileFor(member), body = 'Published from a text editor ☀\r\n[[projects/neighbor]] and [[notes/unwritten]]';
    await writeFile(file, body);
    const command = helper('topic', ['review', member]).split('\n').find(l => l.startsWith("'lor-topic' import "));
    assert(command);
    importArgs = command.split(' ').slice(1);
    assert.equal(importArgs.length, 10); assert.equal(importArgs[1], member);
    helper('topic', importArgs);
    assert.match(helper('topic', importArgs), /already-published/);
    assert.equal((await history(member))[0], base + 1);
    assert.equal(await readFile(file, 'utf8'), body);
    return { version: base + 1, lostReplyReplay: true };
  };
  await measure('admittedHelper', authorImport);
  await measure('admittedDraftRace', () => serving('admitted-draft-conflict', active, () => browserTrial('conflict', [], {
    ...browserOptions,
    fileConflict: async (step, published, draft) => {
      const file = fileFor(member), disk = 'Independent admitted disk draft\r\n';
      if (step === 'write') { assert.equal(await readFile(file, 'utf8'), published); await writeFile(file, disk); }
      else {
        assert.equal(await readFile(file, 'utf8'), disk);
        await writeFile(root + '/evidence/admitted-browser.md', draft, { flag: 'wx' });
        await writeFile(root + '/evidence/admitted-disk.md', disk, { flag: 'wx' });
        await writeFile(file, published);
      }
    },
  })));
  await measure('admittedFileRace', async () => {
    const file = fileFor(member), body = 'Published admitted file after race\r\n';
    let armed = true;
    const writer = await Topic.open({ ...options(), fileBoundary: async point => {
      if (point === 'before-displace' && armed) { armed = false; await writeFile(file, 'Displaced admitted draft\r\n'); }
    } });
    const base = (await history(member))[0];
    try { await assert.rejects(writer.update({ slug: member, base, body, via: 'agent', sourceRef: 'fixture' }, 'admitted-file-race')); }
    finally { await writer.close(); }
    const stale = operator('files-status');
    assert(stale.recovery.some(r => r.body === 'Displaced admitted draft\r\n'));
    await writeFile(file, 'Newer admitted disk draft\r\n');
    operator('resolve-files', { installation: stale.installation, observed: stale.observed,
      confirmation: 'retain all drafts and finish the published file' }, true);
    const current = operator('files-status');
    operator('resolve-files', { installation: current.installation, observed: current.observed,
      confirmation: 'retain all drafts and finish the published file' });
    operator('reconcile');
    assert.equal(await readFile(file, 'utf8'), body);
    const recovered = operator('files-status').recovery.map(r => r.body);
    for (const bytes of ['Displaced admitted draft\r\n', 'Newer admitted disk draft\r\n']) assert(recovered.includes(bytes));
    return { version: (await history(member))[0], drafts: 2, staleResolutionRefused: true };
  });
  // The race changed the saved bytes. An older author command must refuse;
  // review the newer file before testing its receipt across offline recovery.
  const beforeReview = (await history(member))[0];
  helper('topic', importArgs, true);
  assert.equal((await history(member))[0], beforeReview);
  await measure('admittedRecoveryReceipt', authorImport);
  const empty = '/Wiki/authored/unrecognized/empty';
  await mkdir(repository + empty, { recursive: true });
  await writeFile(repository + '/Wiki/authored/unrecognized/unused.txt', 'Unused author draft 雪\r\n');
  const set = await scheduled(active, 'matched');
  assert.equal(JSON.parse(await readFile(set + '/COMPLETE.json', 'utf8')).format, 'lor-page-backup-2');
  await measure('admittedRecovery', () => recover(set, 'source', 'admitted', async () => {
    const repo = destinations.admitted, url = target('admitted'), sql = copyConnection('admitted');
    try {
      assert.equal((await sql`SELECT count(*)::int AS n FROM lor_topic_writer.admission`)[0].n, 1);
      assert.equal(await readFile(fileFor(nested, repo), 'utf8'), 'Held topic session draft\r\n');
      assert.equal(await readFile(repo + '/Wiki/authored/unrecognized/unused.txt', 'utf8'), 'Unused author draft 雪\r\n');
      assert((await readdir(repo + empty)).length === 0);
      const current = operator('files-status', {}, false, url, repo);
      assert(current.notes.find(p => p.slug === nested).session.id === 'held-admission');
      const moved = await switchSettings(await environment('admitted-restored', settings(url, repo)));
      await serving('admitted-restored', moved, async () => {
        assert.match(helper('topic', importArgs), /already-published/);
        assert.equal((await read(neighbor)).slug, neighbor);
        assert.equal((await read(member)).body, await readFile(fileFor(member, repo), 'utf8'));
      });
      const [row] = await sql`SELECT id,slug FROM page WHERE slug=${second}`;
      const selectionFile = await json('relocated-selection', [{ ...row, purpose: 'working-draft' }]);
      const next = operator('inspect-admission', { selection: selectionFile, 'operation-id': 'relocated-second-list' }, false, url, repo);
      const approvalFile = await json('relocated-approval', next);
      operator('approve-admission', { approval: approvalFile, confirmation: ADMISSION_CONFIRMATION }, false, url, repo);
      const [secondControl] = await sql`SELECT marker,baseline,enrollment_pin FROM lor_topic_writer.control`;
      for (const key of ['marker', 'baseline', 'enrollment_pin']) assert.equal(secondControl[key], baseline[key]);
      assert.equal((await sql`SELECT evidence FROM lor_topic_writer.admission`)[0].evidence.records.length, 2);
      await writeFile(repo + '/Wiki/authored/unrecognized/held-session.txt', await readFile(fileFor(nested, repo)), { flag: 'wx' });
      const [published] = await sql`SELECT body FROM page WHERE slug=${nested}`;
      await writeFile(fileFor(nested, repo), published.body);
      helper('topic', ['release', nested, '--session', 'held-admission']);
      const retainedHandle = await Topic.open(options(url, repo));
      try {
        operator('reverse', {}, false, url, repo);
        await assert.rejects(retainedHandle.ensureFresh(), /inactive/);
      } finally { await retainedHandle.close(); }
      const off = await switchSettings(await environment('admitted-reversed', settings(url, repo, 'off')));
      const newer = 'Newer SQL for a reversed admitted note 雪', journal = 'Newer independent journal after enlarged reversal\r\n';
      await serving('admitted-reversed', off, async () => {
        const head = await read(member), dateHead = await read(day);
        await api('pages/' + member, 'PUT', { base: head.version, body: newer });
        await api('pages/' + day, 'PUT', { base: dateHead.version, body: journal, operation_id: 'expanded-later-journal' });
        assert.equal((await read(second)).slug, second);
      });
      const reversed = await scheduled(off, 'matched');
      await sql.end();
      await measure('admittedReversedRecovery', () => recover(reversed, 'admitted', 'returned', async () => {
        const again = await switchSettings(await environment('admitted-returned', settings(target('returned'), destinations.returned, 'off')));
        await serving('admitted-returned', again, async () => {
          assert.equal((await read(member)).body, newer); assert.equal((await read(day)).body, journal);
          assert.notEqual(await readFile(fileFor(member, destinations.returned), 'utf8'), newer);
          assert.equal(await readFile(fileFor(week, destinations.returned), 'utf8'), weekDraft);
          assert.equal(await readFile(destinations.returned + '/Wiki/authored/unrecognized/held-session.txt', 'utf8'), 'Held topic session draft\r\n');
          assert.match(run(process.execPath, ['cli/lor.mjs', 'context', '--md']), /Fictional agent/);
          helper('topic', ['status'], true);
        });
      }));
    } finally { await sql.end(); }
  }));
}
