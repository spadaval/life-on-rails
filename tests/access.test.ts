// Who may use lor-web's off-box listeners (lor-j3py): the Tailscale Serve port
// (:3848), cloudflared's port (:3851) and the LAN-only WhatsApp backup port
// (:3850). The gates are the real ones from src/server/access.ts, in front of a
// stand-in app that answers 299 and records what reached it. Tokens are signed
// here with a throwaway RSA key; nothing asks Cloudflare.
import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { request as httpRequest } from "node:http";
import { serve } from "srvx";
import { afterAll, describe, expect, it } from "vitest";
import {
  JWKS_MAX_AGE_MS,
  JWKS_MIN_REFRESH_MS,
  LAN_TS_WINDOW_S,
  accessCertsUrl,
  accessIdentity,
  accessVerifier,
  assertLanBind,
  canonicalPath,
  cloudflareGate,
  isBackupPath,
  isDevicePath,
  lanBackup,
  lanProbeHmac,
  lanUploadSignature,
  tailscaleGate,
} from "../src/server/access.js";
import type { Gate, Jwks } from "../src/server/access.js";

const TEAM = "lor-test";
const ISS = `https://${TEAM}.cloudflareaccess.com`;
const AUD = "aud-of-the-lor-application";
const OWNER = "owner@example.com";
const SERVICE = "0123456789abcdef.access";
const NOW = 1_800_000_000_000;
const nowS = NOW / 1000;

type Pair = { kid: string; privateKey: KeyObject; jwk: Jwks["keys"][number] };
function pair(kid: string): Pair {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" } };
}
const K1 = pair("key-1");
const K2 = pair("key-2");
const STRANGER = pair("key-1"); // the right kid, someone else's key

const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function jwt(claims: Record<string, unknown>, key: Pair = K1, header: Record<string, unknown> = {}): string {
  const body = `${enc({ alg: "RS256", kid: key.kid, typ: "JWT", ...header })}.${enc(claims)}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(key.privateKey).toString("base64url")}`;
}
const base = { iss: ISS, aud: [AUD], iat: nowS - 10, nbf: nowS - 10, exp: nowS + 600 };
const ownerJwt = (over: Record<string, unknown> = {}, key?: Pair) => jwt({ ...base, email: OWNER, sub: "user-1", type: "app", ...over }, key);
const serviceJwt = (over: Record<string, unknown> = {}, key?: Pair) => jwt({ ...base, common_name: SERVICE, sub: "", type: "app", ...over }, key);

/** A verifier whose key fetch is a counted stand-in serving `keys`, on a clock the test moves. */
function verifier(keys: Pair[] = [K1]) {
  const state = { keys, fetches: 0, urls: [] as string[], fail: false, now: NOW };
  const v = accessVerifier({
    team: TEAM,
    aud: AUD,
    now: () => state.now,
    fetchJwks: async (url) => {
      state.fetches++;
      state.urls.push(url);
      if (state.fail) throw new Error("cloudflare is down");
      return { keys: state.keys.map((k) => k.jwk) };
    },
  });
  return { ...v, state };
}

