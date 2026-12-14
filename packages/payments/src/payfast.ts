/**
 * PayFast: the signed hosted-checkout form, and verification of the Instant Transaction
 * Notification (ITN). Follows developers.payfast.co.za and PayFast's official PHP SDK (checked
 * 2026-12-13): the checkout signature uses PayFast's documented field order, not alphabetical.
 *
 * An ITN is signed with MD5, which is weak on its own. So a notification counts only when every
 * check passes: the signature (with our passphrase), only signed fields, our merchant id, a PayFast
 * source address, a well-formed order id and amount, and PayFast's own server confirming the data
 * ("VALID"). The database then checks the amount against the order and records each PayFast
 * transaction exactly once.
 *
 * Node-only and server-only. It holds no secrets: callers pass the config read from server env.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export type PayfastMode = "sandbox" | "live";

export type PayfastConfig = {
  mode: PayfastMode;
  merchantId: string;
  merchantKey: string;
  passphrase: string;
};

const HOSTS: Record<PayfastMode, string> = {
  sandbox: "https://sandbox.payfast.co.za",
  live: "https://www.payfast.co.za",
};

/** Where the checkout form posts. */
export const processUrl = (mode: PayfastMode): string => `${HOSTS[mode]}/eng/process`;
/** Where an ITN is confirmed, server to server. */
export const validateUrl = (mode: PayfastMode): string => `${HOSTS[mode]}/eng/query/validate`;

/** PayFast refuses payments under R5. */
export const MIN_AMOUNT_CENTS = 500;

/** PayFast's published sandbox merchant id. Everyone shares it, so it's never valid live. */
const PUBLIC_SANDBOX_MERCHANT = "10000100";

/** Reads and checks the PayFast settings. Throws, rather than run half-configured. */
export function readPayfastConfig(env: Record<string, string | undefined>): PayfastConfig {
  const mode = env.PAYFAST_MODE;
  if (mode !== "sandbox" && mode !== "live") throw new Error("PAYFAST_MODE must be 'sandbox' or 'live'");
  const merchantId = env.PAYFAST_MERCHANT_ID ?? "";
  const merchantKey = env.PAYFAST_MERCHANT_KEY ?? "";
  const passphrase = env.PAYFAST_PASSPHRASE ?? "";
  if (!/^\d{5,12}$/.test(merchantId)) throw new Error("PAYFAST_MERCHANT_ID is missing or malformed");
  if (!/^[A-Za-z0-9]{8,64}$/.test(merchantKey)) throw new Error("PAYFAST_MERCHANT_KEY is missing or malformed");
  // The passphrase is what makes a signature unforgeable. PayFast lets merchants skip it; we don't.
  if (passphrase.length < 12 || passphrase.length > 100 || passphrase.trim() !== passphrase) {
    throw new Error("PAYFAST_PASSPHRASE is missing, too short, or has surrounding spaces");
  }
  if (mode === "live" && merchantId === PUBLIC_SANDBOX_MERCHANT) throw new Error("The public sandbox merchant can't be used live");
  return { mode, merchantId, merchantKey, passphrase };
}

/** PHP's urlencode, which PayFast signs with: uppercase escapes, spaces as "+". */
export function pfEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

// ─── Checkout ────────────────────────────────────────────────────────────────────────────────

/** The checkout fields we use, in PayFast's documented order (the order the signature needs). */
const CHECKOUT_FIELDS = [
  "merchant_id",
  "merchant_key",
  "return_url",
  "cancel_url",
  "notify_url",
  "name_first",
  "name_last",
  "email_address",
  "cell_number",
  "m_payment_id",
  "amount",
  "item_name",
  "item_description",
  "custom_str1",
  "email_confirmation",
  "confirmation_address",
  "payment_method",
] as const;

type CheckoutField = (typeof CHECKOUT_FIELDS)[number];
export type CheckoutInput = Partial<Record<Exclude<CheckoutField, "merchant_id" | "merchant_key">, string>> & {
  return_url: string;
  cancel_url: string;
  notify_url: string;
  m_payment_id: string;
  amount: string;
  item_name: string;
};

