// Node 22 offline operator entry. No env-file or application settings are read.
import { tsImport } from "tsx/esm/api";
try {
  const [command, ...args] = process.argv.slice(2), flags = new Map();
  if (!["verify", "restore", "validate"].includes(command) || args.length % 2) throw Error("usage");
  for (let i = 0; i < args.length; i += 2) {
    if (!["--source", "--database-url", "--repository", "--confirmation"].includes(args[i]) || flags.has(args[i]) || !args[i + 1]) throw Error("usage");
    flags.set(args[i], args[i + 1]);
  }
  const get = name => { if (!flags.has(name)) throw Error("usage"); return flags.get(name); };
  process.env.LOR_ENV_FILE = "/dev/null"; process.env.LOR_NO_JOBS = "1"; process.env.LOR_TEST_SKIP_BOOT = "1"; process.umask(0o077);
  const api = await tsImport("./page-backup.ts", import.meta.url), source = get("--source");
  if (command === "verify") { if (flags.size !== 1) throw Error("usage"); await api.verifyPageBackup(source); }
  else {
    const options = { databaseUrl: get("--database-url"), repository: get("--repository") };
    if (command === "restore") { if (flags.size !== 4) throw Error("usage"); await api.restorePageBackup(source, options, get("--confirmation")); }
    else { if (flags.size !== 3) throw Error("usage"); await api.validatePageBackup(source, options); }
  }
  process.stdout.write(`page backup ${command} ok\n`);
} catch (error) {
  process.stderr.write(error?.code === "page-backup-locale-refused"
    ? "page backup refused: dump encoding or locale is unsupported or differs from the target; inspect the trusted dump and provision a compatible empty database; see docs/page-backup.md\n"
    : "page backup refused: verify arguments, complete set and empty private restore targets; see docs/page-backup.md\n"); process.exitCode = 1;
}
