// Drive the actual timer scripts without starting threads or touching the live queue.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function launch(job: string, scenario = "ok") {
  const home = mkdtempSync(path.join(tmpdir(), "lor-runner-"));
  homes.push(home);
  mkdirSync(path.join(home, "google/assistant"), { recursive: true });
  const stub = (name: string, body: string) =>
    writeFileSync(path.join(home, name), "#!/bin/bash\nset -eu\n" + body, { mode: 0o755 });
  writeFileSync(path.join(home, "calls"), "");
  stub("lor", `
    echo "$* $LOR_THREAD" >> "$HOME/calls"
    case "$*" in
      "work reserve") echo '{"work":{"title":"A task","id":"t1","version":2}}' ;;
      "mail pending") echo '{"due":true,"text":"Test mail","messages":[{"gmail_id":"abc"},{"gmail_id":"def"}],"observation_ids":["one","two"]}' ;;
    esac
  `);
  stub("t3", `
    echo "$* $PWD" >> "$HOME/calls"
    cat > "$HOME/prompt"
    echo '{"threadId":"thread1"}'
  `);
  stub("codex", `
    echo "$* $LOR_THREAD" >> "$HOME/calls"
    grep -q 'Test mail' || exit 2
    while [[ $1 != --output-last-message ]]; do shift; done
    echo "handled: abc unknown" > "$2"
    echo '{"type":"thread.started","thread_id":"session1"}'
    echo '{"type":"item.completed","item":{"type":"agent_message","text":"handled: def"}}'
    if [[ $SCENARIO != no-tool ]]; then
      echo '{"type":"item.completed","item":{"type":"command_execution","status":"completed","exit_code":0}}'
    fi
    if [[ $SCENARIO == incomplete ]]; then exit 0; fi
    echo '{"type":"turn.completed"}'
    if [[ $SCENARIO == failed ]]; then exit 1; fi
  `);
  const run = spawnSync(`runner/${job}.sh`, {
    encoding: "utf8",
    env: { HOME: home, PATH: home + ":/usr/bin:/bin", LOR_THREAD: "", SCENARIO: scenario },
  });
  const prompt = job === "work" ? readFileSync(path.join(home, "prompt"), "utf8") : "";
  return { ...run, prompt, calls: readFileSync(path.join(home, "calls"), "utf8") };
}

it.each(["brief", "nightly", "work"])("%s pins the scheduled T3 thread to Astra", (job) => {
  const run = launch(job);
  expect(run.status, run.stderr).toBe(0);
  expect(run.calls).toContain("thread start . --provider codex --model gpt-6.3-astra ");
  expect(run.calls).toContain("/google/assistant");
  if (job === "work") {
    expect(run.calls).toContain("work interrupted t1");
    expect(run.calls).not.toContain("work begin");
    expect(run.prompt).toContain("lor work begin t1 --version 2");
    expect(run.prompt).toContain("lor page read agent --md");
  }
  else expect(run.calls).toContain("--wait");
});

it("uses headless Astra and acknowledges only batch IDs named in its final reply", () => {
  const run = launch("mail");
  expect(run.status, run.stderr).toBe(0);
  expect(run.calls).toMatch(/exec --model gpt-6\.3-astra .* codex:[a-f0-9-]+/);
  expect(run.stderr).toContain("session session1");
  expect(run.calls).toContain("mail done one runner:mail");
  expect(run.calls).not.toContain("two");
});

it.each(["no-tool", "incomplete", "failed"])("leaves mail queued after a %s run", (scenario) => {
  const run = launch("mail", scenario);
  expect(run.status).toBeGreaterThan(0);
  expect(run.calls).toContain("exec --model");
  expect(run.calls).not.toContain("mail done");
});
