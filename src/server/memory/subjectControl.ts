// A database locator is trusted only when supplied by the caller, never by a control row.
import { sql, type Sql } from "../../db/client.js";
import { env } from "../env.js";
import type postgres from "postgres";
import { checkConnection, localDatabase } from "../../../scripts/page-archive.js";
import { fingerprint } from "../../../scripts/dated-contract.js";
import { discoverTopicEvidence } from "../../../scripts/topic-admission.js";
import { topicGuardsEnabled } from "../../../scripts/page-writer-core.js";
import { Refused } from "../errors.js";

const locations = new WeakMap<Sql, string>();
export function registerSubjectLocation(db: Sql, url: string | undefined) {
  if (db !== sql && url) locations.set(db, url);
  return () => { if (db !== sql) locations.delete(db); };
}

/** Caller owns the topic advisory lock. checkConnection probes PG18 on a separate
 * socket, never on a second slot in the caller's pool. Disk is not an authority here. */
export async function verifySubjectControl(db: Sql, tx: postgres.TransactionSql) {
  const url = db === sql ? env.DATABASE_URL : locations.get(db);
  const refusal = () => new Refused("topic-writer-unavailable", "the installed subject links could not be verified");
  if (!url) throw refusal();
  const target = localDatabase(url);
  await checkConnection(tx, target);
  const proof = await discoverTopicEvidence(tx);
  if (proof.control.database_identity !== fingerprint(target) || proof.format !== 4 ||
    proof.evidence?.format !== 2 || !proof.control.active || !await topicGuardsEnabled(tx)) throw refusal();
  return { ...proof, evidence: proof.evidence };
}
