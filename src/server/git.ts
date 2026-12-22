// Git on a folder of the owner's, never on this checkout.
import { execFile } from "node:child_process";

export function git(root: string, args: string[], input = ""): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile("git", ["-C", root, ...args], { timeout: 60_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]}: ${stderr.trim() || err.message}`));
      else resolve(stdout);
    });
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
  });
}
