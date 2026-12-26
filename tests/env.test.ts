// What the env file may say. env.ts parses it on import, so each value gets a process of its own.
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const read = (value?: string) => {
  const { LOR_CARDS_READ_ONLY: _, ...rest } = process.env;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", 'const { env } = await import("./src/server/env.ts"); console.log(env.LOR_CARDS_READ_ONLY);'], {
    encoding: "utf8", env: { ...rest, LOR_ENV_FILE: "/dev/null", ...(value === undefined ? {} : { LOR_CARDS_READ_ONLY: value }) },
  });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
};

it("LOR_CARDS_READ_ONLY is off unless it is 1, and a value that is neither 0 nor 1 stops the boot", () => {
  expect(read()).toMatchObject({ code: 0, out: "false" });
  expect(read("0")).toMatchObject({ code: 0, out: "false" });
  expect(read("1")).toMatchObject({ code: 0, out: "true" });
  for (const typo of ["", "true", "yes", "2", "01", "1 "]) {
    expect([typo, read(typo)]).toMatchObject([typo, { code: 1, out: "", err: expect.stringContaining("LOR_CARDS_READ_ONLY") }]);
  }
});
