#!/usr/bin/env node
/**
 * Lets PayFast's sandbox and the dev database's courier check reach the dev store, and nothing else
 * on this machine.
 *
 *   pnpm payfast:tunnel        (with `pnpm --filter @alert/web dev` running on port 3000)
 *
 * 1. A tiny proxy on 127.0.0.1:3100 forwards ONLY `POST /api/v1/payments/payfast/notify` and
 *    `GET /api/v1/courier/poll` (which needs CRON_SECRET) to the store on :3000. Every other path
 *    answers 404, so the internet never sees the dev server's pages, source maps or dev endpoints.
 * 2. A Cloudflare quick tunnel (cloudflared, no account) gives that proxy a public https address.
 * 3. That address is written to apps/web/.env.local as PAYFAST_NOTIFY_URL (Next reloads env files
 *    on change), with TRUST_TUNNEL_IP_HEADER=1 so the store reads PayFast's address from the
 *    tunnel's cf-connecting-ip header.
 *
 * 4. With SUPABASE_DB_URL in packages/db/.env.local and CRON_SECRET in apps/web/.env.local, the
 *    database's 15-minute tracking check (private.courier_poll) is pointed at the new address too.
 *
 * Quick tunnels can lose their address without cloudflared exiting (after the machine sleeps, say),
 * and a payment made then is never confirmed. So this checks the public address every 20 seconds
 * and opens a new tunnel, with a new address, when it stops answering.
 *
 * Ctrl+C stops both. The address changes every run, which is why this script rewrites it.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const NOTIFY_PATH = "/api/v1/payments/payfast/notify";
const POLL_PATH = "/api/v1/courier/poll";
const PROXY_PORT = 3100;
const STORE = { host: "127.0.0.1", port: 3000 };
const ENV_FILE = fileURLToPath(new URL("../apps/web/.env.local", import.meta.url));
const DB_ENV_FILE = fileURLToPath(new URL("../packages/db/.env.local", import.meta.url));

/** Only this proxy sends this header, so the check knows it reached us and not a Cloudflare error page. */
const PROXY_HEADER = "x-alert-notify-proxy";

const proxy = http.createServer((req, res) => {
  res.setHeader(PROXY_HEADER, "1");
  // The store on this machine asks for the live address before each payment. Anything that came
  // through the tunnel carries Cloudflare's headers and gets the same 404 as any other path.
  if (req.method === "GET" && req.url === "/address" && !req.headers["cf-ray"] && !req.headers["cf-connecting-ip"]) {
    void liveAddress().then((live) => {
      res.writeHead(live ? 200 : 503, { "content-type": "text/plain" }).end(live ? `${live}${NOTIFY_PATH}` : "");
    });
    return;
  }
  if (req.method === "GET" && req.url === POLL_PATH) {
    const check = http.request({ ...STORE, path: POLL_PATH, headers: { authorization: req.headers.authorization ?? "" } }, (answer) => {
      console.log(`Courier check -> ${answer.statusCode}`);
      res.writeHead(answer.statusCode ?? 502, { "content-type": answer.headers["content-type"] ?? "text/plain" });
      answer.pipe(res);
    });
    check.on("error", () => res.writeHead(502).end());
    check.end();
    return;
  }
  if (req.method !== "POST" || req.url !== NOTIFY_PATH) {
    res.writeHead(404).end();
    return;
  }
  const headers = {
    "content-type": req.headers["content-type"] ?? "",
    ...(req.headers["content-length"] ? { "content-length": req.headers["content-length"] } : {}),
    ...(req.headers["cf-connecting-ip"] ? { "cf-connecting-ip": req.headers["cf-connecting-ip"] } : {}),
  };
  const upstream = http.request({ ...STORE, method: "POST", path: NOTIFY_PATH, headers }, (answer) => {
    console.log(`ITN from ${req.headers["cf-connecting-ip"] ?? "?"} -> ${answer.statusCode}`);
    res.writeHead(answer.statusCode ?? 502).end();
    answer.resume();
  });
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});
proxy.listen(PROXY_PORT, "127.0.0.1", () => console.log(`Notify-only proxy on 127.0.0.1:${PROXY_PORT}`));

function setEnv(values) {
  let text = readFileSync(ENV_FILE, "utf8");
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    text = new RegExp(`^${key}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${key}=.*$`, "m"), line) : `${text.trimEnd()}\n${line}\n`;
  }
  writeFileSync(ENV_FILE, text);
}

