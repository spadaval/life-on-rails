import archive from "./vitest.page-archive.config.js";
import { defineConfig } from "vitest/config";

// This destructive rehearsal requires a third disposable database.
// Keep its .trial.ts files out of both the pure and two-database test globs.
export default defineConfig({
  test: { ...archive.test, include: ["tests/remaining-wiki/**/*.trial.ts"] },
});
