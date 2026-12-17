/**
 * What courier delivery costs the shopper (@alert/core/delivery): the store's standard fee, waived
 * from a goods total, plus a surcharge for a large or heavy order and one for an outlying area.
 * Pure and light, for every app and client component. Only the store's server works out what an
 * order is charged (the database checks the parts add up); everything else shows it through here,
 * in the same words on web, app, invoice and admin.
 *
 * The amounts are the owner's, set in the admin (shop_settings). TEST VALUES until the client gives
 * theirs (C3 to C6).
 */
import { assertCents, formatRand } from "./money";

/** Orders that ship at more than `overKg` pay `cents` (a large or heavy order). */
export interface HeavyBand {
  overKg: number;
  cents: number;
}

export interface DeliveryPricing {
  /** The standard courier fee, incl. VAT. */
  feeCents: number;
  /** From this goods total (incl. VAT) the standard fee is waived; null: never. */
  freeFromCents: number | null;
  /** Rising. The highest band an order passes applies, not the sum. */
  heavyBands: readonly HeavyBand[];
  /** Added when the courier reaches the address only on its regional (outlying) services. */
  remoteCents: number;
}

export interface DeliveryCharge {
  totalCents: number;
  /** The standard fee charged: 0 when the goods total earns free delivery. */
  standardCents: number;
  /** The goods total earned free delivery. Surcharges still apply. */
  free: boolean;
  heavyCents: number;
  /** The band passed, when there's a heavy surcharge. */
  heavyOverKg: number | null;
  remoteCents: number;
}

/**
 * What the courier said about an address: served on its regional (outlying) services only, served
 * normally, not found, or no answer (the courier was down or isn't set up). Only "regional" adds
 * the surcharge: a shopper never pays it because we couldn't ask.
 */
export const ADDRESS_REACHES = ["regional", "standard", "not-found", "unknown"] as const;
export type AddressReach = (typeof ADDRESS_REACHES)[number];

const tenths = (kg: number) => Math.round(kg * 10);

/**
 * The charge for one courier delivery. `subtotalCents`: the goods total incl. VAT, before the
 * wallet (a way to pay, not a discount). `shippingKg`: the order's shipping weight (courier.ts,
 * shippingKg). `remote`: the courier reaches the address only on its regional services.
 */
export function deliveryCharge(
  pricing: DeliveryPricing,
  order: { subtotalCents: number; shippingKg: number; remote: boolean },
): DeliveryCharge {
  assertCents(order.subtotalCents);
  assertCents(pricing.feeCents);
  assertCents(pricing.remoteCents);
  if (!Number.isFinite(order.shippingKg) || order.shippingKg < 0) throw new TypeError(`Expected a shipping weight, got ${order.shippingKg}`);

  const free = pricing.freeFromCents !== null && order.subtotalCents >= pricing.freeFromCents;
  const standardCents = free ? 0 : pricing.feeCents;
  // Compared in tenths of a kilogram, the precision both sides are kept to: 15.0 isn't over 15.
  let band: HeavyBand | null = null;
  for (const b of pricing.heavyBands) {
    if (tenths(order.shippingKg) > tenths(b.overKg) && (band === null || b.overKg > band.overKg)) band = b;
  }
  if (band) assertCents(band.cents);
  const heavyCents = band?.cents ?? 0;
  const remoteCents = order.remote ? pricing.remoteCents : 0;
  return {
    totalCents: standardCents + heavyCents + remoteCents,
    standardCents,
    free,
    heavyCents,
    heavyOverKg: band?.overKg ?? null,
    remoteCents,
  };
}

/** How much more the goods need to come to for free delivery: null when it's never free, 0 once it is. */
export function freeDeliveryShortCents(pricing: Pick<DeliveryPricing, "freeFromCents">, subtotalCents: number): number | null {
  if (pricing.freeFromCents === null) return null;
  return Math.max(0, pricing.freeFromCents - subtotalCents);
}

// ─── The words, the same everywhere ─────────────────────────────────────────────────────────────

export const DELIVERY_LABELS = {
  standard: "Delivery",
  heavy: "Large or heavy order",
  remote: "Outlying area",
} as const;

