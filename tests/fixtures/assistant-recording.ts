import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface Recording {
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  prompt: string;
  busy: boolean;
}

export function recordingHome() {
  const home = mkdtempSync(path.join(tmpdir(), "lor-assistant-recording-"));
  const original = path.join(home, "google/assistant");
  const destination = path.join(home, "new workspace");
  const bin = path.join(home, "bin");
  const envFile = path.join(home, ".config/life-on-rails/env");
  for (const dir of [original, destination, bin, path.dirname(envFile)]) mkdirSync(dir, { recursive: true });
  const bridge = path.resolve("tests/fixtures/assistant-process.ts");
  const loader = path.resolve("node_modules/tsx/dist/loader.mjs");
  writeFileSync(path.join(home, "recordings"), "");
  writeFileSync(path.join(home, "busy"), "true");
  const t3 = path.join(bin, "t3");
  writeFileSync(t3, `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const home = process.env.HOME;
const prompt = readFileSync(0, 'utf8');
appendFileSync(home + '/recordings', JSON.stringify({args, prompt, cwd:process.cwd(), env:process.env, busy:readFileSync(home+'/busy','utf8') === 'true'}) + '\\n');
const claim = prompt.match(/^First call \x60lor work begin (\\S+) --version (\\d+)\x60/);
if (claim) {
  function work(...args) {
    const r = spawnSync(process.execPath, ['--import', ${JSON.stringify(loader)}, ${JSON.stringify(bridge)}, 'work', ...args], {encoding:'utf8', env:process.env});
    if (r.status !== 0) { process.stderr.write(r.stderr); process.exit(r.status ?? 1); }
  }
  work('begin', claim[1], '--version', claim[2]);
  work('finish', claim[1], 'Fictional work completed');
}
console.log(JSON.stringify(args[1] === 'send' ? {queued:true} : {threadId:'recording-thread'}));
`, { mode: 0o755 });
  writeFileSync(path.join(bin, "codex"), `#!${process.execPath}
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const home = process.env.HOME;
appendFileSync(home + '/recordings', JSON.stringify({args, prompt:readFileSync(0,'utf8'), cwd:process.cwd(), env:process.env, busy:true}) + '\\n');
writeFileSync(args[args.indexOf('--output-last-message')+1], 'handled: fictionalmail');
console.log(JSON.stringify({type:'thread.started',thread_id:'fictional-session'}));
console.log(JSON.stringify({type:'item.completed',item:{type:'command_execution',status:'completed'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
  writeFileSync(path.join(bin, "lor"), `#!/bin/bash\nexec '${process.execPath}' --import '${loader}' '${bridge}' "$@"\n`, { mode: 0o755 });
  const recordings = (): Recording[] => readFileSync(path.join(home, "recordings"), "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { home, original, destination, bin, envFile, t3, bridge, loader, recordings };
}
