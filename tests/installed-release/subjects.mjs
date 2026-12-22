// Four linked notes join the same history that already has an ordinary addition.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION } from '../../scripts/installed-topic-writer.ts';
import { deleteIntent } from '../../src/server/intents.ts';
import { installPageServing } from '../../src/server/memory/pageServing.ts';
import { seedSubjects } from './crew.mjs';
import { fixtureCommands } from './publisher.mjs';
import { ticket } from './ticket.mjs';
import { phoneClient } from './phone.mjs';
import { checkCopies } from './linked-recovery.mjs';

export async function subjectChecks(h) {
  const { root, app, env, day, repository, run, measure, serving, environment, settings, switchSettings,
    read, history, fileFor, helper, outage, browserTrial, scheduled } = h;
  const { operator, json, killAt, cli, api, origin } = fixtureCommands(h);
  const { capture, repeat } = phoneClient(origin, read);
  const db = h.db();
  const active = await switchSettings(await environment('subjects', settings()));
  const crew = await seedSubjects(db);
  const { person, org, project, spare, keeper, port, kept, own, task, other, selections, notes } = crew;
  const status = () => operator('admission-status');
  const original = status();
  assert.equal(original.format, 3);
  const selection = await json('crew-selection', selections);
  const inspect = id => operator('inspect-subject-admission', { selection, 'operation-id': id });
  const stopped = 'after-reservation';
  const contact = 'entities/' + person.subject.id;
  const crewProject = 'intents/' + project.subject.id;
  const hidden = notes.flatMap(n => [n.slug, n.phrase]);
  const context = [own, 'Task checklist', person.slug, person.phrase, project.slug, project.phrase];
  const unrelated = [spare.slug, spare.phrase, org.slug, org.phrase, kept];
  const views = [
    { ...person, route: '/people?id=' + person.subject.id, title: person.label, action: 'Open in Notes', waiting: 'Fictional landing' },
    { ...project, route: '/goals?id=' + project.subject.id, title: project.label, action: 'Open its page' },
  ];
  const cards = (missing, visit) => browserTrial('subjects', missing, { surfaces: views, visit });
  const concealed = value => {
    for (const token of hidden) assert(!JSON.stringify(value).includes(token), 'Unexpected note in an operational response');
  };
  async function unavailable() {
    const entity = await api(contact), detail = await api(crewProject);
    const { cards } = await api('graph');
    assert.equal(entity.name, person.label);
    assert.equal(entity.page, null);
    assert.equal(detail.intent.id, project.subject.id);
    assert.equal(detail.page, null);
    for (const n of [project, spare]) {
      assert.equal(cards[n.subject.id].page, null);
      assert.equal(cards[n.subject.id].outcome, null);
    }
    concealed([entity, detail, cards]);
    for (const n of notes) {
      const field = n.subject.table === 'entity' ? 'entity_id' : 'intent_id';
      const duplicate = await api('pages', 'POST', {
        slug: 'generated/fictional-duplicate', title: 'Another page', body: 'No', [field]: n.subject.id,
      }, 409);
      assert.equal(duplicate.error.code, 'topic-writer-unavailable');
      assert.deepEqual(duplicate.error.detail, {});
      const refusal = await api('pages/' + n.slug, 'GET', undefined, 409);
      assert.equal(refusal.error.code, 'topic-writer-unavailable');
      concealed([refusal, duplicate]);
    }
    assert.equal((await read(own)).body, 'Task checklist');
    assert.equal((await read(day)).slug, day);
    assert.equal((await read(kept)).body, 'Existing port record');
  }
  await measure('subjectReservation', async () => {
    const cancelled = inspect('release-cancel');
    const approval = await json('crew-cancel', cancelled);
    operator('inspect-admission', { selection, 'operation-id': 'wrong-format' }, true);
    operator('approve-admission', { approval, confirmation: ADMISSION_CONFIRMATION }, true);
    assert.deepEqual(status(), original);
    await killAt(approval, stopped, 'approve');
    const reserved = status();
    assert.equal(reserved.format, 4);
    assert.deepEqual(reserved.evidence.pending, cancelled);
    const directory = env.HOME + '/.local/share/life-on-rails/backup';
    const sets = async () => (await readdir(directory)).filter(n => !n.startsWith('.')).sort();
    const existing = await sets();
    run('bash', [app + '/scripts/backup-postgres.sh'], { options: active, cwd: root, refused: true });
    assert.deepEqual(await sets(), existing);
    helper('topic', ['status'], true);
    await serving('reserved', active, unavailable);
    assert.deepEqual(status(), reserved);
    operator('cancel-admission', { approval });
    const cancelledState = status();
    assert.equal(cancelledState.evidence.pending, null);
    assert.deepEqual(cancelledState.evidence.records.at(-1), { approval: cancelled, child: null });
    assert.deepEqual(cancelledState.evidence.settled, original.evidence.settled);
    await serving('cancelled', active, async () => {
      assert.equal((await api(contact)).page, person.slug);
      assert.equal((await read(project.slug)).intent_id, project.subject.id);
    });
    const set = await scheduled(active, 'matched');
    const manifest = JSON.parse(await readFile(set + '/COMPLETE.json', 'utf8'));
    assert.equal(manifest.format, 'lor-page-backup-3');
    assert.deepEqual(manifest.admission, cancelledState.evidence);
    return { previousFormat: 3, commandAndConfirmationRefused: true, cancelledAfterKill: true,
      pendingBackupRefused: true, cancelledFormat: manifest.format };
  });

  const reviewed = inspect('release-crew');
  const file = await json('crew-approval', reviewed);
  const versions = sql => sql`SELECT to_jsonb(v)::text AS row FROM page_version v ORDER BY page_id, version`;
  const pages = sql => sql`SELECT to_jsonb(p)::text AS row FROM page p ORDER BY id`;
  const before = { pages: await pages(db), versions: await versions(db) };
  let receipt;
  await measure('subjectPublication', async () => {
    assert.deepEqual(reviewed.additions, selections);
    await killAt(file, 'after-ref', 'approve');
    assert.deepEqual(status().evidence.pending, reviewed);
    operator('cancel-admission', { approval: file }, true);
    receipt = operator('resume-admission', { approval: file });
    assert.deepEqual(operator('approve-admission', { approval: file, confirmation: SUBJECT_CONFIRMATION }), receipt);
    const result = status();
    assert.deepEqual(result.evidence.records.at(-1), { approval: reviewed, child: receipt.revision });
    assert.equal(result.evidence.pending, null);
    assert.deepEqual(await pages(db), before.pages);
    assert.deepEqual(await versions(db), before.versions);
    assert.equal(result.evidence.settled.length, original.evidence.settled.length + selections.length);
    await serving('crew-published', active, async () => {
      for (const n of notes) {
        const head = await read(n.slug);
        const link = n.subject.table === 'entity' ? 'entity_id' : 'intent_id';
        assert.equal(head[link], n.subject.id);
        assert.equal(await readFile(fileFor(n.slug), 'utf8'), head.body);
        assert.equal(cli(['page', 'read', n.slug]).body, head.body);
        assert.deepEqual(cli(['page', 'history', n.slug]).results.map(v => v.version), [4, 1]);
      }
      const cards = (await api('graph')).cards;
      for (const n of [project, spare]) {
        assert.equal(cards[n.subject.id].page, n.slug);
        assert.equal(cards[n.subject.id].outcome, n.phrase);
      }
    });
    return { added: notes.length, unchangedVersions: before.versions.length, resumedOnce: true };
  });

  let phone;
  await measure('subjectOutage', () => serving('crew-warm', active, async () => {
    const online = await cards([], 'settled');
    const before = await ticket(h, task, 'assigned', context, unrelated);
    const healthy = await read('projects/neighbor');
    await outage('topic', true);
    try {
      await unavailable();
      const offline = await cards(['topic'], 'warm');
      const refused = await ticket(h, task, 'hidden', [], hidden, true);
      const independent = await ticket(h, other, 'neighbor', ['Fictional agent'], hidden);
      const body = 'Independent SQL note during the topic outage';
      await api('pages/projects/neighbor', 'PUT', { base: healthy.version, body });
      assert.equal((await read('projects/neighbor')).body, body);
      phone = await capture();
      await repeat(phone);
      return { online, offline, before, refused, independent, oneCapture: true };
    } finally { await outage('topic', false); }
  }));
  await measure('subjectCold', async () => {
    const checks = [];
    for (const fault of ['marker', 'LOR_TOPIC_REPOSITORY', 'LOR_TOPIC_PREFIX', 'LOR_TOPIC_MODE']) {
      const config = settings();
      if (fault === 'marker') await outage('topic', true);
      else delete config[fault];
      try {
        const cold = await environment('crew-missing-' + fault, config);
        await serving('crew-missing-' + fault, cold, async () => {
          await unavailable();
          await repeat(phone);
          if (fault === 'marker') {
            await ticket(h, task, 'cold', [], hidden, true);
            await cards(['topic'], 'cold');
          }
        });
        checks.push(fault);
      } finally { if (fault === 'marker') await outage('topic', false); }
    }
    return checks;
  });

  await measure('subjectEditor', () => serving('crew-editor', active, async () => {
    const ownership = await browserTrial('ownership', [], {
      surfaces: [...notes.map(({ slug }) => ({ slug, path: 'Wiki/authored/' + slug + '.md', command: 'lor-topic' })),
        { slug: kept, path: null }, { slug: own, path: null }, { slug: 'inbox', path: null }],
    });
    const retry = await browserTrial('retain-latest', [], { topic: person.slug });
    for (const [slug, file] of [[person.slug, fileFor(person.slug)], [day, fileFor(day)]]) {
      const body = (await read(slug)).body;
      assert(body.endsWith('Latest offline decision ☁\nBack online'));
      assert(!body.includes('Superseded offline idea'));
      assert.equal(await readFile(file, 'utf8'), body);
    }
    return { ownership, retry };
  }));

  const authorBody = org.phrase + '\r\n\r\nEdited in a local file ☀';
  const spareBody = spare.phrase + '\n\nCLI change before deletion';
  const projectBody = project.phrase + '\n\nAPI change before archiving';
  await measure('subjectEdits', () => serving('crew-edits', active, async () => {
    helper('topic', ['claim', org.slug, '--base', '4', '--session', 'publisher-session']);
    await writeFile(fileFor(org.slug), authorBody);
    const command = helper('topic', ['review', org.slug]).split('\n').find(l => l.startsWith("'lor-topic' import "));
    assert(command);
    const args = command.split(' ').slice(1);
    assert.equal(args.length, 10);
    assert.equal(args[1], org.slug);
    helper('topic', args);
    assert.match(helper('topic', args), /already-published/);
    assert.equal((await read(org.slug)).body, authorBody);
    run(process.execPath, ['cli/lor.mjs', 'page', 'update', spare.slug, '--base', '4', '--operation-id', 'release-lanterns'],
      { input: spareBody });
    assert.equal((await read(spare.slug)).body, spareBody);
    const request = { base: 4, body: projectBody, operation_id: 'release-sailing' };
    await api('pages/' + project.slug, 'PUT', request);
    assert.equal((await api('pages/' + project.slug, 'PUT', request, 409)).error.code, 'already-published');
    for (const n of [spare, project, org]) assert.deepEqual(await history(n.slug), [5, 4, 1]);
    for (const n of notes) {
      const head = await read(n.slug);
      assert.equal(head[n.subject.table === 'entity' ? 'entity_id' : 'intent_id'], n.subject.id);
      assert.equal(await readFile(fileFor(n.slug), 'utf8'), head.body);
    }
    const renamed = await api(contact, 'POST', { name: 'Fictional watch keeper' });
    assert.equal(renamed.page, person.slug);
    assert.equal(renamed.name, 'Fictional watch keeper');
    const detach = await api('entities/' + port + '/merge', 'POST', { from: org.subject.id });
    assert.equal(detach.entity.page, kept);
    assert.equal(detach.detached_page, org.slug);
    assert.equal((await read(org.slug)).entity_id, null);
    assert.equal((await read(org.slug)).body, authorBody);
    return { author: true, cli: true, api: true, renamed: true, keptOtherPage: true };
  }));

  await measure('subjectProjects', async () => {
    // Project removal is a server operation, distinct from the CLI status command.
    const source = installPageServing(db, settings());
    try {
      assert.deepEqual(await deleteIntent(db, project.subject.id), { removed: 'archived' });
      assert.deepEqual(await deleteIntent(db, spare.subject.id), { removed: 'deleted' });
    } finally { await source.close(); }
    const [entry] = await db`SELECT status FROM intent WHERE id=${project.subject.id}`;
    assert.equal(entry.status, 'archived');
    assert.equal((await db`SELECT id FROM intent WHERE id=${spare.subject.id}`).length, 0);
    return { archived: true, deleted: true };
  });

  const checkOutcomes = async () => {
    const archived = await read(project.slug), deleted = await read(spare.slug), detached = await read(org.slug);
    assert.equal(archived.intent_id, project.subject.id);
    assert.equal(archived.body, projectBody);
    assert.equal(deleted.intent_id, null);
    assert.equal(deleted.body, spareBody);
    assert.equal(detached.entity_id, null);
    assert.equal(detached.body, authorBody);
    assert.equal((await api('entities/' + port)).page, kept);
    assert.equal((await read(own)).intent_id, task);
    assert.equal((await read('projects/neighbor')).body, 'Independent SQL note during the topic outage');
    await repeat(phone);
  };
  const head = await serving('crew-before-stop', active, async () => {
    await checkOutcomes();
    await ticket(h, task, 'current', context, unrelated);
    return read(person.slug);
  });
  const save = { slug: person.slug, base: head.version, operation_id: randomUUID(),
    body: head.body + '\nSaved on the watch keeper before the merge ☂' };
  const input = await json('crew-save', save);
  const beforeStop = status();
  let pending;
  await measure('subjectTransfer', async () => {
    // Interrupt a real text save *after* publication. SQL and the visible file
    // must still hold the previous version when the contact changes.
    await serving('crew-merge', active, async () => {
      assert.equal((await api(contact)).page, person.slug);
      await killAt(input, 'after-ref', 'save');
      const interrupted = status();
      assert.notEqual(interrupted.revision, beforeStop.revision);
      assert.equal(interrupted.projected, beforeStop.revision);
      const transfer = await api('entities/' + keeper + '/merge', 'POST', { from: person.subject.id });
      assert.equal(transfer.entity.id, keeper);
      assert.equal(transfer.detached_page, null);
      assert.equal(transfer.entity.page, null);
    });
    const [row] = await db`SELECT entity_id, head_version, body FROM page WHERE id=${person.id}`;
    assert.deepEqual({ ...row }, { entity_id: keeper, head_version: head.version, body: head.body });
    assert.equal(await readFile(fileFor(person.slug), 'utf8'), head.body);
    const [waiting] = await db`SELECT waiting_on_entity_id FROM intent WHERE id=${task}`;
    assert.equal(waiting.waiting_on_entity_id, keeper);
    pending = status();
    assert.notEqual(pending.revision, pending.projected);
    assert.deepEqual(pending.evidence.transitions.map(t => t.kind), ['merge-detach', 'project-delete', 'transfer']);
    assert.deepEqual(operator('resume-admission', { approval: file }), receipt);
    assert.deepEqual(status(), pending);
    return { interrupted: 'after-ref', latestTransfer: true, waitingTaskMoved: true, admissionReplay: 'read-only' };
  });
  await checkCopies(h, { active, crew, checkOutcomes, save, pending, head, file, receipt, context, unrelated });
  assert.deepEqual(status(), pending);
  return phone;
}
