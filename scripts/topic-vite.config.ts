// A dev-only rehearsal using real routes/server functions, no application activation.
import { defineConfig, mergeConfig, type Plugin } from "vite";
import base from "../vite.config.js";

const clients: Plugin = {
  name: "disposable-topic-clients",
  enforce: "post",
  transform(source, id) {
    if (!id.replaceAll("\\", "/").endsWith("/src/db/client.ts") || this.environment.name === "client") return;
    return source + `\nconst { installTopicClients } = await import("../../scripts/topic-clients.js");
await installTopicClients(sql, { databaseUrl: process.env.LOR_TOPIC_SOURCE_URL ?? "", repository: process.env.LOR_TOPIC_REPOSITORY ?? "" });\n`;
  },
};
export default defineConfig(({ command }) => {
  if (command !== "serve" || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
      !process.env.LOR_TOPIC_SOURCE_URL || process.env.DATABASE_URL !== process.env.LOR_TOPIC_SOURCE_URL ||
      process.env.LOR_TEST_DATABASE_URL !== process.env.LOR_TOPIC_SOURCE_URL) {
    throw new Error("only the explicit disposable dev rehearsal may select topic clients");
  }
  return mergeConfig(base, {
    envDir: false,
    plugins: [clients],
    server: { host: "127.0.0.1", port: 3983, strictPort: true, hmr: false, watch: { ignored: ["**/.atelier/**"] } },
  });
});
