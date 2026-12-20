// Dev-only real-route rehearsal. Never imported by production serving or builds.
import path from "node:path";
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { localDatabase } from "./page-archive.js";
export default defineConfig(async ({ command }) => {
  const url = process.env.LOR_TOPIC_SOURCE_URL ?? "", root = process.env.LOR_MIXED_UI_ROOT ?? "";
  const target = localDatabase(url);
  if (command !== "serve" || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
    process.env.LOR_TEST_SKIP_BOOT !== "1" || process.env.DATABASE_URL !== url || process.env.LOR_TEST_DATABASE_URL !== url ||
    !target.database.endsWith("_test") || target.host !== process.env.PGHOST || !path.isAbsolute(root) ||
    !root.startsWith("/tmp/lor-mixed-ui-") || path.normalize(root) !== root) throw Error("explicit synthetic mixed UI fixture required");
  const { default: base } = await import("../vite.config.js");
  const clients: Plugin = {
    name: "disposable-mixed-clients", enforce: "post",
    transform(source, id) {
      if (!id.replaceAll("\\", "/").endsWith("/src/db/client.ts") || this.environment.name === "client") return;
      return source + `\nconst { installMixedPageTrial } = await import("../../scripts/mixed-page-trial.js");
const { createDatedFiles } = await import("../../scripts/dated-files.js");
const root = process.env.LOR_MIXED_UI_ROOT;
await installMixedPageTrial(sql, { topic: { databaseUrl: process.env.LOR_TOPIC_SOURCE_URL, repository: root + "/topic" },
 dated: { databaseUrl: process.env.LOR_TOPIC_SOURCE_URL, repository: root + "/journal", prefix: "Journal",
 files: createDatedFiles({ repository: root + "/journal", prefix: "Journal" }) } });\n`;
    },
  };
  return mergeConfig(base, { envDir: false, cacheDir: path.join(root, "vite-cache"), plugins: [clients],
    resolve: { dedupe: ["react", "react-dom"] },
    optimizeDeps: { noDiscovery: true, include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-router > @tanstack/react-store"] },
    server: { host: "127.0.0.1", port: 3985, strictPort: true, hmr: false, watch: { ignored: ["**/.atelier/**"] } } });
});
