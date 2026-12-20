#!/usr/bin/env node
// Only an intentionally installed symlink reads operator settings.
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { tsImport } from "tsx/esm/api";

const help = `lor-topic status
lor-topic review SLUG
lor-topic import SLUG --base N --digest SHA256 --installation UUID --ack SHA256
lor-topic claim SLUG --base N --session ID
lor-topic release SLUG --session ID

Save and close the editor before importing or releasing ownership.
Use an enrolled topic or an operator-admitted note's original slug.
This helper never admits a page or resumes a pending admission.
Source checkout: node scripts/lor-topic.mjs --test-config /absolute/fixture.json COMMAND
The test config must select a temporary synthetic vault and local _test socket database.
`;

try {
  let args = process.argv.slice(2);
  if (!args.length || args.length === 1 && ["help", "--help"].includes(args[0])) {
    process.stdout.write(help);
  } else {
    const installed = lstatSync(process.argv[1]).isSymbolicLink();
    let config, invocation = ["lor-topic"];
    if (!installed) {
      if (args[0] !== "--test-config" || !path.isAbsolute(args[1] ?? "") ||
          process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
          process.env.LOR_TEST_SKIP_BOOT !== "1") throw Error("explicit synthetic configuration required");
      const file = args[1], temporary = realpathSync(tmpdir()) + path.sep;
      if (!realpathSync(file).startsWith(temporary)) throw Error("temporary configuration required");
      config = JSON.parse(readFileSync(file, "utf8"));
      if (config.synthetic !== true || typeof config.LOR_TOPIC_REPOSITORY !== "string" ||
          !realpathSync(config.LOR_TOPIC_REPOSITORY).startsWith(temporary) ||
          config.DATABASE_URL !== process.env.DATABASE_URL || config.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL)
        throw Error("matching synthetic installation required");
      invocation = [process.execPath, realpathSync(process.argv[1]), "--test-config", file];
      args = args.slice(2);
    } else {
      const file = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
      let settings = {};
      try { settings = parseEnv(readFileSync(file, "utf8")); }
      catch (error) { if (process.env.LOR_ENV_FILE !== undefined || error.code !== "ENOENT") throw error; }
      // Parse data, never source shell, and never import unrelated operator settings.
      config = Object.fromEntries(["LOR_TOPIC_MODE", "LOR_TOPIC_REPOSITORY", "LOR_TOPIC_PREFIX", "DATABASE_URL"]
        .map(key => [key, process.env[key] ?? settings[key]]));
    }
    // Lazy page helpers must never load app settings or start jobs.
    process.env.LOR_ENV_FILE = "/dev/null";
    process.env.LOR_NO_JOBS = "1";
    process.env.LOR_TEST_SKIP_BOOT = "1";
    const { topic, TopicError } = await tsImport("./lor-topic.ts", import.meta.url);
    try { process.stdout.write(await topic(args, config, invocation, !installed)); }
    catch (error) {
      // Storage failures may contain bodies, credentials or OS paths. Print only our own diagnostics.
      process.stderr.write(`lor-topic: ${error instanceof TopicError ? error.message : "file or writer check refused; retain drafts and use docs/installed-topic-writer.md"}\n`);
      process.exitCode = 1;
    }
  }
} catch {
  process.stderr.write("lor-topic: configuration or invocation refused; use --help. Source commands require --test-config and disabled jobs/env/boot.\n");
  process.exitCode = 1;
}