export type DeliveryPart = keyof typeof DELIVERY_LABELS;

export interface DeliveryLine {
  key: DeliveryPart;
  label: string;
  /** 0 on the standard line means delivery is free. */
  cents: number;
}

/** A stored order's delivery in its parts: the standard fee is what's left after the surcharges. */
export function orderDeliveryParts(order: { deliveryCents: number; heavyCents: number; remoteCents: number }) {
  return {
    standardCents: Math.max(0, order.deliveryCents - order.heavyCents - order.remoteCents),
    heavyCents: order.heavyCents,
    remoteCents: order.remoteCents,
  };
}

/** The rows of an order summary: the standard fee (0 shows as free), then any surcharge. */
export function deliveryLines(parts: { standardCents: number; heavyCents: number; remoteCents: number }): DeliveryLine[] {
  const lines: DeliveryLine[] = [{ key: "standard", label: DELIVERY_LABELS.standard, cents: parts.standardCents }];
  if (parts.heavyCents > 0) lines.push({ key: "heavy", label: DELIVERY_LABELS.heavy, cents: parts.heavyCents });
  if (parts.remoteCents > 0) lines.push({ key: "remote", label: DELIVERY_LABELS.remote, cents: parts.remoteCents });
  return lines;
}

/** "R80.00", or "Free" for a free standard fee. */
export function deliveryAmountText(cents: number): string {
  return cents === 0 ? "Free" : formatRand(cents);
}

/** "15 kg", "15.5 kg" (with a non-breaking space). */
export function formatKg(kg: number): string {
  const t = tenths(kg);
  return `${t % 10 === 0 ? t / 10 : (t / 10).toFixed(1)} kg`;
}

/** Why a surcharge is there, in a line under it. */
export function deliveryLineHint(line: DeliveryLine, heavyOverKg: number | null): string | null {
  if (line.key === "heavy") return heavyOverKg === null ? "By weight or box size" : `Ships at over ${formatKg(heavyOverKg)}, by weight or box size`;
  if (line.key === "remote") return "Your address is outside the courier’s main routes";
  return null;
}

/**
 * The bag's nudge towards free delivery; null once it's free (the delivery line says so), when it
 * never is, or when there's no fee to save. A big enough goods total only waives the standard fee,
 * so with a surcharge on the order it says what's saved and that the rest still applies: never
 * "free delivery" to a shopper who would still pay for delivery.
 */
export function freeDeliveryText(
  shortCents: number | null,
  freeFromCents: number | null,
  charge: Pick<DeliveryCharge, "standardCents" | "heavyCents" | "remoteCents">,
): { title: string; detail: string } | null {
  if (shortCents === null || freeFromCents === null || shortCents <= 0 || charge.standardCents <= 0) return null;
  const heavy = charge.heavyCents > 0;
  const remote = charge.remoteCents > 0;
  if (!heavy && !remote) {
    return {
      title: `Add ${formatRand(shortCents)} more for free delivery`,
      detail: `Delivery is free on goods of ${formatRand(freeFromCents)} or more.`,
    };
  }
  const fee = formatRand(charge.standardCents);
  const still =
    heavy && remote
      ? "The large order and outlying area charges still apply."
      : heavy
        ? "The large order charge still applies."
        : "The outlying area charge still applies.";
  return {
    title: `Add ${formatRand(shortCents)} more, save ${fee} on delivery`,
    detail: `On goods of ${formatRand(freeFromCents)} or more, the ${fee} delivery fee is free. ${still}`,
  };
}

/** Before the address is known: what an outlying address would add. */
export function remoteNoteText(remoteCents: number): string | null {
  return remoteCents > 0 ? `Outlying areas add ${formatRand(remoteCents)}. We check your address before you pay.` : null;
}

/** What the address check means for the shopper, when there's something to say. */
export function reachText(reach: AddressReach, remoteCents: number): string | null {
  if (reach === "regional" && remoteCents > 0) {
    return `This address is outside the courier’s main routes, so delivery adds ${formatRand(remoteCents)}.`;
  }
  if (reach === "not-found") return "The courier couldn’t find this address. Check the street, suburb and postal code.";
  return null;
}