describe("accessVerifier", () => {
  it("accepts a token signed by the team's key, for this application, in its window", async () => {
    const { verify, state } = verifier();
    const claims = await verify(ownerJwt());
    expect(claims?.email).toBe(OWNER);
    expect(state.urls).toEqual([`https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`]);
    expect(accessCertsUrl(TEAM)).toBe(state.urls[0]);
    // `aud` as a bare string is the same audience.
    expect(await verify(ownerJwt({ aud: AUD }))).not.toBeNull();
  });

  it("refuses an expired token, and one not yet valid", async () => {
    const { verify } = verifier();
    expect(await verify(ownerJwt({ exp: nowS - 1 }))).toBeNull();
    expect(await verify(ownerJwt({ exp: nowS }))).toBeNull();
    expect(await verify(ownerJwt({ exp: undefined }))).toBeNull();
    expect(await verify(ownerJwt({ exp: String(nowS + 600) }))).toBeNull();
    expect(await verify(ownerJwt({ nbf: nowS + 3600 }))).toBeNull();
    expect(await verify(ownerJwt({ nbf: "soon" }))).toBeNull();
    // A minute of clock skew on nbf is let through.
    expect(await verify(ownerJwt({ nbf: nowS + 30 }))).not.toBeNull();
  });

  it("refuses another application's audience and another team's issuer", async () => {
    const { verify } = verifier();
    expect(await verify(ownerJwt({ aud: ["some-other-application"] }))).toBeNull();
    expect(await verify(ownerJwt({ aud: undefined }))).toBeNull();
    expect(await verify(ownerJwt({ iss: "https://evil.cloudflareaccess.com" }))).toBeNull();
    expect(await verify(ownerJwt({ iss: undefined }))).toBeNull();
  });

  it("refuses a bad signature, a tampered payload, and any algorithm but RS256", async () => {
    const { verify } = verifier();
    expect(await verify(ownerJwt({}, STRANGER))).toBeNull();
    const [h, , s] = ownerJwt({ email: "someone@example.com" }).split(".");
    expect(await verify(`${h}.${enc({ ...base, email: OWNER })}.${s}`)).toBeNull();
    // alg none, with and without a signature.
    const none = `${enc({ alg: "none", kid: K1.kid })}.${enc({ ...base, email: OWNER })}`;
    expect(await verify(`${none}.`)).toBeNull();
    expect(await verify(jwt({ ...base, email: OWNER }, K1, { alg: "none" }))).toBeNull();
    // HS256 keyed by the public key, the classic confusion.
    const hsBody = `${enc({ alg: "HS256", kid: K1.kid })}.${enc({ ...base, email: OWNER })}`;
    const hs = createHmac("sha256", JSON.stringify(K1.jwk)).update(hsBody).digest("base64url");
    expect(await verify(`${hsBody}.${hs}`)).toBeNull();
    for (const junk of ["", "a.b", "a.b.c", "a.b.c.d", `${enc([1])}.${enc({})}.x`, "....."]) expect(await verify(junk)).toBeNull();
    expect(await verify(jwt({ ...base, email: OWNER }, K1, { kid: undefined }))).toBeNull();
  });

  it("fetches the keys once and keeps them", async () => {
    const { verify, state } = verifier();
    for (let i = 0; i < 5; i++) expect(await verify(ownerJwt())).not.toBeNull();
    expect(state.fetches).toBe(1);
  });

  it("fetches again for an unknown kid, so a rotated key is picked up", async () => {
    const { verify, state } = verifier([K1]);
    expect(await verify(ownerJwt())).not.toBeNull();
    state.keys = [K2];
    state.now += JWKS_MIN_REFRESH_MS;
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 600 }, K2))).not.toBeNull();
    expect(state.fetches).toBe(2);
    // The retired key went with the rotation.
    state.now += JWKS_MIN_REFRESH_MS;
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 600 }, K1))).toBeNull();
  });

  it("does not fetch more than once per interval, however many unknown kids arrive", async () => {
    const { verify, state } = verifier([K1]);
    expect(await verify(ownerJwt())).not.toBeNull();
    for (let i = 0; i < 20; i++) expect(await verify(ownerJwt({}, pair(`unknown-${i}`)))).toBeNull();
    expect(state.fetches).toBe(1);
    state.now += JWKS_MIN_REFRESH_MS;
    await Promise.all([verify(ownerJwt({}, K2)), verify(ownerJwt({}, K2)), verify(ownerJwt({}, K2))]);
    expect(state.fetches).toBe(2);
  });

  it("refuses everything when the keys cannot be fetched, and keeps unexpired keys when a refresh fails", async () => {
    const down = verifier();
    down.state.fail = true;
    expect(await down.verify(ownerJwt())).toBeNull();

    const { verify, state } = verifier([K1]);
    expect(await verify(ownerJwt())).not.toBeNull();
    state.fail = true;
    state.now += JWKS_MIN_REFRESH_MS;
    expect(await verify(ownerJwt({}, K2))).toBeNull();
    expect(await verify(ownerJwt())).not.toBeNull();
  });

  it("refreshes cached keys after JWKS_MAX_AGE_MS, rejects withdrawn keys, and fails closed if refresh fails", async () => {
    const { verify, state } = verifier([K1]);
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 86400 }))).not.toBeNull();
    expect(state.fetches).toBe(1);

    // Withdraw K1 on Cloudflare without ever presenting an unknown kid.
    state.keys = [K2];
    state.now += JWKS_MAX_AGE_MS;
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 86400 }))).toBeNull();
    expect(state.fetches).toBe(2);

    // K2 now verifies; if Cloudflare then fails after another JWKS_MAX_AGE_MS, fail closed.
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 86400 }, K2))).not.toBeNull();
    state.fail = true;
    state.now += JWKS_MAX_AGE_MS;
    expect(await verify(ownerJwt({ exp: state.now / 1000 + 86400 }, K2))).toBeNull();
    expect(state.fetches).toBe(3);
  });

  it("will not be built for a team name that is not one DNS label", () => {
    for (const team of ["", "evil.example.com/x", "a.b", "team/..", "Team", "-x", "x#"]) {
      expect(() => accessVerifier({ team, aud: AUD })).toThrow(/LOR_CF_ACCESS_TEAM/);
    }
    expect(() => accessVerifier({ team: TEAM, aud: "" })).toThrow(/LOR_CF_ACCESS_AUD/);
  });
});

