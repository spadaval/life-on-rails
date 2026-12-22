import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
assert.deepEqual(args.slice(0, 3), ['thread', 'start', '.']);
assert.deepEqual(args.slice(-2), ['--wait', '-']);
assert.equal(process.env.LOR_AGENT_TOKEN, undefined);
assert.equal(process.env.LOR_PORT, '3987');
assert.equal(process.env.LOR_ENV_FILE, process.cwd() + '/options');
assert.match(process.cwd(), /\/lor-two-histories\.[a-zA-Z0-9]{8}\/worker-[a-z-]+$/);
const { task, blocked } = JSON.parse(readFileSync('expected.json', 'utf8'));
const prompt = readFileSync(0, 'utf8');
const first = prompt.match(/^First call `lor work begin ([0-9a-f-]{36}) --version ([1-9][0-9]*)`\./);
assert(first && first[1] === task);
const options = /** @type {const} */ ({ encoding: 'utf8', timeout: 12000 });
const lor = (...args) => execFileSync('./lor', args, options);
const work = JSON.parse(lor('work', 'begin', task, '--version', first[2]));
assert.equal(work.task_id, task);
const role = lor('page', 'read', 'agent', '--md');
const read = spawnSync('./lor', ['context', '--task', task, '--md'], options);
assert.equal(read.signal, null);
assert.equal(read.status, blocked ? 6 : 0, read.stderr);
if (blocked) {
  assert.equal(read.stdout, '');
  assert.match(read.stderr, /context.*operator/i);
}
lor('work', 'ask', work.id, 'Hold this fictional work');
const record = { prompt, work, role, context: read.stdout, diagnostic: read.stderr, args };
writeFileSync('record.json', JSON.stringify(record), { flag: 'wx', mode: 0o600 });