const MAX_LENGTH: Partial<Record<CheckoutField, number>> = {
  name_first: 100,
  name_last: 100,
  email_address: 100,
  cell_number: 100,
  m_payment_id: 100,
  item_name: 100,
  item_description: 255,
  custom_str1: 255,
};

/**
 * The hidden fields for the form that sends a shopper to PayFast, signed. Blank fields are left
 * out, as PayFast requires. Every value comes from the server, never from the shopper's browser.
 */
export function checkoutForm(config: PayfastConfig, input: CheckoutInput): { action: string; fields: [string, string][] } {
  for (const url of [input.return_url, input.cancel_url, input.notify_url]) {
    if (!/^https?:\/\/[^\s]+$/.test(url)) throw new Error("PayFast URLs must be absolute");
  }
  if (config.mode === "live" && !input.notify_url.startsWith("https://")) throw new Error("The live notify URL must be https");
  const cents = randsToCents(input.amount);
  if (cents === null || cents < MIN_AMOUNT_CENTS) throw new Error("The amount must be at least R5.00");

  const values: Record<string, string | undefined> = { ...input, merchant_id: config.merchantId, merchant_key: config.merchantKey };
  const fields: [string, string][] = [];
  for (const name of CHECKOUT_FIELDS) {
    const value = values[name]?.trim();
    if (!value) continue;
    // Control characters have no place in any field, and over-long values are refused by PayFast.
    if (/[\u0000-\u001f\u007f]/.test(value) || value.length > (MAX_LENGTH[name] ?? 2048)) {
      throw new Error(`PayFast field ${name} is too long or has control characters`);
    }
    fields.push([name, value]);
  }
  const signed = fields.map(([k, v]) => `${k}=${pfEncode(v)}`).join("&");
  fields.push(["signature", md5(`${signed}&passphrase=${pfEncode(config.passphrase)}`)]);
  return { action: processUrl(config.mode), fields };
}

// ─── Amounts ─────────────────────────────────────────────────────────────────────────────────

/** "123.45" → 12345. Exact decimal parsing, never a float. Null if it isn't exactly that shape. */
export function randsToCents(value: string): number | null {
  const match = /^(0|[1-9]\d{0,7})\.(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 100 + Number(match[2]);
}

/** 12345 → "123.45". */
export function centsToRands(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error("Amounts are whole, non-negative cents");
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

// ─── Source addresses ────────────────────────────────────────────────────────────────────────

/** PayFast's published ITN sources (developers.payfast.co.za, "Ports and IP addresses"). */
const LIVE_SOURCES = ["197.97.145.144/28", "41.74.179.192/27", "102.216.36.0/28", "102.216.36.128/28"];
/** The sandbox's ITN source. Never accepted in live mode. */
const SANDBOX_SOURCES = ["144.126.193.139/32"];

function ipv4(value: string): number | null {
  const parts = value.replace(/^::ffff:/i, "").split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) return null;
    n = n * 256 + Number(part);
  }
  return n;
}

function inRange(ip: number, cidr: string): boolean {
  const [base, bits] = cidr.split("/");
  const start = ipv4(base ?? "");
  const size = 2 ** (32 - Number(bits));
  return start !== null && ip >= start && ip < start + size;
}

/** Whether a notification came from one of PayFast's addresses for this mode. */
export function isPayfastSource(ip: string | null, mode: PayfastMode): boolean {
  const n = ip ? ipv4(ip.trim()) : null;
  if (n === null) return false;
  return (mode === "live" ? LIVE_SOURCES : SANDBOX_SOURCES).some((cidr) => inRange(n, cidr));
}

// ─── The notification (ITN) ──────────────────────────────────────────────────────────────────

type Pair = readonly [string, string];

