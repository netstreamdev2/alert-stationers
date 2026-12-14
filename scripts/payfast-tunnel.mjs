#!/usr/bin/env node
/**
 * Lets PayFast's sandbox reach the dev store's notify URL, and nothing else on this machine.
 *
 *   pnpm payfast:tunnel        (with `pnpm --filter @alert/web dev` running on port 3000)
 *
 * 1. A tiny proxy on 127.0.0.1:3100 forwards ONLY `POST /api/v1/payments/payfast/notify` to the
 *    store on :3000. Every other path answers 404, so the internet never sees the dev server's
 *    pages, source maps or dev endpoints.
 * 2. A Cloudflare quick tunnel (cloudflared, no account) gives that proxy a public https address.
 * 3. That address is written to apps/web/.env.local as PAYFAST_NOTIFY_URL (Next reloads env files
 *    on change), with TRUST_TUNNEL_IP_HEADER=1 so the store reads PayFast's address from the
 *    tunnel's cf-connecting-ip header.
 *
 * Ctrl+C stops both. The address changes every run, which is why this script rewrites it.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

const NOTIFY_PATH = "/api/v1/payments/payfast/notify";
const PROXY_PORT = 3100;
const STORE = { host: "127.0.0.1", port: 3000 };
const ENV_FILE = fileURLToPath(new URL("../apps/web/.env.local", import.meta.url));

const proxy = http.createServer((req, res) => {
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

const tunnel = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PROXY_PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
let announced = false;
const watch = (chunk) => {
  const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(chunk.toString())?.[0];
  if (url && !announced) {
    announced = true;
    setEnv({ PAYFAST_NOTIFY_URL: `${url}${NOTIFY_PATH}`, TRUST_TUNNEL_IP_HEADER: "1" });
    console.log(`PayFast notify URL: ${url}${NOTIFY_PATH}\n(written to apps/web/.env.local)`);
  }
};
tunnel.stdout.on("data", watch);
tunnel.stderr.on("data", watch);
tunnel.on("exit", (code) => {
  console.log(`cloudflared exited (${code})`);
  proxy.close();
  process.exit(code ?? 1);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    tunnel.kill();
    proxy.close();
    process.exit(0);
  });
}
