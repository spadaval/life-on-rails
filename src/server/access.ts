// Who may use each of lor-web's off-box listeners (lor-j3py). scripts/serve.mjs
// wires these; nothing here opens a socket or reads the environment.
//
//   tailscaleGate   127.0.0.1:3848, behind `tailscale serve`: the owner's Tailscale login.
//   cloudflareGate  127.0.0.1:3851, behind `cloudflared`: a Cloudflare Access JWT.
//   lanBackup       the home network: the WhatsApp backup upload and nothing else.
//
// Each listener trusts only its own proxy's proof of identity, and each fails
// closed: no header, a bad header, or the other proxy's header is a 403.
//
// scripts/serve.mjs imports this file as it is, through Node's type stripping.
// So it imports nothing but node: builtins and uses only syntax that erases
// (no enums, no parameter properties).
import { createHmac, createPublicKey, timingSafeEqual, verify as verifySignature } from "node:crypto";
import type { KeyObject, webcrypto } from "node:crypto";
import { isIP } from "node:net";

type JsonWebKey = webcrypto.JsonWebKey;

type Next = () => Response | Promise<Response>;
export type Gate = (request: Request, next: Next) => Response | Promise<Response>;

const text = (status: number, body: string) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
const forbidden = (request?: Request) => request && new URL(request.url).pathname === "/device/notes/v1"
  ? Response.json({ error: { code: "forbidden", message: "Use the LoR app to make this change." } },
    { status: 403, headers: { "Cache-Control": "no-store" } })
  : text(403, "forbidden\n");
const notFound = () => text(404, "not found\n");

/**
 * A path as the app might read it: percent-decoded, lower case, runs of slashes
 * collapsed and trailing ones dropped. Null when it does not decode. Only the
 * refusals below use it, so that no spelling of a refused path gets through;
 * what is allowed is matched on the path as sent.
 */
export function canonicalPath(pathname: string): string | null {
  let p: string;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  p = p.toLowerCase().replace(/\/{2,}/g, "/");
  return p.length > 1 ? p.replace(/\/+$/, "") || "/" : p;
}

const BACKUP = "/device/whatsapp-backup";

/** True for the WhatsApp backup upload under any spelling, and for a path that does not decode. */
export function isBackupPath(pathname: string): boolean {
  const p = canonicalPath(pathname);
  return p === null || p === BACKUP || p.startsWith(`${BACKUP}/`);
}

const isApiPath = (pathname: string) => {
  const p = canonicalPath(pathname);
  return p === null || p === "/api" || p.startsWith("/api/");
};

/** What a Service Token may reach: the phone's endpoints, and nothing of the web UI. */
export const isDevicePath = (pathname: string) => pathname.startsWith("/device/") || pathname === "/ingest";

// ---------------------------------------------------------------------------
// Tailscale Serve
// ---------------------------------------------------------------------------

/**
 * The `:3848` listener. Serve attaches `Tailscale-User-Login`; it must be the
 * owner's. A Cloudflare header counts for nothing here. The backup never goes
 * this way (it could be cellular), and `/api/` is for this box only.
 */
export function tailscaleGate(owner: string): Gate {
  const want = owner.trim().toLowerCase();
  return (request, next) => {
    const login = (request.headers.get("tailscale-user-login") || "").trim().toLowerCase();
    if (!want || login !== want) return forbidden(request);
    const { pathname } = new URL(request.url);
    if (isBackupPath(pathname)) return forbidden();
    if (isApiPath(pathname)) return notFound();
    return next();
  };
}

// ---------------------------------------------------------------------------
// Cloudflare Access
// ---------------------------------------------------------------------------

export type AccessClaims = { [claim: string]: unknown };
export type Jwks = { keys: (JsonWebKey & { kid?: string })[] };

export type AccessConfig = {
  /** The Zero Trust team name: the `<team>` of `<team>.cloudflareaccess.com`. */
  team: string;
  /** The Access application's audience tag. */
  aud: string;
  /** Fetches the team's signing keys; the default asks Cloudflare. */
  fetchJwks?: (url: string) => Promise<Jwks>;
  /** Milliseconds since the epoch; the default is the clock. */
  now?: () => number;
};