describe("accessIdentity", () => {
  it("knows the owner by email and the phone by its Service Token's common_name", () => {
    expect(accessIdentity({ email: OWNER }, OWNER, SERVICE)).toEqual({ kind: "owner", email: OWNER });
    expect(accessIdentity({ email: " Owner@Example.com " }, OWNER, SERVICE)?.kind).toBe("owner");
    expect(accessIdentity({ common_name: SERVICE }, OWNER, SERVICE)).toEqual({ kind: "service", id: SERVICE });
  });

  it("is nobody for anyone else", () => {
    expect(accessIdentity({ email: "someone@example.com" }, OWNER, SERVICE)).toBeNull();
    expect(accessIdentity({ common_name: "another.access" }, OWNER, SERVICE)).toBeNull();
    expect(accessIdentity({}, OWNER, SERVICE)).toBeNull();
    // A person is never taken for the Service Token, whatever common_name they carry.
    expect(accessIdentity({ email: "someone@example.com", common_name: SERVICE }, OWNER, SERVICE)).toBeNull();
    expect(accessIdentity({ email: ["x"], common_name: SERVICE }, OWNER, SERVICE)).toBeNull();
    // Unset configuration matches nothing, not everything.
    expect(accessIdentity({ email: "" }, "", SERVICE)).toBeNull();
    expect(accessIdentity({ email: OWNER }, "", SERVICE)).toBeNull();
    expect(accessIdentity({ common_name: SERVICE }, OWNER, "")).toBeNull();
    expect(accessIdentity({ common_name: "" }, OWNER, "")).toBeNull();
  });
});

describe("paths", () => {
  it("sees the backup upload under any spelling", () => {
    for (const p of [
      "/device/whatsapp-backup",
      "/device/whatsapp-backup/",
      "/device/whatsapp-backup/health",
      "/device//whatsapp-backup",
      "//device/whatsapp-backup",
      "/Device/WhatsApp-Backup",
      "/device/%77hatsapp-backup",
      "/device%2Fwhatsapp-backup",
      "/device/whatsapp-backup%2F",
      "/device/%zz",
    ]) {
      expect(isBackupPath(p), p).toBe(true);
    }
    for (const p of ["/device/state", "/device/whatsapp-backups", "/device/whatsapp", "/", "/tasks", "/x/device/whatsapp-backup"]) expect(isBackupPath(p), p).toBe(false);
    expect(canonicalPath("/")).toBe("/");
    expect(canonicalPath("//")).toBe("/");
    expect(canonicalPath("/%")).toBeNull();
  });

  it("counts only /device/* and exact /ingest as the phone's", () => {
    for (const p of ["/device/state", "/device/ingest", "/device/timer", "/ingest"]) expect(isDevicePath(p), p).toBe(true);
    for (const p of ["/", "/tasks", "/lab/", "/device", "/devices/x", "/Device/state", "/ingest/x", "/ingest/", "/ingestion", "/_serverFn/x", "/health", "/x/device/state"]) {
      expect(isDevicePath(p), p).toBe(false);
    }
  });

  it("allowlists only explicit home LAN or loopback IPs for LOR_LAN_BACKUP_BIND", () => {
    for (const bad of [
      "",
      "0.0.0.0",
      "::",
      "[::]",
      "::0",
      "0::0",
      "0:0:0:0:0:0:0:0",
      "*",
      "localhost",
      "100.124.153.80",
      "100.64.0.1",
      "fd7a:115c:a1e0::1",
      "8.8.8.8",
      "2001:db8::1",
      "[::1",
      "::1]",
      "[127.0.0.1]",
    ]) {
      expect(() => assertLanBind(bad), bad).toThrow(/LOR_LAN_BACKUP_BIND/);
    }
    for (const ok of ["192.168.1.50", "10.0.0.5", "172.16.4.2", "127.0.0.1", "::1", "fd12:3456:789a::1", "fe80::1"]) {
      expect(assertLanBind(ok), ok).toBe(ok);
    }
    expect(assertLanBind("[::1]")).toBe("::1");
  });
});

