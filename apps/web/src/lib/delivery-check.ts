/**
 * SERVER ONLY. Asking the courier about a delivery address: does it reach it only on its regional
 * (outlying) services? That decides the outlying-area surcharge, and the price it quotes is kept
 * for staff, to compare with what the shopper paid.
 *
 * Each ask is a call to the courier, so only signed-in shoppers can ask (delivery_check_quota: 30
 * per 10 minutes) and answers are remembered for 10 minutes. The answer goes back to checkout
 * sealed with AES-256-GCM, bound to the shopper, the address and the boxes, for 30 minutes: the
 * shopper can't read the courier's price or change the answer, and placing the order doesn't ask
 * again. A courier that doesn't answer means no surcharge: nobody pays it because we couldn't ask.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import type { Parcel } from "@alert/core/courier";
import { ADDRESS_REACHES, type AddressReach } from "@alert/core/delivery";
import { deliveryAnswerSchema, type DeliveryAnswer } from "@alert/core/delivery-schema";
import type { Address } from "@alert/core/orders";
import { bagSnapshotSchema } from "@alert/db/bag";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { fromSnapshot } from "./bag-store";
import { getCatalogue } from "./catalogue";
import { activeCourier, CourierError } from "./courier";
import type { CourierAddress, CourierProvider, Quote } from "./courier/provider";
import { parcelsFor, priceDelivery, readDeliveryPricing } from "./delivery";
import { SHOP_SETTINGS_TAG } from "./min-order";
import type { ShopperDb } from "./shopper";
import { STORES_TAG } from "./stores";
import { publicDb } from "./supabase";

export interface AddressCheck {
  reach: AddressReach;
  /** The courier's price for the cheapest suitable service, incl. VAT. Staff only. */
  quoteCents: number | null;
  service: string | null;
}

const UNKNOWN: AddressCheck = { reach: "unknown", quoteCents: null, service: null };

/** The store courier orders leave from; null until the owner picks one with a full address. */
async function getDispatchStore(): Promise<CourierAddress | null> {
  "use cache";
  cacheTag(SHOP_SETTINGS_TAG, STORES_TAG);
  cacheLife("minutes");
  const db = publicDb();
  const settings = await db.from("shop_settings").select("courier_from_location_id").maybeSingle();
  if (settings.error) throw new Error(`Shop settings unavailable: ${settings.error.message}`);
  const id = settings.data?.courier_from_location_id;
  if (!id) return null;
  const store = await db.from("locations").select("name, street, suburb, city, province, postal_code, phone").eq("id", id).maybeSingle();
  if (store.error) throw new Error(`Store unavailable: ${store.error.message}`);
  const s = store.data;
  if (!s?.street || !s.city || !s.postal_code) return null;
  return {
    name: s.name,
    company: "Alert Stationers",
    phone: s.phone,
    street: s.street,
    suburb: s.suburb ?? "",
    city: s.city,
    province: s.province,
    postalCode: s.postal_code,
  };
}

const norm = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const addressKey = (a: { street: string; suburb: string; city: string; province: string; postalCode: string }) =>
  [a.street, a.suburb, a.city, a.province, a.postalCode].map(norm).join("|");
const parcelsKey = (parcels: readonly Parcel[]) =>
  parcels.map((p) => `${p.lengthCm}x${p.widthCm}x${p.heightCm}:${Math.round(p.weightKg * 1000)}`).join(",");
const digest = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 22);

// ─── Remembered answers (this server only; a cold start just asks again) ───────────────────────
const REMEMBER_MS = 10 * 60 * 1000;
const REMEMBER_MAX = 500;
const remembered = new Map<string, { until: number; quote: Quote }>();

function recall(key: string): Quote | null {
  const hit = remembered.get(key);
  if (!hit) return null;
  if (hit.until > Date.now()) return hit.quote;
  remembered.delete(key);
  return null;
}

function remember(key: string, quote: Quote) {
  if (remembered.size >= REMEMBER_MAX) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) remembered.delete(oldest);
  }
  remembered.set(key, { until: Date.now() + REMEMBER_MS, quote });
}

const fromQuote = (q: Quote): AddressCheck => ({ reach: q.reach, quoteCents: q.cents, service: q.service?.slice(0, 80) ?? null });

export type CheckResult = { ok: true; check: AddressCheck } | { ok: false; status: 401 | 429; error: string };

/**
 * What the courier says about delivering these boxes to `address`, asked as the shopper (`db`), who
 * must be signed in. Only a refused ask (not signed in, too many asks) is an error; anything that
 * stops the courier answering is "unknown".
 */
export async function checkAddress(db: ShopperDb, address: Address, parcels: readonly Parcel[]): Promise<CheckResult> {
  if (parcels.length === 0) return { ok: true, check: UNKNOWN };
  let from: CourierAddress | null;
  try {
    from = await getDispatchStore();
  } catch (e) {
    console.error("delivery check: no dispatch store:", e instanceof Error ? e.message : e);
    return { ok: true, check: UNKNOWN };
  }
  if (!from) return { ok: true, check: UNKNOWN };

  const key = digest(`${addressKey(from)}#${addressKey(address)}#${parcelsKey(parcels)}`);
  const known = recall(key);
  if (known) return { ok: true, check: fromQuote(known) };

  const quota = await db.rpc("delivery_check_quota");
  if (quota.error) {
    if (quota.error.code === "PT403") return { ok: false, status: 401, error: "Sign in to check delivery to an address." };
    if (quota.error.code === "PT429") return { ok: false, status: 429, error: "Too many address checks. Please try again in a few minutes." };
    console.error("delivery check: quota unavailable:", quota.error.code ?? "-");
    return { ok: true, check: UNKNOWN };
  }

  let courier: CourierProvider;
  try {
    courier = activeCourier();
  } catch {
    return { ok: true, check: UNKNOWN };
  }
  try {
    const quote = await courier.quote({ from, to: { name: "", phone: null, ...address }, parcels: [...parcels] });
    remember(key, quote);
    return { ok: true, check: fromQuote(quote) };
  } catch (e) {
    if (!(e instanceof CourierError)) console.error("delivery check: courier failed:", e instanceof Error ? e.message : e);
    return { ok: true, check: UNKNOWN };
  }
}

