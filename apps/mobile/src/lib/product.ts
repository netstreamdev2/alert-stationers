/** Display helpers for shopper-safe products. Prices come from the shared pricing rule. */
import type { PublicProduct } from "@alert/core/public";
import { unitPriceCents } from "@alert/core/pricing";

/** "Ballpoint pens, blue, 10 pack" → "Ballpoint pens". */
export const shortName = (p: PublicProduct) => p.name.split(",")[0] ?? p.name;

export const stockOf = (p: PublicProduct) => (p.options ? p.options.values.reduce((sum, o) => sum + o.stock, 0) : (p.stock ?? 0));

/** The main photo, or the first photographed option's. */
export const photoOf = (p?: PublicProduct) => p?.image ?? p?.options?.values.find((o) => o.image)?.image;

/** Lowest current price, the was-price on specials, and whether options vary in price. */
export function displayPrice(p: PublicProduct): { now: number; was?: number; from: boolean } {
  if (p.special) return { now: p.special.priceCents, was: p.priceCents, from: false };
  const prices = p.options?.values.map((o) => unitPriceCents(p, o.key)) ?? [unitPriceCents(p)];
  return { now: Math.min(...prices), from: new Set(prices).size > 1 };
}

/** Stock wording shoppers see. Exact counts only when they're low enough to matter. */
export function stockLabel(stock: number): { text: string; tone: "muted" | "pink" | "success" } {
  if (stock <= 0) return { text: "Sold out for now", tone: "muted" };
  if (stock <= 5) return { text: `Only ${stock} left`, tone: "pink" };
  return { text: "In stock", tone: "success" };
}
