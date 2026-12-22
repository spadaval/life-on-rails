// Compare one delivered message and one unresolved handoff after restoring
// copies made on either side of those two calls. Never contact an assistant.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { captureWork } from '../../src/server/work.ts';
import { phoneClient } from './phone.mjs';

export async function deliveryChecks(h, phone) {
  const { root, origin, measure, settings, environment, serving, scheduled, recover, inventory, target, destinations } = h;
  const command = root + '/count-handoffs.mjs';
  const log = root + '/evidence/handoffs';
  await writeFile(log, '', { flag: 'wx' });
  await writeFile(command, `#!/runtime/node
import { appendFileSync, readFileSync } from 'node:fs';
const text = readFileSync(0, 'utf8');
const ok = JSON.stringify(process.argv.slice(2)) === '["thread","send","fixture-inbox","-"]'
  && text.includes('When is the ferry?');
appendFileSync(${JSON.stringify(log)}, ok ? '1' : 'X');
if (!ok) process.exit(2);
`, { flag: 'wx', mode: 0o700 });
  const calls = async n => assert.equal(await readFile(log, 'utf8'), '1'.repeat(n));
  const service = async name => environment('delivery-' + name, {
    ...settings(target(name), destinations[name]), LOR_T3_BIN: command, LOR_CHANNEL_THREAD: 'fixture-inbox',
  });
  const active = await service('source');
  const post = async (body, status = 200) => {
    const response = await fetch(origin + '/device/assistant', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error',
    });
    const data = await response.json();
    assert.equal(response.status, status);
    return data;
  };
  const proposal = await captureWork(h.db(), { thread: 'fictional-release', source_thread: 'flight-crew',
    key: 'bring-lantern', title: 'Find a signal lantern', why: 'The ferry arrives at night' });
  const decision = { id: proposal.id, version: proposal.version, action: 'later' };
  await serving('delivery-work', active, async () => {
    assert.deepEqual(await post(decision), { ok: true });
  });
  const submit = () => ({ version: 1, action: 'submission-submit',
    submission: { id: randomUUID(), origin: 'app', text: 'When is the ferry?', reply_to: null } });
  const check = request => ({ ...request, action: 'submission-check' });
  const uncertain = request => ({ version: 1, submission_id: request.submission.id, outcome: 'uncertain' });
  const first = submit(), second = submit();
  const snapshot = async () => {
    const rows = await inventory('source');
    const set = await scheduled(active, 'matched');
    assert.equal(JSON.parse(await readFile(set + '/COMPLETE.json', 'utf8')).format, 'lor-page-backup-3');
    assert.deepEqual(await inventory('source'), rows);
    return { rows, set };
  };

  const earlier = await snapshot();
  let result;
  await measure('deliveryAfterRestart', async () => {
    const receipt = await serving('delivery-submit', active, async () => {
      const ok = await post(first);
      assert.deepEqual(ok, { version: 1, submission_id: first.submission.id, outcome: 'accepted', observation_id: ok.observation_id });
      assert.match(ok.observation_id, /^[a-f0-9-]{36}$/);
      await calls(1);
      // Refuse the observation after a successful CLI exit.
      const db = h.db();
      await db.unsafe(`CREATE FUNCTION interrupt_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Interrupted after handoff'; END $$;
        CREATE TRIGGER interrupt_delivery BEFORE INSERT ON observation
        FOR EACH ROW WHEN (NEW.device = 'app' AND NEW.source = 'channel') EXECUTE FUNCTION interrupt_delivery()`);
      try { assert.deepEqual(await post(second, 202), uncertain(second)); }
      finally { await db.unsafe('DROP FUNCTION interrupt_delivery() CASCADE'); }
      await calls(2);
      return ok;
    });
    await serving('delivery-restart', active, async () => {
      for (const action of [check, request => request]) {
        assert.deepEqual(await post(action(first)), receipt);
        assert.deepEqual(await post(action(second), 202), uncertain(second));
      }
      await calls(2);
    });
    result = receipt;
    return { handoffs: 2, accepted: 1, uncertain: 1, repeatHandoffs: 0 };
  });
  const later = await snapshot();
  for (const [table, rows] of Object.entries(earlier.rows)) {
    const added = table === 'public.observation' ? 1 : table === 'public.sync_cursor' ? 2 : 0;
    const current = later.rows[table];
    assert.equal(current.length, rows.length + added, table);
    if (added) {
      for (const row of rows) assert(current.includes(row), table);
    } else assert.deepEqual(current, rows, table);
  }

  for (const [key, backup] of Object.entries({ earlier, later })) {
    await measure('deliveryRestore-' + key, async () => {
      const stats = await recover(backup.set, 'source', key, async () => {
        await serving('delivery-check-' + key, await service(key), async () => {
          if (key === 'earlier') assert.deepEqual(await post(check(first), 202), uncertain(first));
          else assert.deepEqual(await post(check(first)), result);
          assert.deepEqual(await post(check(second), 202), uncertain(second));
          await phoneClient(origin, h.read).repeat(phone);
          assert.equal((await post(decision, 409)).error.code, 'work-changed');
        });
        await calls(2);
        assert.deepEqual(await inventory(key), backup.rows);
      }, backup.rows);
      return { ...stats, accepted: Number(key === 'later'), uncertain: key === 'earlier' ? 2 : 1,
        extraHandoffs: 0, sameNoteReceipt: true, staleDecisionRefused: true };
    });
  }
}
