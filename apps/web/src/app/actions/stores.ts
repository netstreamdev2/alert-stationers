"use server";

import type { StoreRoute } from "@alert/core/stores";
import { currentAccount } from "@/lib/account";
import { shopperDb } from "@/lib/shopper";
import { routeToStore } from "@/lib/store-route";

/**
 * Directions by road to a collection store, for the website's checkout. Signed-in shoppers only;
 * the location comes in the action's body, is used for this one request and never stored or logged.
 */
export async function routeToStoreAction(input: unknown): Promise<{ ok: true; route: StoreRoute } | { ok: false; error: string }> {
  if (!(await currentAccount())) return { ok: false, error: "Sign in to see directions." };
  const result = await routeToStore(await shopperDb(), input);
  return result.ok ? { ok: true, route: result.route } : { ok: false, error: result.error };
}