function readEnv(file, key) {
  try {
    return new RegExp(`^${key}=["']?([^"'\\r\\n]+)`, "m").exec(readFileSync(file, "utf8"))?.[1]?.trim();
  } catch {
    return undefined;
  }
}

/**
 * Points the dev database's tracking check at this tunnel. It only ever replaces nothing or an
 * older tunnel: a database that calls a real store is left alone.
 */
async function pointCourierCheck(url) {
  const dbUrl = readEnv(DB_ENV_FILE, "SUPABASE_DB_URL");
  const secret = readEnv(ENV_FILE, "CRON_SECRET");
  if (!dbUrl || !secret) return;
  const postgres = createRequire(DB_ENV_FILE)("postgres").default;
  const sql = postgres(dbUrl, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 5, onnotice: () => {} });
  try {
    const done = await sql.begin(async (tx) => {
      const saved = await tx`select id, name, decrypted_secret as value from vault.decrypted_secrets where name in ('courier_poll_url', 'courier_poll_secret')`;
      const current = saved.find((s) => s.name === "courier_poll_url")?.value;
      if (current && !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com\//.test(current)) return false;
      for (const [name, value] of [["courier_poll_url", `${url}${POLL_PATH}`], ["courier_poll_secret", secret]]) {
        const row = saved.find((s) => s.name === name);
        if (!row) await tx`select vault.create_secret(${value}, ${name})`;
        else if (row.value !== value) await tx`select vault.update_secret(${row.id}, ${value})`;
      }
      return true;
    });
    console.log(done ? "The courier check runs every 15 minutes through this address" : "The database's courier check points at a real store: left alone");
  } catch (error) {
    console.log(`Couldn't point the courier check here: ${error.message}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const CHECK_EVERY_MS = 20_000;
/** A new address needs a moment in DNS; asking too early can cache "doesn't exist". */
const GRACE_MS = 25_000;
const FAILURES_BEFORE_RESTART = 3;

let tunnel = null;
let address = null;
let openedAt = 0;
let failures = 0;
let stopping = false;

function openTunnel() {
  address = null;
  failures = 0;
  openedAt = Date.now();
  const child = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PROXY_PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
  tunnel = child;
  const watch = (chunk) => {
    const url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(chunk.toString())?.[0];
    if (!url || address || tunnel !== child) return;
    address = url;
    openedAt = Date.now();
    setEnv({ PAYFAST_NOTIFY_URL: `${url}${NOTIFY_PATH}`, TRUST_TUNNEL_IP_HEADER: "1" });
    console.log(`PayFast notify URL: ${url}${NOTIFY_PATH}\n(written to apps/web/.env.local)`);
  };
  child.stdout.on("data", watch);
  child.stderr.on("data", watch);
  child.on("error", (error) => console.log(`cloudflared didn't start: ${error.message}`));
  // "close" fires after a failed start too, so there is exactly one retry per tunnel.
  child.on("close", (code) => {
    if (stopping) return;
    console.log(`cloudflared stopped (${code}); opening a new tunnel in 5 seconds`);
    setTimeout(openTunnel, 5_000);
  });
}

async function reachable() {
  try {
    const answer = await fetch(`${address}/check`, { signal: AbortSignal.timeout(10_000), redirect: "error" });
    return answer.headers.get(PROXY_HEADER) === "1";
  } catch {
    return false;
  }
}

/** The tunnel's address if it answers right now, or null. */
async function liveAddress() {
  const at = address;
  if (!at || (confirmed !== at && Date.now() - openedAt < GRACE_MS)) return null;
  return (await reachable()) && at === address ? at : null;
}

let checking = false;
let confirmed = null;
setInterval(async () => {
  if (checking || Date.now() - openedAt < GRACE_MS) return;
  checking = true;
  try {
    const at = address;
    const ok = at !== null && (await reachable());
    if (at !== address) return;
    if (ok) {
      failures = 0;
      if (confirmed !== at) {
        console.log("Checked: PayFast can reach the store");
        void pointCourierCheck(at);
      }
      confirmed = at;
      return;
    }
    failures += 1;
    console.log(`The notify address isn't answering (${failures}/${FAILURES_BEFORE_RESTART})`);
    if (failures >= FAILURES_BEFORE_RESTART) {
      failures = 0;
      openedAt = Date.now();
      tunnel?.kill();
    }
  } finally {
    checking = false;
  }
}, CHECK_EVERY_MS);

openTunnel();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopping = true;
    tunnel?.kill();
    proxy.close();
    process.exit(0);
  });
}
