// Legacy explicit dated bootstrap. Normal boot uses the two-group coordinator.
import { env } from "../env.js";
import { Refused } from "../errors.js";
import { initializePageServing } from "./pageServing.js";
export { closePageServing as closeDatedServing } from "./pageServing.js";
export async function initializeDatedServing() {
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL !== env.DATABASE_URL)
    throw new Refused("topic-writer-unavailable", "dated serving requires an explicit matching DATABASE_URL");
  await initializePageServing();
}
