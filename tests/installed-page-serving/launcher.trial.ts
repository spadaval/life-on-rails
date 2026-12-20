// Execute each launcher's actual environment assignment with inherited operator sentinels.
// No launcher, service, build, database command or browser is started.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, it } from "vitest";
const keys = ["LOR_TOPIC_MODE", "LOR_TOPIC_REPOSITORY", "LOR_TOPIC_PREFIX", "LOR_DATED_MODE", "LOR_DATED_REPOSITORY", "LOR_DATED_PREFIX"];
const sentinels = Object.fromEntries(keys.map(k => [k, "fictional-operator-" + k]));
it.each(["scripts/ui-dev.sh", "scripts/ui-server.sh"])("clears all operator paths in %s", file => {
  const source = readFileSync(file, "utf8");
  const assignment = source.match(/^.*LOR_NO_JOBS=1.*LOR_DATED_MODE=.*$/m)![0].trim().replace(/\\$/, "");
  const exportLine = assignment.startsWith("export ") ? assignment : "export " + assignment;
  const result = execFileSync("/bin/bash", ["-c", exportLine + "\n/usr/bin/env"], {
    env: { ...sentinels, PATH: "/usr/bin:/bin", HOME: process.env.HOME, DB_URL: "fictional-test-only" }, encoding: "utf8",
  });
  const actual = Object.fromEntries(result.trim().split("\n").map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
  for (const key of keys) expect(actual[key]).toBe("");
});
it("verify-lor overrides inherited and caller-supplied settings at spawn", () => {
  const source = readFileSync(".claude/skills/verify-lor/verify.mjs", "utf8");
  const expression = source.match(/env: (\{ \.\.\.base, \.\.\.env, LOR_DATED_MODE:.*?\}), input/)!;
  const actual = vm.runInNewContext("(" + expression[1] + ")", { base: sentinels, env: sentinels });
  for (const key of keys) expect(actual[key]).toBe("");
});
