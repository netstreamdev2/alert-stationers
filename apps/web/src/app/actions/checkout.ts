"use server";

import { randomUUID } from "node:crypto";
import type { Order } from "@alert/core";
import type { DeliveryCharge } from "@alert/core/delivery";
import { refresh } from "next/cache";
import { currentAccount } from "@/lib/account";
import { placeOrder } from "@/lib/checkout";
import { verifyPayLink } from "@/lib/order-links";
import { readOrder, readOrderAsServer } from "@/lib/orders";
import { activeProvider, recordPayment } from "@/lib/payments";
import { shopperDb } from "@/lib/shopper";

export type CheckoutResult =
  | { ok: true; order: Order }
  | { ok: false; error: string; fields?: Record<string, string>; signIn?: boolean; delivery?: DeliveryCharge };

const SIGN_IN: CheckoutResult = { ok: false, error: "Sign in to check out, so you can track your order.", signIn: true };

/**
 * Website checkout. Needs a signed-in account; the shared placeOrder re-confirms holds, prices on
 * the server and creates the order. The client only says how and where to deliver.
 */
export async function startCheckout(details: unknown): Promise<CheckoutResult> {
  const account = await currentAccount();
  if (!account) return SIGN_IN;
  const placed = await placeOrder(await shopperDb(), account, details, "web");
  if (!placed.ok) return placed;
  refresh();
  const order = await readOrder(placed.number);
  return order ? { ok: true, order } : { ok: false, error: "Your order was placed, but we couldn't show it. See your orders." };
}

/**
 * The test gateway's answer, while no real provider is connected (PAYMENT_PROVIDER=mock, never in
 * production). It goes through the same recordPayment path a verified PayFast or Yoco notification
 * will use, and only for the signed-in shopper's own order.
 */
export async function payWithTestGateway(number: unknown, outcome: unknown, link?: unknown): Promise<CheckoutResult> {
  if (activeProvider() !== "mock") return { ok: false, error: "Payments aren't connected yet." };
  if (typeof number !== "string" || (outcome !== "approve" && outcome !== "decline")) return { ok: false, error: "Something went wrong." };
  // Either the signed-in owner, or the holder of this order's signed payment link (the app).
  const viaLink = typeof link === "string" && verifyPayLink(link, number);
  if (!viaLink && !(await currentAccount())) return SIGN_IN;

  const order = viaLink ? await readOrderAsServer(number) : await readOrder(number);
  if (!order) return { ok: false, error: "We couldn't find that order." };
  if (order.paidAt) return { ok: true, order };
  if (order.cancelledAt) return { ok: false, error: "This order's payment window has closed. Your bag is still on the website." };

  const result = await recordPayment({
    orderId: order.dbId,
    provider: "mock",
    providerRef: randomUUID(),
    amountCents: order.totalCents - (order.walletCents ?? 0),
    outcome: outcome === "approve" ? "paid" : "failed",
  });
  if ("error" in result) return { ok: false, error: "We couldn't record that payment. Please try again." };
  refresh();
  const updated = viaLink ? await readOrderAsServer(number) : await readOrder(number);
  return updated ? { ok: true, order: updated } : { ok: false, error: "We couldn't find that order." };
}