// ---------------------------------------------------------------------------
// The gates, called as srvx calls them.
// ---------------------------------------------------------------------------

const APP = 299;
const seen: Request[] = [];
const app = (request: Request) => {
  seen.push(request);
  return new Response("from the app", { status: APP });
};
const through = async (gate: Gate, path: string, headers: Record<string, string> = {}, method = "GET") => {
  const request = new Request(`http://lor.example${path}`, { method, headers });
  return { status: (await gate(request, () => app(request))).status, request };
};

const UI = ["/", "/tasks", "/goals", "/notes", "/_serverFn/abc", "/assets/index-B3x9aZ_k.js", "/health"];
const LAB = ["/lab", "/lab/", "/lab/launcher/index.html"];
const DEVICE = ["/device/state", "/device/home", "/device/tasks", "/device/people", "/ingest"];
const DEVICE_POST = ["/device/ingest", "/device/timer", "/device/task"];
const BACKUP = ["/device/whatsapp-backup", "/device/whatsapp-backup/", "/device/whatsapp-backup/health?nonce=0123456789abcdef", "/DEVICE/whatsapp-backup", "/device/%77hatsapp-backup", "/device//whatsapp-backup"];
const API = ["/api/v1/status", "/api/", "/api", "/API/v1/status", "/api/setup"];

describe("the Tailscale Serve listener (:3848)", () => {
  const gate = tailscaleGate(OWNER);
  const ts = { "tailscale-user-login": OWNER };

  it("lets the owner's Tailscale login reach the UI, /lab/ and the phone's endpoints", async () => {
    for (const p of [...UI, ...LAB, ...DEVICE]) expect((await through(gate, p, ts)).status, p).toBe(APP);
    for (const p of DEVICE_POST) expect((await through(gate, p, ts, "POST")).status, p).toBe(APP);
    expect((await through(gate, "/", { "tailscale-user-login": " Owner@Example.com" })).status).toBe(APP);
  });

  it("refuses no login and another login", async () => {
    for (const p of [...UI, ...LAB, ...DEVICE, ...API, ...BACKUP]) {
      expect((await through(gate, p)).status, p).toBe(403);
      expect((await through(gate, p, { "tailscale-user-login": "someone@example.com" })).status, p).toBe(403);
    }
  });

  it("refuses a Cloudflare Access token, however valid: this port never reads it", async () => {
    const { verify } = verifier();
    const good = ownerJwt();
    expect(await verify(good)).not.toBeNull();
    for (const token of [good, serviceJwt()]) {
      for (const p of [...UI, ...LAB, ...DEVICE]) {
        expect((await through(gate, p, { "cf-access-jwt-assertion": token })).status, p).toBe(403);
        expect((await through(gate, p, { "cf-access-jwt-assertion": token, "cf-access-authenticated-user-email": OWNER })).status, p).toBe(403);
      }
    }
  });

  it("refuses the WhatsApp backup with 403, even for the owner", async () => {
    for (const p of BACKUP) {
      expect((await through(gate, p, ts, "POST")).status, p).toBe(403);
      expect((await through(gate, p, ts)).status, p).toBe(403);
    }
  });

  it("does not route /api/", async () => {
    for (const p of API) expect((await through(gate, p, ts)).status, p).toBe(404);
  });

  it("refuses everyone when no owner is configured", async () => {
    const open = tailscaleGate("");
    expect((await through(open, "/")).status).toBe(403);
    expect((await through(open, "/", { "tailscale-user-login": "" })).status).toBe(403);
  });
});