// ─── The sealed answer ──────────────────────────────────────────────────────────────────────────
const AAD = Buffer.from("alert-stationers/delivery-check/v1");
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Every answer is sealed at this length, so its size doesn't hint at the courier's price. */
const SEALED_BYTES = 320;

function sealKey(): Buffer {
  const secret = process.env.ORDER_LINK_SECRET;
  if (!secret || secret.length < 32) throw new Error("ORDER_LINK_SECRET is missing or too short");
  // A key of its own, derived for this one use: nothing sealed here opens anywhere else.
  return createHmac("sha256", secret).update("alert-stationers/delivery-check/key/v1").digest();
}

const claimsSchema = z.object({
  v: z.literal(1),
  u: z.uuid(),
  a: z.string(),
  p: z.string(),
  r: z.enum(ADDRESS_REACHES),
  q: z.number().int().nonnegative().nullable(),
  s: z.string().max(80).nullable(),
  e: z.number().int(),
});

/** The courier's answer, sealed for this shopper, address and boxes. */
export function sealCheck(userId: string, address: Address, parcels: readonly Parcel[], check: AddressCheck, ttlSeconds = 30 * 60): string {
  const claims: z.infer<typeof claimsSchema> = {
    v: 1,
    u: userId,
    a: digest(addressKey(address)),
    p: digest(parcelsKey(parcels)),
    r: check.reach,
    q: check.quoteCents,
    s: check.service,
    e: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", sealKey(), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(AAD);
  const json = Buffer.from(JSON.stringify(claims), "utf8");
  // Padded with trailing spaces, which JSON ignores.
  const padded = Buffer.concat([json, Buffer.alloc(Math.max(0, SEALED_BYTES - json.length), 0x20)]);
  const body = Buffer.concat([cipher.update(padded), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/**
 * The sealed answer, if it's authentic, unexpired, this shopper's and for this address; otherwise
 * null (ask again). `sameBoxes`: the bag still packs the same, so the courier's price still fits.
 */
export function openCheck(token: string, userId: string, address: Address, parcels: readonly Parcel[]): (AddressCheck & { sameBoxes: boolean }) | null {
  if (token.length > 1000 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) return null;
  let claims: z.infer<typeof claimsSchema>;
  try {
    const decipher = createDecipheriv("aes-256-gcm", sealKey(), raw.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
    decipher.setAAD(AAD);
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const json = Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
    claims = claimsSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
  if (claims.e <= Math.floor(Date.now() / 1000) || claims.u !== userId || claims.a !== digest(addressKey(address))) return null;
  return { reach: claims.r, quoteCents: claims.q, service: claims.s, sameBoxes: claims.p === digest(parcelsKey(parcels)) };
}

// ─── The answer the bag, checkout and the app show ──────────────────────────────────────────────
export type AnswerResult = { ok: true; answer: DeliveryAnswer } | { ok: false; status: number; error: string };

/**
 * The delivery charge for the shopper's bag as the database holds it, at today's prices. With an
 * address (signed-in shoppers only), the courier is asked about it and the answer comes sealed, for
 * checkout to send back with the order.
 */
export async function deliveryAnswer(db: ShopperDb, userId: string | null, address?: Address): Promise<AnswerResult> {
  const bag = await db.rpc("bag_get");
  const snapshot = bagSnapshotSchema.safeParse(bag.data);
  if (bag.error || !snapshot.success) return { ok: false, status: 503, error: "We couldn't read your bag. Please try again." };
  const { lines } = fromSnapshot(snapshot.data);
  const [catalogue, pricing, parcels] = await Promise.all([getCatalogue(), readDeliveryPricing(db), parcelsFor(lines)]);
  const subtotalCents = catalogue.priceBag(lines, { held: true }).subtotalCents;

  let check: DeliveryAnswer["check"];
  if (address) {
    if (!userId) return { ok: false, status: 401, error: "Sign in to check delivery to an address." };
    const asked = await checkAddress(db, address, parcels);
    if (!asked.ok) return asked;
    check = { reach: asked.check.reach, token: sealCheck(userId, address, parcels, asked.check) };
  }
  const estimate = priceDelivery(pricing, subtotalCents, parcels, check?.reach ?? null);
  // Parsed on the way out too: only the listed keys leave (never the courier's price or the weight).
  const answer = deliveryAnswerSchema.parse({
    subtotalCents,
    charge: estimate.charge,
    freeShortCents: estimate.freeShortCents,
    freeFromCents: estimate.freeFromCents,
    remoteCents: estimate.remoteCents,
    ...(check ? { check } : {}),
  });
  return { ok: true, answer };
}
