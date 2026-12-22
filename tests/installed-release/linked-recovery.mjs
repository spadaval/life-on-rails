import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { TOPIC_CONFIRMATION } from '../../scripts/installed-topic-writer.ts';
import { fixtureCommands } from './publisher.mjs';
import { ticket } from './ticket.mjs';

export async function checkCopies(h, outcome) {
  const { active, crew, checkOutcomes, save, pending, head, file, receipt, context, unrelated } = outcome;
  const { person, keeper, task } = crew;
  const { measure, run, helper, fileFor, nested, day, week, weekDraft, switchSettings, environment,
    serving, settings, read, scheduled, recover, destinations, target, copyConnection } = h;
  const { api, cli, operator } = fixtureCommands(h);
  const set = await scheduled(active, 'matched');
  const manifest = async path => JSON.parse(await readFile(path + '/COMPLETE.json', 'utf8'));
  const complete = await manifest(set);
  assert.equal(complete.format, 'lor-page-backup-3');
  assert.deepEqual(complete.admission, pending.evidence);
  assert.equal(complete.topicRevision, pending.revision);
  assert.equal(complete.topic.projected, pending.projected);
  const retained = 'Held topic session draft\r\n';
  const held = '/Wiki/authored/unrecognized/retained-person-trial.txt';
  const waiting = async (sql, id) => {
    const [row] = await sql`SELECT waiting_on_entity_id FROM intent WHERE id=${task}`;
    assert.equal(row.waiting_on_entity_id, id);
  };
  // recover checks every SQL table before running this callback. Keep the
  // source database and source vault unavailable through the second restore.
  await measure('subjectRecovery', () => recover(set, 'source', 'linked', async () => {
    const repo = destinations.linked, url = target('linked'), sql = copyConnection('linked');
    const state = () => operator('admission-status', {}, false, url, repo);
    let later, reversed;
    try {
      const [start] = await sql`SELECT entity_id,body,head_version FROM page WHERE id=${person.id}`;
      assert.equal(start.entity_id, keeper);
      assert.equal(start.head_version, save.base);
      assert.equal(start.body, head.body);
      assert.deepEqual(state(), pending);
      assert.equal(await readFile(fileFor(person.slug, repo), 'utf8'), head.body);
      assert.equal(await readFile(fileFor(nested, repo), 'utf8'), retained);
      assert.equal(await readFile(fileFor(week, repo), 'utf8'), weekDraft);
      await waiting(sql, keeper);
      await measure('subjectIdentity', async () => {
        // A different person with the same UUID, name and kind must not pass.
        // Damage only this recovered fixture, before starting any application.
        const validate = ['scripts/page-backup.mjs', 'validate', '--source', set, '--database-url', url, '--repository', repo];
        const edited = await sql`UPDATE entity SET created_at=created_at+interval '1 microsecond' WHERE id=${keeper} RETURNING id`;
        assert.equal(edited.length, 1);
        try {
          run(process.execPath, validate, { refused: true });
          operator('admission-status', {}, true, url, repo);
        } finally {
          await sql`UPDATE entity SET created_at=created_at-interval '1 microsecond' WHERE id=${keeper}`;
        }
        run(process.execPath, validate);
        assert.deepEqual(state(), pending);
        return { wrongIncarnationRefused: true, unchangedPublication: true };
      });
      const moved = await switchSettings(await environment('crew-recovered', settings(url, repo)));
      await measure('subjectReplay', () => serving('crew-recovered', moved, async () => {
        const { slug, ...request } = save;
        const replay = await api('pages/' + slug, 'PUT', request, 409);
        assert.equal(replay.error.code, 'already-published');
        assert.equal(replay.error.detail.version, save.base + 1);
        assert.equal(replay.error.detail.page_id, person.id);
        const collision = await api('pages/' + slug, 'PUT', { ...request, body: 'Other text with that UUID' }, 409);
        assert.equal(collision.error.code, 'operation-id-reused');
        const current = await read(slug);
        assert.equal(current.body, save.body);
        assert.equal(current.version, save.base + 1);
        assert.equal(current.entity_id, keeper);
        assert.equal(await readFile(fileFor(slug, repo), 'utf8'), save.body);
        const history = () => cli(['page', 'history', slug]).results.map(v => v.version);
        assert.equal(history().filter(n => n === current.version).length, 1);
        assert.equal((await api('entities/' + keeper)).page, slug);
        await checkOutcomes();
        const worker = await ticket({ ...h, db: () => sql }, task, 'transferred', [...context, save.body.trim()], unrelated);
        const next = save.body + '\nSaved on recovered contact';
        await api('pages/' + slug, 'PUT', { base: current.version, body: next, operation_id: randomUUID() });
        const after = await read(slug);
        assert.equal(after.version, current.version + 1);
        assert.equal(after.entity_id, keeper);
        assert.equal(after.body, next);
        assert.equal(await readFile(fileFor(slug, repo), 'utf8'), next);
        assert.deepEqual(operator('resume-admission', { approval: file }, false, url, repo), receipt);
        assert.deepEqual(state().evidence, pending.evidence);
        return { worker, oneVersion: current.version, next: after.version, changedRequestRefused: true };
      }));
      const writer = operator('files-status', {}, false, url, repo);
      assert.equal(writer.notes.find(n => n.slug === nested).session.id, 'held-admission');
      // Keep the author's separate draft, then release the session on this copy.
      await writeFile(repo + held, await readFile(fileFor(nested, repo)), { flag: 'wx' });
      const [published] = await sql`SELECT body FROM page WHERE slug=${nested}`;
      await writeFile(fileFor(nested, repo), published.body);
      helper('topic', ['release', nested, '--session', 'held-admission']);
      operator('reverse', {}, false, url, repo);
      operator('remove-guards', { confirmation: TOPIC_CONFIRMATION }, false, url, repo);
      const off = await switchSettings(await environment('crew-reversed', settings(url, repo, 'off')));
      const newer = 'SQL edit after handing text back to LoR';
      const dated = 'A later journal entry after the second transfer';
      const nextPerson = randomUUID();
      await sql`INSERT INTO entity(id,kind,name) VALUES (${nextPerson},'person','Fictional navigator')`;
      await serving('crew-reversed', off, async () => {
        const result = await api('entities/' + nextPerson + '/merge', 'POST', { from: keeper });
        assert.equal(result.entity.page, person.slug);
        const old = await read(person.slug), journal = await read(day);
        assert.equal(old.entity_id, nextPerson);
        await api('pages/' + person.slug, 'PUT', { base: old.version, body: newer });
        await api('pages/' + day, 'PUT', { base: journal.version, body: dated, operation_id: randomUUID() });
        await checkOutcomes();
        await waiting(sql, nextPerson);
        later = { newer, dated, nextPerson, version: old.version + 1 };
      });
      reversed = await scheduled(off, 'matched');
      const metadata = await manifest(reversed);
      assert.equal(metadata.format, 'lor-page-backup-3');
      assert.deepEqual(metadata.admission, pending.evidence);
      assert.equal(metadata.topic.active, false);
    } finally { await sql.end(); }

    await measure('subjectReversedRecovery', () => recover(reversed, 'linked', 'detached', async () => {
      const repo = destinations.detached;
      const off = await switchSettings(await environment('crew-detached', settings(target('detached'), repo, 'off')));
      const last = copyConnection('detached');
      try {
        await serving('crew-detached', off, async () => {
          const after = await read(person.slug);
          assert.equal(after.body, later.newer);
          assert.equal(after.version, later.version);
          assert.equal(after.entity_id, later.nextPerson);
          assert.equal((await api('entities/' + later.nextPerson)).page, person.slug);
          assert.equal((await read(day)).body, later.dated);
          assert.equal(await readFile(fileFor(week, repo), 'utf8'), weekDraft);
          assert.equal(await readFile(repo + held, 'utf8'), retained);
          assert.notEqual(await readFile(fileFor(person.slug, repo), 'utf8'), later.newer);
          await waiting(last, later.nextPerson);
          await checkOutcomes();
          const taskText = run(process.execPath, ['cli/lor.mjs', 'context', '--task', task, '--md']);
          assert(taskText.includes('Fictional agent') && taskText.includes(later.newer));
          assert(!taskText.includes(save.body.trim()));
          helper('topic', ['status'], true);
        });
      } finally { await last.end(); }
    }));
  }));
}
