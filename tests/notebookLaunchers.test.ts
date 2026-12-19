import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";

test("both UI launchers clear inherited Notebook, Git and draft-secret settings before starting anything", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "lor-notebook-launchers-"));
  try {
    await mkdir(path.join(fixture, "scripts"));
    await mkdir(path.join(fixture, "bin"));
    await mkdir(path.join(fixture, "node_modules/.bin"), { recursive: true });
    const envFile = path.join(fixture, "env");
    await writeFile(envFile, "LOR_NOTEBOOK_DIR=/fiction/Notebook\nLOR_NOTEBOOK_GIT_ROOT=/fiction/repository\nLOR_NOTEBOOK_DRAFT_SECRET=fictional-secret\n", { mode: 0o600 });
    // Stub process and listener commands so this test cannot stop or start a
    // service. Only the launcher's exported environment reaches the probe.
    for (const command of ["pgrep", "ss", "sleep", "curl"]) {
      await writeFile(path.join(fixture, "bin", command), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
    }
    const probe = '#!/bin/sh\nprintf "\\nNOTEBOOK_PROBE=%s:%s:%s:%s\\n" "$LOR_NOTEBOOK_DIR" "$LOR_NOTEBOOK_GIT_ROOT" "$LOR_NOTEBOOK_DRAFT_SECRET" "$LOR_NO_JOBS" >&3\n';
    await writeFile(path.join(fixture, "bin/nohup"), probe, { mode: 0o700 });
    await writeFile(path.join(fixture, "node_modules/.bin/vite"), probe, { mode: 0o700 });
    for (const launcher of ["ui-dev.sh", "ui-server.sh"]) {
      const script = (await readFile(`scripts/${launcher}`, "utf8")).replaceAll("/tmp/lor-ui-server.log", path.join(fixture, "server.log"));
      const target = path.join(fixture, "scripts", launcher);
      await writeFile(target, script);
      // fd 3 keeps the probe output pipe open even under nohup's redirect.
      // execFile waits for it; a guard refusal fails without a blocked reader.
      const { stdout } = await promisify(execFile)("bash", ["-c", 'bash "$1" 3>&1', "probe", target], { env: {
        ...process.env, PATH: `${fixture}/bin:${process.env.PATH}`, LOR_ENV_FILE: envFile,
        LOR_NOTEBOOK_DIR: "/fiction/Notebook", LOR_NOTEBOOK_GIT_ROOT: "/fiction/repository", LOR_NOTEBOOK_DRAFT_SECRET: "fictional-secret",
        LOR_UI_DEV_PORT: "3899",
      }, timeout: 10_000 });
      expect(stdout).toContain("NOTEBOOK_PROBE=:::1");
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