describe("the Cloudflare Tunnel listener (:3851)", () => {
  const { verify } = verifier();
  const gate = cloudflareGate({ verify, owner: OWNER, serviceId: SERVICE });
  const cf = (token: string) => ({ "cf-access-jwt-assertion": token });

  it("lets the owner's token reach the UI, /lab/ and the phone's endpoints", async () => {
    for (const p of [...UI, ...LAB, ...DEVICE]) expect((await through(gate, p, cf(ownerJwt()))).status, p).toBe(APP);
    for (const p of DEVICE_POST) expect((await through(gate, p, cf(ownerJwt()), "POST")).status, p).toBe(APP);
  });

  it("lets the Service Token reach /device/ and /ingest only", async () => {
    for (const p of DEVICE) expect((await through(gate, p, cf(serviceJwt()))).status, p).toBe(APP);
    for (const p of DEVICE_POST) expect((await through(gate, p, cf(serviceJwt()), "POST")).status, p).toBe(APP);
  });

  it("refuses the Service Token on the web UI, /lab/, and /ingest/* descendants with 403 before downstream runs", async () => {
    const before = seen.length;
    for (const p of [...UI, ...LAB, "/device", "/Device/state", "/devices", "/device/../tasks", "/device/%2e%2e/tasks", "/ingest/x", "/ingest/"]) {
      expect((await through(gate, p, cf(serviceJwt()))).status, p).toBe(403);
      expect((await through(gate, p, cf(serviceJwt()), "POST")).status, p).toBe(403);
    }
    expect(seen.length).toBe(before);
  });

  it("refuses Tailscale-User-Login: this port never reads it", async () => {
    for (const p of [...UI, ...LAB, ...DEVICE]) expect((await through(gate, p, { "tailscale-user-login": OWNER })).status, p).toBe(403);
    // Beside a Service Token it does not widen what the token may reach.
    expect((await through(gate, "/tasks", { ...cf(serviceJwt()), "tailscale-user-login": OWNER })).status).toBe(403);
  });

  it("takes Tailscale-User-Login off a request it lets through, so the app cannot read a forged one", async () => {
    const { status, request } = await through(gate, "/device/state", { ...cf(serviceJwt()), "tailscale-user-login": "forged@example.com" });
    expect(status).toBe(APP);
    expect(request.headers.get("tailscale-user-login")).toBeNull();
  });

  it("refuses no token, a bad one, an expired one, another audience and another person", async () => {
    const bad: Record<string, string>[] = [
      {},
      cf(""),
      cf("not.a.jwt"),
      cf(ownerJwt({ exp: nowS - 1 })),
      cf(ownerJwt({ aud: ["some-other-application"] })),
      cf(ownerJwt({ email: "someone@example.com" })),
      cf(ownerJwt({}, STRANGER)),
      cf(serviceJwt({ common_name: "another.access" })),
      cf(serviceJwt({ exp: nowS - 1 })),
      // Cloudflare's unsigned convenience headers prove nothing.
      { "cf-access-authenticated-user-email": OWNER },
      { "cf-access-client-id": SERVICE, "cf-access-client-secret": "secret" },
    ];
    for (const headers of bad) {
      for (const p of ["/", "/lab/", "/device/state", "/ingest"]) expect((await through(gate, p, headers)).status, `${p} ${JSON.stringify(headers).slice(0, 60)}`).toBe(403);
    }
  });

  it("refuses the WhatsApp backup with 403 for everyone, token or not", async () => {
    const callers: Record<string, string>[] = [cf(ownerJwt()), cf(serviceJwt()), {}, { "tailscale-user-login": OWNER }];
    for (const headers of callers) {
      for (const p of BACKUP) {
        expect((await through(gate, p, headers, "POST")).status, p).toBe(403);
        expect((await through(gate, p, headers)).status, p).toBe(403);
      }
    }
  });

  it("does not route /api/: 404 for a known caller, 403 for an unknown one", async () => {
    for (const p of API) {
      expect((await through(gate, p, cf(ownerJwt()))).status, p).toBe(404);
      expect((await through(gate, p, cf(serviceJwt()))).status, p).toBe(404);
      expect((await through(gate, p)).status, p).toBe(403);
    }
  });

  it("accepts no Service Token when LOR_CF_ACCESS_SERVICE_ID is unset, and no person when the owner is", async () => {
    const noService = cloudflareGate({ verify, owner: OWNER, serviceId: "" });
    expect((await through(noService, "/device/state", cf(serviceJwt()))).status).toBe(403);
    expect((await through(noService, "/device/state", cf(serviceJwt({ common_name: "" })))).status).toBe(403);
    expect((await through(noService, "/", cf(ownerJwt()))).status).toBe(APP);
    const noOwner = cloudflareGate({ verify, owner: "", serviceId: SERVICE });
    expect((await through(noOwner, "/", cf(ownerJwt()))).status).toBe(403);
    expect((await through(noOwner, "/", cf(ownerJwt({ email: "" })))).status).toBe(403);
    expect((await through(noOwner, "/device/state", cf(serviceJwt()))).status).toBe(APP);
  });
});