/** The least time between two key fetches, so a stream of unknown `kid`s cannot make LoR hammer Cloudflare. */
export const JWKS_MIN_REFRESH_MS = 10_000;
/** How long a fetched JWKS stays trusted before a refresh is required (even for known `kid`s). */
export const JWKS_MAX_AGE_MS = 3_600_000;
/** How far ahead of our clock a token's `nbf` may be. */
const NBF_LEEWAY_S = 60;

export const accessIssuer = (team: string) => `https://${team}.cloudflareaccess.com`;
export const accessCertsUrl = (team: string) => `${accessIssuer(team)}/cdn-cgi/access/certs`;

/** A team name is one DNS label. Anything else would put the key fetch on a host of the caller's choosing. */
export const isTeamName = (team: string) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(team);

async function fetchJwksFromCloudflare(url: string): Promise<Jwks> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return (await res.json()) as Jwks;
}

const b64url = (s: string) => Buffer.from(s, "base64url");

function parseJson(segment: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(b64url(segment).toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * A verifier for one Access application's `Cf-Access-Jwt-Assertion` tokens.
 * `verify` answers the token's claims, or null for anything short of a token
 * that is RS256-signed by one of the team's current keys, issued by the team,
 * meant for this application, and inside its `nbf`..`exp` window.
 *
 * Keys are kept in memory by `kid`. A token naming a `kid` we do not hold
 * makes us fetch the set again (Cloudflare rotates keys), at most once per
 * JWKS_MIN_REFRESH_MS. If the fetch fails, the token is refused.
 */
export function accessVerifier(config: AccessConfig): { verify: (token: string) => Promise<AccessClaims | null> } {
  if (!isTeamName(config.team)) throw new Error(`LOR_CF_ACCESS_TEAM must be the team name alone, like "myteam": got ${JSON.stringify(config.team)}`);
  if (!config.aud) throw new Error("LOR_CF_ACCESS_AUD is empty");
  const issuer = accessIssuer(config.team);
  const certsUrl = accessCertsUrl(config.team);
  const fetchJwks = config.fetchJwks ?? fetchJwksFromCloudflare;
  const now = config.now ?? Date.now;

  let keys = new Map<string, KeyObject>();
  let fetchedAt = -Infinity;
  let succeededAt = -Infinity;
  let inFlight: Promise<void> | null = null;

  const refresh = (): Promise<void> => {
    inFlight ??= (async () => {
      try {
        const set = await fetchJwks(certsUrl);
        const fresh = new Map<string, KeyObject>();
        for (const jwk of set.keys ?? []) {
          if (!jwk.kid || jwk.kty !== "RSA") continue;
          try {
            fresh.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
          } catch {
            // One unreadable key does not cost us the others.
          }
        }
        keys = fresh;
        succeededAt = now();
      } catch {
        // Keep what we hold until JWKS_MAX_AGE_MS expires; once expired, keyFor fails closed.
      } finally {
        fetchedAt = now();
        inFlight = null;
      }
    })();
    return inFlight;
  };

  const keyFor = async (kid: string): Promise<KeyObject | null> => {
    const expired = now() - succeededAt >= JWKS_MAX_AGE_MS;
    const held = !expired ? keys.get(kid) : undefined;
    if (held) return held;
    if (inFlight || now() - fetchedAt >= JWKS_MIN_REFRESH_MS) await refresh();
    if (now() - succeededAt >= JWKS_MAX_AGE_MS) return null;
    return keys.get(kid) ?? null;
  };

  const verify = async (token: string): Promise<AccessClaims | null> => {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [h, p, s] = parts as [string, string, string];
    const header = parseJson(h);
    const claims = parseJson(p);
    if (!header || !claims) return null;
    // RS256 and nothing else: never the token's own choice of "none" or an HMAC.
    if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) return null;
    const key = await keyFor(header.kid);
    if (!key) return null;
    let signed = false;
    try {
      signed = verifySignature("RSA-SHA256", Buffer.from(`${h}.${p}`), key, b64url(s));
    } catch {
      return null;
    }
    if (!signed) return null;

    if (claims.iss !== issuer) return null;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(config.aud)) return null;
    const seconds = now() / 1000;
    if (typeof claims.exp !== "number" || claims.exp <= seconds) return null;
    if (claims.nbf !== undefined && (typeof claims.nbf !== "number" || claims.nbf > seconds + NBF_LEEWAY_S)) return null;
    return claims;
  };

  return { verify };
}

