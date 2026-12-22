import assert from 'node:assert/strict';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { assistantRole } from '../../runner/launch.mjs';

// The compiled API, queue trigger, runner and lor CLI are real. Only the final
// t3 command is a fixture. Never execute text from its command or stdin.
export async function ticket(h, task, suffix, include, exclude, blocked = false) {
  const { env, app, root, run } = h;
  assert.equal(app, '/app');
  assert.equal(env.LOR_NO_JOBS, '1');
  assert.equal(env.LOR_PORT, '3987');
  assert.match(suffix, /^[a-z-]+$/);
  assert.match(task, /^[0-9a-f-]{36}$/);
  const folder = root + '/worker-' + suffix;
  await mkdir(folder, { mode: 0o700 });
  await symlink(app + '/cli/lor.mjs', folder + '/lor');
  const options = { PATH: folder + ':' + env.PATH, LOR_ASSISTANT_DIR: folder,
    LOR_ENV_FILE: folder + '/options', LOR_THREAD: 'fictional-' + suffix };
  // The launcher deliberately drops the process token. Its child inherits
  // only the path of a fixture file and the local test port.
  await writeFile(options.LOR_ENV_FILE, 'LOR_AGENT_TOKEN=' + env.LOR_AGENT_TOKEN + '\n', { flag: 'wx', mode: 0o600 });
  await writeFile(folder + '/expected.json', JSON.stringify({ task, blocked }), { flag: 'wx', mode: 0o600 });
  await writeFile(folder + '/t3', '#!/bin/sh\nexec /runtime/node /app/tests/installed-release/worker.mjs "$@"\n',
    { mode: 0o700, flag: 'wx' });
  const call = (...args) => run(folder + '/lor', args, { options });
  call('task', 'queue', task);
  run('bash', ['runner/work.sh'], { options });
  const { prompt, work, role, context, diagnostic, args } = JSON.parse(await readFile(folder + '/record.json', 'utf8'));
  assert(prompt.includes(assistantRole));
  assert(prompt.includes('lor work begin ' + task + ' --version ' + work.version));
  assert(prompt.includes('lor context --task ' + task + ' --md'));
  assert.equal(work.id, task);
  assert.equal(work.worker_thread, options.LOR_THREAD);
  assert.equal(role, call('page', 'read', 'agent', '--md'));
  assert.match(role, /Fictional agent/);
  if (!blocked) assert.match(context, /Fictional agent/);
  for (const phrase of include) assert(context.includes(phrase), 'missing assignment context: ' + phrase);
  for (const hidden of exclude) assert(!JSON.stringify({ prompt, work, role, context, diagnostic, args }).includes(hidden),
    'unavailable note in worker input');
  const [outcome] = await h.db()`SELECT state,result FROM assistant_work WHERE id=${task}`;
  assert.equal(outcome.state, 'needs_you');
  assert.equal(outcome.result, 'Hold this fictional work');
  // The work left the queue. A second invocation must not start it again.
  run('bash', ['runner/work.sh'], { options });
  return { assigned: task === work.task_id, standingRole: true, currentContext: !blocked, refused: blocked, replayed: false };
}
