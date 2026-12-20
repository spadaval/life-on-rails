// Record the actual source, rehearsal and compiled bytes before sandbox entry.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises';
const [output] = process.argv.slice(2);
async function inventory(roots) {
  const files = [];
  async function visit(name) {
    const st = await lstat(name);
    if (st.isDirectory()) for (const child of (await readdir(name)).sort()) await visit(name + '/' + child);
    else {
      if (!st.isFile()) throw Error('Release inputs must be regular files: ' + name);
      files.push({ path: name, sha256: createHash('sha256').update(await readFile(name)).digest('hex') });
    }
  }
  for (const root of roots) await visit(root);
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return { sha256: createHash('sha256').update(JSON.stringify(files)).digest('hex'), files };
}
const record = {
  source: await inventory(['src', 'scripts', 'runner', 'cli', 'drizzle', 'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts']),
  rehearsal: await inventory(['tests/installed-release']),
  bundle: await inventory(['dist']),
  runtime: { node: process.version, postgres: execFileSync('initdb', ['--version'], { encoding: 'utf8' }).trim(),
    chrome: execFileSync('/usr/bin/google-chrome', ['--version'], { encoding: 'utf8' }).trim() },
};
await writeFile(output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
