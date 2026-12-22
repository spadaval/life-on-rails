// postgres.js client over the Unix socket (peer auth, no password).
// postgres.js treats an empty URL host as TCP localhost, where peer auth does
// not apply, so the socket directory is always passed explicitly.
export interface DbOptions {
  host: string;
  database: string;
  username?: string;
}

export function parseDatabaseUrl(raw: string): DbOptions {
  const u = new URL(raw);
  const database = decodeURIComponent(u.pathname.replace(/^\//, "") || "life_on_rails");
  const host = u.hostname || u.searchParams.get("host") || "/var/run/postgresql";
  const username = decodeURIComponent(u.username || "");
  return { host, database, ...(username ? { username } : {}) };
}
