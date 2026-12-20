// Child imports prove unsafe fixture entry points refuse before reading settings.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
const exec = promisify(execFile);
it("refuses unsafe trial and route fixtures before loading a sentinel env or touching the target", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "lor-mixed-guard-"));
  const sentinel = path.join(temp, "sentinel-env"), root = "/tmp/lor-mixed-ui-" + path.basename(temp);
  await writeFile(sentinel, "LOR_PORT=not-a-number\n");
  const environment = { ...process.env, LOR_ENV_FILE: sentinel, LOR_MIXED_UI_ROOT: root };
  try {
    const scripts = [
      `const {installMixedPageTrial}=await import('./scripts/mixed-page-trial.ts'); try { await installMixedPageTrial({}, {topic:{databaseUrl:process.env.LOR_TOPIC_SOURCE_URL},dated:{databaseUrl:process.env.LOR_TOPIC_SOURCE_URL}}); } catch(e) { console.log(e.message); }`,
      `const {default:config}=await import('./scripts/mixed-vite.config.ts'); try { await config({command:'serve'}); } catch(e) { console.log(e.message); }`,
    ];
    for (const script of scripts) {
      const { stdout, stderr } = await exec(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { env: environment });
      expect(stdout).toMatch(/explicit (disposable|synthetic)/); expect(stderr).not.toContain("not-a-number");
    }
    try { await exec(process.execPath, ["--import", "tsx", "tests/mixed-page-writer/browser-fixture.ts", "prepare", root], { env: environment }); throw Error("fixture should refuse"); }
    catch (err) { expect(String((err as { stderr: string }).stderr)).toContain("explicit disposable source required"); }
    expect(await readFile(sentinel, "utf8")).toBe("LOR_PORT=not-a-number\n");
    await expect(stat(root)).rejects.toMatchObject({ code: "ENOENT" });
  } finally { await rm(temp, { recursive: true, force: true }); }
});