export type AccessIdentity = { kind: "owner"; email: string } | { kind: "service"; id: string };

/**
 * Who a verified token is, or null when it is neither the owner nor the one
 * Service Token. A person's token carries `email`; a Service Token's carries
 * none, and its client id as `common_name`. With `serviceId` empty no Service
 * Token is accepted.
 */
export function accessIdentity(claims: AccessClaims, owner: string, serviceId: string): AccessIdentity | null {
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (email) {
    const want = owner.trim().toLowerCase();
    return want && email === want ? { kind: "owner", email } : null;
  }
  if ("email" in claims && claims.email !== "") return null;
  const cn = typeof claims.common_name === "string" ? claims.common_name : "";
  return serviceId && cn === serviceId ? { kind: "service", id: cn } : null;
}

/**
 * The `:3851` listener. Every request must carry Cloudflare Access's signed
 * token. `Tailscale-User-Login` counts for nothing here and is removed before
 * the app sees the request, so nothing behind this gate can mistake it for an
 * identity. The backup is refused before anything else is looked at: it never
 * crosses Cloudflare's edge. The owner reaches the UI, `/lab/` and the phone's
 * endpoints; the Service Token reaches the phone's endpoints only.
 */
export function cloudflareGate(opts: { verify: (token: string) => Promise<AccessClaims | null>; owner: string; serviceId: string }): Gate {
  return async (request, next) => {
    const { pathname } = new URL(request.url);
    if (isBackupPath(pathname)) return forbidden();
    const token = request.headers.get("cf-access-jwt-assertion") || "";
    const claims = token ? await opts.verify(token) : null;
    const who = claims && accessIdentity(claims, opts.owner, opts.serviceId);
    if (!who) return forbidden(request);
    if (isApiPath(pathname)) return notFound();
    if (who.kind === "service" && !isDevicePath(pathname)) return forbidden();
    request.headers.delete("tailscale-user-login");
    return next();
  };
}

// ---------------------------------------------------------------------------
// The LAN-only WhatsApp backup listener
// ---------------------------------------------------------------------------

/** The shortest LOR_LAN_BACKUP_TOKEN accepted. The probe hands anyone on the network an HMAC to guess against, so the token must be long and random. */
export const LAN_TOKEN_MIN = 32;
/** How far the upload's `X-Lor-Backup-Ts` may be from our clock, in seconds. */
export const LAN_TS_WINDOW_S = 300;

function isAllowedLanIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  // 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, and 127.0.0.0/8 (for local testing).
  // Explicitly excludes 0.0.0.0, Tailscale CGNAT 100.64.0.0/10, and public IPv4.
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127;
}

function isAllowedLanIpv6(raw: string): boolean {
  const ip = raw.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (isIP(ip) !== 6) return false;
  if (ip === "::1" || /^0{1,4}(:0{1,4}){6}:0{0,3}1$/.test(ip)) return true;
  // Exclude Tailscale ULA prefix fd7a:115c:a1e0::/48.
  if (ip.startsWith("fd7a:115c:a1e0:")) return false;
  // Allow link-local fe80::/10 and non-Tailscale ULA fc00::/7; excludes ::, 0::0, public IPv6.
  return /^fe[89ab][0-9a-f]:/.test(ip) || /^f[cd][0-9a-f]{2}:/.test(ip);
}

/**
 * Allowlists explicit home LAN (RFC1918 / ULA / link-local) or loopback
 * literal IP addresses for LOR_LAN_BACKUP_BIND, refusing wildcards (0.0.0.0,
 * ::, 0::0, *), Tailscale addresses (100.64.0.0/10, fd7a:115c:a1e0::/48),
 * hostnames, and public IPs.
 */
