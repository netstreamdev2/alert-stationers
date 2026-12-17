/**
 * SERVER ONLY. What courier delivery costs a bag: the owner's prices and the bag's shipping weight,
 * fed to the shared rule (@alert/core/delivery). The bag and checkout show the result; placeOrder
 * works it out again from fresh settings and refuses, with the new figure, if it no longer matches
 * what the shopper saw. Asking the courier about an address is in delivery-check.ts.
 */
import { buildParcels, shippingKg, type Parcel } from "@alert/core/courier";
import {
  deliveryCharge,
  freeDeliveryShortCents,
  type AddressReach,
  type DeliveryCharge,
  type DeliveryPricing,
} from "@alert/core/delivery";
import { DELIVERY_SETTINGS_COLUMNS, pricingFromSettings } from "@alert/core/delivery-schema";
import type { Database } from "@alert/db/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { CATALOGUE_TAG } from "./catalogue";
import { SHOP_SETTINGS_TAG } from "./min-order";
import { publicDb } from "./supabase";

/** The owner's delivery prices, cached for display (a change shows within about a minute). */
export async function getDeliveryPricing(): Promise<DeliveryPricing> {
  "use cache";
  cacheTag(SHOP_SETTINGS_TAG);
  cacheLife("minutes");
  return readDeliveryPricing(publicDb());
}

/** The owner's delivery prices as they are right now: what an order is charged on. */
export async function readDeliveryPricing(db: SupabaseClient<Database>): Promise<DeliveryPricing> {
  const { data, error } = await db.from("shop_settings").select(DELIVERY_SETTINGS_COLUMNS).maybeSingle();
  if (error || !data) throw new Error(`Shop settings unavailable${error ? `: ${error.message}` : ""}`);
  return pricingFromSettings(data);
}

interface ParcelFact {
  name: string;
  weightGrams: number | null;
  dimensionsMm: { l: number; w: number; h: number } | null;
}

const dimensionsSchema = z.object({ l: z.number().positive(), w: z.number().positive(), h: z.number().positive() });
const PAGE = 1000;

/**
 * Every product's weight and size, by slug (public columns, cached with the catalogue). Weights may
 * be estimates or learned from packed boxes (products.weight_source); a product with none packs as
 * a stand-in (courier.ts).
 */
async function getParcelFacts(): Promise<Record<string, ParcelFact>> {
  "use cache";
  cacheTag(CATALOGUE_TAG);
  cacheLife("minutes");
  const db = publicDb();
  const facts: Record<string, ParcelFact> = {};
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("products")
      .select("slug, name, weight_grams, dimensions_mm")
      .order("slug")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Product weights unavailable: ${error.message}`);
    for (const p of data ?? []) {
      const dims = dimensionsSchema.safeParse(p.dimensions_mm);
      facts[p.slug] = { name: p.name, weightGrams: p.weight_grams, dimensionsMm: dims.success ? dims.data : null };
    }
    if (!data || data.length < PAGE) return facts;
  }
}

/** The boxes a bag's goods would go in. An estimate: packers weigh the real ones. */
export async function parcelsFor(lines: readonly { slug: string; qty: number }[]): Promise<Parcel[]> {
  const facts = await getParcelFacts();
  return buildParcels(
    lines.map((l) => {
      const fact = facts[l.slug];
      return { qty: l.qty, name: fact?.name ?? "Stationery", weightGrams: fact?.weightGrams ?? null, dimensionsMm: fact?.dimensionsMm ?? null };
    }),
  );
}

export interface DeliveryEstimate {
  subtotalCents: number;
  shippingKg: number;
  charge: DeliveryCharge;
  /** How much more for free delivery: null when it's never free, 0 when it is. */
  freeShortCents: number | null;
  freeFromCents: number | null;
  /** What an outlying address adds (said before the address is known). */
  remoteCents: number;
}

/** The delivery charge for goods worth `subtotalCents` in these boxes, to an address the courier reached as `reach`. */
export function priceDelivery(pricing: DeliveryPricing, subtotalCents: number, parcels: readonly Parcel[], reach: AddressReach | null): DeliveryEstimate {
  const kg = shippingKg(parcels);
  return {
    subtotalCents,
    shippingKg: kg,
    charge: deliveryCharge(pricing, { subtotalCents, shippingKg: kg, remote: reach === "regional" }),
    freeShortCents: freeDeliveryShortCents(pricing, subtotalCents),
    freeFromCents: pricing.freeFromCents,
    remoteCents: pricing.remoteCents,
  };
}
