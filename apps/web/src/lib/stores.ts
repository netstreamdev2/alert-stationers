import { readStore, STORE_SELECT, type Store, type StoreRow } from "@alert/core/stores";
import { cacheLife, cacheTag } from "next/cache";
import { publicDb } from "./supabase";

export const STORES_TAG = "stores";

/**
 * The stores a shopper can collect from, with the public key: active stores that collect, and
 * only the shopper-facing columns. A store missing anything collection needs (pin, phone, hours)
 * is left out rather than shown half-filled. Cached for about a minute: order_create checks the
 * chosen store again, so a store switched off in the meantime can't take an order.
 */
export async function getStores(): Promise<Store[]> {
  "use cache";
  cacheTag(STORES_TAG);
  cacheLife("minutes");

  const { data, error } = await publicDb()
    .from("locations")
    .select(STORE_SELECT)
    .eq("kind", "store")
    .eq("active", true)
    .eq("collects", true)
    .order("name");
  if (error) throw new Error(`Stores unavailable: ${error.message}`);
  return ((data ?? []) as unknown as StoreRow[]).flatMap((row) => {
    const store = readStore(row);
    if (!store) console.error(`Store ${row.code} isn't complete enough to collect from; hidden.`);
    return store ? [store] : [];
  });
}