export function assertLanBind(bind: string): string {
  const trimmed = bind.trim();
  const hasOpen = trimmed.startsWith("[");
  const hasClose = trimmed.endsWith("]");
  if (hasOpen !== hasClose) {
    throw new Error(`LOR_LAN_BACKUP_BIND must be an explicit home LAN or loopback IP address (got ${JSON.stringify(bind)})`);
  }
  const bare = hasOpen ? trimmed.slice(1, -1) : trimmed;
  const v = isIP(bare.split("%")[0] ?? "");
  if (v === 4 && !hasOpen && isAllowedLanIpv4(bare)) return bare;
  if (v === 6 && isAllowedLanIpv6(bare)) return bare;
  throw new Error(`LOR_LAN_BACKUP_BIND must be an explicit home LAN or loopback IP address (got ${JSON.stringify(bind)})`);
}

const hmacHex = (token: string, message: string) => createHmac("sha256", token).update(message, "utf8").digest("hex");

/** The probe's answer: HMAC-SHA256 keyed by the token over the nonce exactly as sent, in lower-case hex. */
export const lanProbeHmac = (token: string, nonce: string) => hmacHex(token, nonce);

/** The upload's signature: HMAC-SHA256 keyed by the token over `<ts>:<contentLength>`, in lower-case hex. */
export const lanUploadSignature = (token: string, ts: string, contentLength: string) => hmacHex(token, `${ts}:${contentLength}`);

function sameHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/**
 * The fetch handler of the LAN listener. It routes two things and 404s the rest.
 *
 * `GET /device/whatsapp-backup/health?nonce=<hex, 16..128 chars>` answers
 * `{ ok, service, hmac }`. The phone checks the hmac before it sends anything,
 * so it uploads only to a box that holds the token. The token itself never
 * travels: this is plain HTTP on the home network.
 *
 * `POST /device/whatsapp-backup` must carry `Content-Length`, `X-Lor-Backup-Ts`
 * (seconds since the epoch, within LAN_TS_WINDOW_S of our clock) and
 * `X-Lor-Backup-Sig`. Missing or malformed is a 401, stale or wrong a 403.
 * A good one goes to `forward` (the app) untouched.
 *
 * What the signature does not cover: the body's bytes. Someone on the home
 * network who records a signed upload can, inside the time window, send a
 * different body of the same length. The backup is encrypted by WhatsApp, so
 * a forged one fails to decrypt; it could still replace that night's file.
 */
export function lanBackup(opts: { token: string; forward: (request: Request) => Response | Promise<Response>; now?: () => number }): (request: Request) => Response | Promise<Response> {
  if (opts.token.length < LAN_TOKEN_MIN) throw new Error(`LOR_LAN_BACKUP_TOKEN must be at least ${LAN_TOKEN_MIN} characters (openssl rand -hex 32)`);
  const now = opts.now ?? Date.now;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  return (request) => {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === `${BACKUP}/health`) {
      const nonce = url.searchParams.get("nonce") ?? "";
      if (!/^[0-9a-f]{16,128}$/i.test(nonce)) return json(400, { error: { code: "bad-nonce", message: "nonce must be 16 to 128 hex characters" } });
      return json(200, { ok: true, service: "lor-lan-backup", hmac: lanProbeHmac(opts.token, nonce) });
    }
    if (request.method === "POST" && url.pathname === BACKUP) {
      const ts = request.headers.get("x-lor-backup-ts") ?? "";
      const sig = request.headers.get("x-lor-backup-sig") ?? "";
      const length = request.headers.get("content-length") ?? "";
      // A chunked body has no length to sign.
      if (!/^\d{1,12}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(sig) || !/^\d{1,15}$/.test(length) || request.headers.has("transfer-encoding")) {
        return json(401, { error: { code: "unsigned", message: "X-Lor-Backup-Ts, X-Lor-Backup-Sig and Content-Length are required" } });
      }
      if (Math.abs(now() / 1000 - Number(ts)) > LAN_TS_WINDOW_S) return json(403, { error: { code: "stale", message: "X-Lor-Backup-Ts is outside the window" } });
      if (!sameHex(sig, lanUploadSignature(opts.token, ts, length))) return json(403, { error: { code: "bad-signature", message: "X-Lor-Backup-Sig does not match" } });
      return opts.forward(request);
    }
    return notFound();
  };
}