// ---------------------------------------------------------------------------
// The LAN backup listener
// ---------------------------------------------------------------------------

const TOKEN = "f".repeat(16) + "0123456789abcdef".repeat(3);
const hmac = (key: string, message: string) => createHmac("sha256", key).update(message).digest("hex");

describe("the LAN backup listener (:3850)", () => {
  const handler = lanBackup({ token: TOKEN, forward: app, now: () => NOW });
  const call = (path: string, init: RequestInit = {}) => handler(new Request(`http://192.168.1.10:3850${path}`, init));
  const upload = (headers: Record<string, string>, path = "/device/whatsapp-backup?device=fold") => call(path, { method: "POST", headers });
  const signed = (ts = String(nowS), length = "1048576", token = TOKEN) => ({ "x-lor-backup-ts": ts, "content-length": length, "x-lor-backup-sig": hmac(token, `${ts}:${length}`) });

  it("will not be built without a long token", () => {
    for (const token of ["", "short", "x".repeat(31)]) expect(() => lanBackup({ token, forward: app })).toThrow(/LOR_LAN_BACKUP_TOKEN/);
  });

  it("answers the probe with HMAC-SHA256(token, nonce), and never the token", async () => {
    const nonce = "00112233445566778899aabbccddeeff";
    const res = await call(`/device/whatsapp-backup/health?nonce=${nonce}`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ ok: true, service: "lor-lan-backup", hmac: hmac(TOKEN, nonce) });
    expect(lanProbeHmac(TOKEN, nonce)).toBe(hmac(TOKEN, nonce));
    expect(body).not.toContain(TOKEN);
    // A box with another token answers differently: the phone can tell.
    const other = await lanBackup({ token: "z".repeat(32), forward: app })(new Request(`http://192.168.1.10:3850/device/whatsapp-backup/health?nonce=${nonce}`));
    expect(((await other.json()) as { hmac: string }).hmac).not.toBe(hmac(TOKEN, nonce));
  });

  it("refuses a probe without a nonce of at least 16 hex characters", async () => {
    for (const q of ["", "?nonce=", "?nonce=0123456789abcde", "?nonce=0123456789abcdeg", `?nonce=${"a".repeat(129)}`, "?other=0123456789abcdef"]) {
      expect((await call(`/device/whatsapp-backup/health${q}`)).status, q).toBe(400);
    }
    expect((await call("/device/whatsapp-backup/health?nonce=0123456789abcdef")).status).toBe(200);
  });

  it("forwards a signed upload to the app untouched", async () => {
    seen.length = 0;
    const res = await upload(signed());
    expect(res.status).toBe(APP);
    expect(seen).toHaveLength(1);
    expect(new URL(seen[0]!.url).pathname + new URL(seen[0]!.url).search).toBe("/device/whatsapp-backup?device=fold");
    expect(lanUploadSignature(TOKEN, String(nowS), "1048576")).toBe(signed()["x-lor-backup-sig"]);
    // At the edge of the window, either side.
    expect((await upload(signed(String(nowS - LAN_TS_WINDOW_S)))).status).toBe(APP);
    expect((await upload(signed(String(nowS + LAN_TS_WINDOW_S)))).status).toBe(APP);
  });

  it("answers 401 to an upload that is not signed, the raw token included", async () => {
    seen.length = 0;
    const s = signed();
    const unsigned: Record<string, string>[] = [
      {},
      { "content-length": "1048576" },
      { authorization: `Bearer ${TOKEN}`, "content-length": "1048576" },
      { "x-lor-backup-ts": s["x-lor-backup-ts"], "content-length": "1048576" },
      { "x-lor-backup-sig": s["x-lor-backup-sig"], "content-length": "1048576" },
      { "x-lor-backup-ts": s["x-lor-backup-ts"], "x-lor-backup-sig": s["x-lor-backup-sig"] },
      { ...s, "x-lor-backup-ts": "yesterday" },
      { ...s, "x-lor-backup-ts": `${nowS}.5` },
      { ...s, "x-lor-backup-sig": "abc" },
      { ...s, "transfer-encoding": "chunked" },
    ];
    for (const headers of unsigned) expect((await upload(headers)).status, JSON.stringify(headers).slice(0, 80)).toBe(401);
    expect(seen).toHaveLength(0);
  });

  it("answers 403 to a stale timestamp, a wrong signature, and a signature for another length or time", async () => {
    seen.length = 0;
    const s = signed();
    const refused: Record<string, string>[] = [
      signed(String(nowS - LAN_TS_WINDOW_S - 1)),
      signed(String(nowS + LAN_TS_WINDOW_S + 1)),
      signed("0"),
      signed(String(nowS), "1048576", "y".repeat(32)),
      { ...s, "content-length": "1048577" },
      { ...s, "x-lor-backup-ts": String(nowS + 1) },
      { ...s, "x-lor-backup-sig": "0".repeat(64) },
      // The token itself in the signature's place (it is 64 hex characters here) is just a wrong signature.
      { ...s, "x-lor-backup-sig": TOKEN },
      // The probe's answer is not an upload signature.
      { ...s, "x-lor-backup-sig": hmac(TOKEN, `${nowS}`) },
    ];
    for (const headers of refused) expect((await upload(headers)).status, JSON.stringify(headers).slice(0, 80)).toBe(403);
    expect(seen).toHaveLength(0);
    // Upper-case hex is the same signature.
    expect((await upload({ ...s, "x-lor-backup-sig": s["x-lor-backup-sig"].toUpperCase() })).status).toBe(APP);
  });

  it("is a 404 for every other path and method, signed or not", async () => {
    seen.length = 0;
    const s = signed();
    for (const p of ["/", "/tasks", "/health", "/api/v1/status", "/device/state", "/device/ingest", "/device/whatsapp-backup/", "/device/whatsapp-backup/health/", "/device/whatsapp-backup/x", "/Device/whatsapp-backup", "/lab/", "/trmnl/display"]) {
      expect((await call(p)).status, p).toBe(404);
      expect((await upload(s, p)).status, p).toBe(404);
    }
    expect((await call("/device/whatsapp-backup")).status).toBe(404);
    expect((await call("/device/whatsapp-backup/health?nonce=0123456789abcdef", { method: "POST" })).status).toBe(404);
    expect((await call("/device/whatsapp-backup", { method: "PUT", headers: s })).status).toBe(404);
    expect(seen).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Over real sockets, as scripts/serve.mjs binds them: srvx's own Request and
// headers, a body that streams, and one app behind three ports.
// ---------------------------------------------------------------------------

describe("the three listeners side by side", () => {
  const got: { path: string; login: string | null; bytes: number }[] = [];
  const realApp = async (request: Request) => {
    const body = request.method === "POST" ? new Uint8Array(await request.arrayBuffer()) : new Uint8Array();
    got.push({ path: new URL(request.url).pathname, login: request.headers.get("tailscale-user-login"), bytes: body.length });
    return new Response("from the app", { status: APP });
  };
  const { verify } = verifier();
  const opts = { hostname: "127.0.0.1", port: 0, silent: true, gracefulShutdown: false } as const;
  const tailscale = serve({ ...opts, fetch: realApp, middleware: [tailscaleGate(OWNER)] });
  const cloudflare = serve({ ...opts, fetch: realApp, middleware: [cloudflareGate({ verify, owner: OWNER, serviceId: SERVICE })] });
  const lan = serve({ ...opts, fetch: lanBackup({ token: TOKEN, forward: realApp }) });
  afterAll(() => Promise.all([tailscale.close(true), cloudflare.close(true), lan.close(true)]));

  const send = async (server: typeof tailscale, path: string, headers: Record<string, string> = {}, body?: Uint8Array<ArrayBuffer>) => {
    await server.ready();
    const res = await fetch(new URL(path, server.url), { method: body ? "POST" : "GET", headers, body });
    return res.status;
  };

  it("each port takes only its own proof of identity", async () => {
    const ts = { "tailscale-user-login": OWNER };
    // The verifier runs on the test's fixed clock, and the token is signed for it.
    const cfFixed = { "cf-access-jwt-assertion": ownerJwt() };
    expect(await send(tailscale, "/tasks", ts)).toBe(APP);
    expect(await send(tailscale, "/tasks", cfFixed)).toBe(403);
    expect(await send(cloudflare, "/tasks", cfFixed)).toBe(APP);
    expect(await send(cloudflare, "/tasks", ts)).toBe(403);
    expect(await send(lan, "/tasks", { ...ts, ...cfFixed })).toBe(404);
  });

  it("the app behind cloudflared never sees a Tailscale login", async () => {
    got.length = 0;
    expect(await send(cloudflare, "/device/state", { "cf-access-jwt-assertion": serviceJwt(), "tailscale-user-login": "forged@example.com" })).toBe(APP);
    expect(got).toEqual([{ path: "/device/state", login: null, bytes: 0 }]);
    expect(await send(cloudflare, "/tasks", { "cf-access-jwt-assertion": serviceJwt() })).toBe(403);
  });

  it("the backup goes in on the LAN port alone, signed, with its bytes intact", async () => {
    got.length = 0;
    const backup = new Uint8Array(300_000).fill(7);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = { "x-lor-backup-ts": ts, "x-lor-backup-sig": hmac(TOKEN, `${ts}:${backup.length}`) };
    const everything = { ...sig, "tailscale-user-login": OWNER, "cf-access-jwt-assertion": ownerJwt() };
    expect(await send(tailscale, "/device/whatsapp-backup?device=fold", everything, backup)).toBe(403);
    expect(await send(cloudflare, "/device/whatsapp-backup?device=fold", everything, backup)).toBe(403);
    expect(got).toEqual([]);
    expect(await send(lan, "/device/whatsapp-backup?device=fold", { authorization: `Bearer ${TOKEN}` }, backup)).toBe(401);
    expect(await send(lan, "/device/whatsapp-backup?device=fold", sig, backup.subarray(1))).toBe(403);
    expect(got).toEqual([]);
    expect(await send(lan, "/device/whatsapp-backup?device=fold", sig, backup)).toBe(APP);
    expect(got).toEqual([{ path: "/device/whatsapp-backup", login: null, bytes: backup.length }]);
  });

  it("a chunked upload has no length to sign and is refused", async () => {
    await lan.ready();
    const url = new URL("/device/whatsapp-backup?device=fold", lan.url);
    const ts = String(Math.floor(Date.now() / 1000));
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(url, { method: "POST", headers: { "x-lor-backup-ts": ts, "x-lor-backup-sig": hmac(TOKEN, `${ts}:5`), "transfer-encoding": "chunked" } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end("hello");
    });
    expect(status).toBe(401);
  });

  it("the probe answers over the socket", async () => {
    await lan.ready();
    const nonce = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    const res = await fetch(new URL(`/device/whatsapp-backup/health?nonce=${nonce}`, lan.url));
    expect(await res.json()).toEqual({ ok: true, service: "lor-lan-backup", hmac: hmac(TOKEN, nonce) });
  });
});
