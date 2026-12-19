import { createHmac } from "node:crypto";
import path from "node:path";
import { env } from "./env.js";

// Delivered only by the client POST, never a loader or GET. Domain separation
// gives each configured folder its own key without exposing the operator secret.
export function notebookDraftKey() {
  const secret = env.LOR_NOTEBOOK_DRAFT_SECRET;
  const folder = env.LOR_NOTEBOOK_DIR;
  if (!/^[a-f0-9]{64}$/i.test(secret) || !path.isAbsolute(folder) || folder.split("/").includes("..") || path.resolve(folder) === "/") {
    return { enabled: false } as const;
  }
  const derive = (purpose: string) => createHmac("sha256", Buffer.from(secret, "hex"))
    .update(`lor-notebook-draft:v1:${purpose}\0${path.resolve(folder)}`).digest("base64");
  return { enabled: true, key: derive("key"), scope: derive("scope").replaceAll("/", "_").replaceAll("+", "-").replaceAll("=", "") } as const;
}
