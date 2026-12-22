import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

export function fixtureCommands({ root, app, source, repository, env, run, operate }) {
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
  async function killAt(approvalFile, point, action) {
    const child = spawn(process.execPath, ['--import', 'tsx', 'tests/installed-release/admission-worker.mjs',
      repository, approvalFile, point, action], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const logs = [];
    child.stdout.on('data', b => logs.push(b)); child.stderr.on('data', b => logs.push(b));
    const exit = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
    let deadline;
    try {
      await Promise.race([
        new Promise(resolve => child.once('message', resolve)).then(message => {
          assert.deepEqual(message, { point });
        }),
        exit.then(result => { throw Error('Publisher stopped before checkpoint: ' + JSON.stringify(result) + Buffer.concat(logs)); }),
        new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Publisher checkpoint deadline')), 20_000); }),
      ]);
      child.kill('SIGKILL');
      assert.equal((await exit).signal, 'SIGKILL');
    } finally {
      clearTimeout(deadline);
      if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exit; }
    }
  }
  return { api, cli, operator, origin, options, json, killAt };
}
