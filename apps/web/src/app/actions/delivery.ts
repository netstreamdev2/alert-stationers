"use server";

import { addressSchema, fieldErrors } from "@alert/core";
import type { DeliveryAnswer } from "@alert/core/delivery-schema";
import { currentAccount } from "@/lib/account";
import { deliveryAnswer } from "@/lib/delivery-check";
import { shopperDb } from "@/lib/shopper";

export type DeliveryCheckResult =
  | { ok: true; answer: DeliveryAnswer }
  | { ok: false; error: string; fields?: Record<string, string>; signIn?: boolean };

/**
 * Checkout asks what delivering the bag to this address costs: the courier is asked whether the
 * address is outlying, and the answer comes back sealed, for the order to carry. Signed-in shoppers
 * only, like checkout itself.
 */
export async function checkDelivery(address: unknown): Promise<DeliveryCheckResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in to check out, so you can track your order.", signIn: true };
  const parsed = addressSchema.safeParse(address);
  if (!parsed.success) {
    const fields = Object.fromEntries(Object.entries(fieldErrors(parsed.error)).map(([k, v]) => [`address.${k}`, v]));
    return { ok: false, error: "Please check the address.", fields };
  }
  const result = await deliveryAnswer(await shopperDb(), account.id, parsed.data);
  return result.ok ? { ok: true, answer: result.answer } : { ok: false, error: result.error };
}
