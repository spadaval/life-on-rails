import postgres from "postgres";
import { env } from "../server/env.js";
import { parseDatabaseUrl } from "./connectionOptions.js";
export { parseDatabaseUrl, type DbOptions } from "./connectionOptions.js";

export function connect(url: string, max = 5): postgres.Sql {
  const opts = parseDatabaseUrl(url);
  return postgres({
    host: opts.host,
    database: opts.database,
    ...(opts.username ? { username: opts.username } : {}),
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  });
}

export const sql = connect(env.DATABASE_URL);

export type Sql = postgres.Sql;
/** A transaction handle, or the pool itself: helpers accept either. */
export type Tx = postgres.TransactionSql | postgres.Sql;