/** Splits a form-encoded body into its fields, in order. Null if malformed or a key repeats. */
export function parseItnBody(raw: string): Pair[] | null {
  if (raw.length === 0 || raw.length > 8192) return null;
  const decode = (s: string) => decodeURIComponent(s.replace(/\+/g, " "));
  const seen = new Set<string>();
  const pairs: Pair[] = [];
  for (const part of raw.split("&")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return null;
    let key: string;
    let value: string;
    try {
      key = decode(part.slice(0, eq));
      value = decode(part.slice(eq + 1));
    } catch {
      return null;
    }
    if (!/^[a-z0-9_]{1,40}$/.test(key) || seen.has(key) || pairs.length >= 64) return null;
    seen.add(key);
    pairs.push([key, value]);
  }
  return pairs;
}

/** What we keep of a notification for the audit log: no names, email or phone. */
const PERSONAL = new Set(["name_first", "name_last", "email_address", "cell_number"]);

export type ItnPayment = {
  /** Our order id (m_payment_id). */
  orderId: string;
  /** PayFast's transaction id: what makes a notification unique. */
  pfPaymentId: string;
  amountCents: number;
  /** PayFast's payment_status, e.g. COMPLETE. */
  status: string;
  complete: boolean;
};

export type ItnRejection =
  | "malformed"
  | "bad_signature"
  | "unsigned_fields"
  | "wrong_merchant"
  | "unknown_source"
  | "bad_reference"
  | "bad_amount"
  | "not_confirmed"
  | "confirm_unavailable";

export type ItnResult =
  | { ok: true; payment: ItnPayment; fields: Record<string, string> }
  | { ok: false; reason: ItnRejection; retry: boolean; fields: Record<string, string> };

/** Asks PayFast's server whether it sent this data. Returns its answer ("VALID" or not). */
export type Confirm = (url: string, body: string) => Promise<string>;

export const confirmWithPayfast: Confirm = async (url, body) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`PayFast validation answered ${response.status}`);
  return (await response.text()).slice(0, 64);
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Verifies one ITN, cheapest checks first; PayFast's own confirmation last. Only an `ok` result may
 * be recorded as a payment. `retry` says whether PayFast should send it again (our side failed).
 */
export async function verifyItn(
  raw: string,
  sourceIp: string | null,
  config: PayfastConfig,
  confirm: Confirm = confirmWithPayfast,
): Promise<ItnResult> {
  const pairs = parseItnBody(raw);
  if (!pairs) return { ok: false, reason: "malformed", retry: false, fields: {} };

  // Only the fields before the signature are signed; anything after it is unsigned, so refused.
  const at = pairs.findIndex(([k]) => k === "signature");
  const signed = at === -1 ? pairs : pairs.slice(0, at);
  const fields = Object.fromEntries(signed.filter(([k]) => !PERSONAL.has(k)));
  const reject = (reason: ItnRejection, retry = false): ItnResult => ({ ok: false, reason, retry, fields });

  const given = at === -1 ? "" : (pairs[at]?.[1] ?? "");
  if (!/^[a-f0-9]{32}$/.test(given)) return reject("bad_signature");
  const paramString = signed.map(([k, v]) => `${k}=${pfEncode(v)}`).join("&");
  const expected = md5(`${paramString}&passphrase=${pfEncode(config.passphrase)}`);
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return reject("bad_signature");
  if (at !== pairs.length - 1) return reject("unsigned_fields");

  const value = (key: string) => signed.find(([k]) => k === key)?.[1];
  if (value("merchant_id") !== config.merchantId) return reject("wrong_merchant");
  if (!isPayfastSource(sourceIp, config.mode)) return reject("unknown_source");

  const orderId = value("m_payment_id") ?? "";
  const pfPaymentId = value("pf_payment_id") ?? "";
  const status = value("payment_status") ?? "";
  if (!UUID.test(orderId) || !/^\d{1,20}$/.test(pfPaymentId) || !/^[A-Z_]{1,20}$/.test(status)) return reject("bad_reference");
  const amountCents = randsToCents(value("amount_gross") ?? "");
  if (amountCents === null) return reject("bad_amount");

  let answer: string;
  try {
    answer = await confirm(validateUrl(config.mode), paramString);
  } catch {
    return reject("confirm_unavailable", true);
  }
  if (answer.trim() !== "VALID") return reject("not_confirmed");

  return { ok: true, fields, payment: { orderId, pfPaymentId, amountCents, status, complete: status === "COMPLETE" } };
}
