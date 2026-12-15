import type { Database } from "@alert/db/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { publicDb } from "./supabase";

export const SHOP_SETTINGS_TAG = "shop-settings";

/**
 * The minimum order in cents (0 = none), owner-set in the admin. Cached for display in the bag and
 * checkout; placeOrder reads it fresh, and the database refuses any order under it regardless.
 */
export async function getMinOrderCents(): Promise<number> {
  "use cache";
  cacheTag(SHOP_SETTINGS_TAG);
  cacheLife("minutes");
  return readMinOrderCents(publicDb());
}

export async function readMinOrderCents(db: SupabaseClient<Database>): Promise<number> {
  const { data, error } = await db.from("shop_settings").select("min_order_cents").maybeSingle();
  if (error || !data) throw new Error(`Shop settings unavailable${error ? `: ${error.message}` : ""}`);
  return data.min_order_cents;
}
