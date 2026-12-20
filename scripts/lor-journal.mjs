#!/usr/bin/env node
// Only an intentionally installed symlink reads normal LoR configuration.
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { tsImport } from "tsx/esm/api";

const help = `lor-journal status
lor-journal review days/YYYY-MM-DD|weeks/YYYY-wWW
lor-journal import SLUG --base N --digest SHA256
lor-journal claim SLUG --base N --session ID
lor-journal release SLUG --session ID

Save and close the editor before importing or releasing ownership.
Source checkout: node scripts/lor-journal.mjs --test-config /absolute/fixture.json COMMAND
The test config must explicitly name a temporary synthetic vault and a local _test socket database.
`;

try {
  let args = process.argv.slice(2);
  if (args.length === 0 || args.length === 1 && ["help", "--help"].includes(args[0])) {
    process.stdout.write(help);
  } else {
    const installed = lstatSync(process.argv[1]).isSymbolicLink();
    let config;
    let command = ["lor-journal"];
    if (!installed) {
      if (args[0] !== "--test-config" || !path.isAbsolute(args[1] ?? "") ||
          process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
          process.env.LOR_TEST_SKIP_BOOT !== "1") throw new Error("source checkout requires explicit synthetic test configuration and disabled jobs/env/boot");
      const file = args[1];
      const temporary = realpathSync(tmpdir()) + path.sep;
      if (!realpathSync(file).startsWith(temporary)) throw new Error("test configuration must be temporary");
      config = JSON.parse(readFileSync(file, "utf8"));
      if (config.synthetic !== true || typeof config.LOR_DATED_REPOSITORY !== "string" ||
          !realpathSync(config.LOR_DATED_REPOSITORY).startsWith(temporary) ||
          config.DATABASE_URL !== process.env.DATABASE_URL || config.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL) {
        throw new Error("test configuration requires a temporary synthetic vault and matching test database URLs");
      }
      command = [process.execPath, realpathSync(process.argv[1]), "--test-config", file];
      args = args.slice(2);
    } else {
      // Parse data, never source shell. Other LoR settings are neither imported nor printed.
      const file = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
      const settings = parseEnv(readFileSync(file, "utf8"));
      config = Object.fromEntries(["LOR_DATED_MODE", "LOR_DATED_REPOSITORY", "LOR_DATED_PREFIX", "DATABASE_URL"]
        .map(key => [key, process.env[key] ?? settings[key]]));
    }
    // Page helpers lazily import the application's clock. Never let that import load settings or boot jobs.
    process.env.LOR_ENV_FILE = "/dev/null";
    process.env.LOR_NO_JOBS = "1";
    process.env.LOR_TEST_SKIP_BOOT = "1";
    const { journal, JournalError } = await tsImport("./lor-journal.ts", import.meta.url);
    try {
      process.stdout.write(await journal(args, config, command, !installed));
    } catch (error) {
      // Core failures can contain page bodies or OS paths. Never forward arbitrary messages/details.
      process.stderr.write(`lor-journal: ${error instanceof JournalError ? error.message : "file or writer check refused; retain drafts and use the dated-writer runbook"}\n`);
      process.exitCode = 1;
    }
  }
} catch {
  process.stderr.write("lor-journal: configuration or invocation refused; use --help. Source commands require --test-config and disabled jobs/env/boot.\n");
  process.exitCode = 1;
}
