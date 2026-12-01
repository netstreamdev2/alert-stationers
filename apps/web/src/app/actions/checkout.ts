"use server";

import { randomUUID } from "node:crypto";
import { checkoutSchema, deliveryFeeCents, fieldErrors, lineKey, type Order } from "@alert/core";
import { bagSnapshotSchema } from "@alert/db/bag";
import { refresh } from "next/cache";
import { currentAccount } from "@/lib/account";
import { getCatalogue } from "@/lib/catalogue";
import { readOrder } from "@/lib/orders";
import { activeProvider, recordPayment } from "@/lib/payments";
import { shopperDb } from "@/lib/shopper";
import { serviceDb } from "@/lib/supabase-service";
import { refreshBag } from "./bag";

export type CheckoutResult =
  | { ok: true; order: Order }
  | { ok: false; error: string; fields?: Record<string, string>; signIn?: boolean };

const SIGN_IN: CheckoutResult = { ok: false, error: "Sign in to check out, so you can track your order.", signIn: true };

/**
 * Website checkout. Needs a signed-in account. Re-confirms every hold first; if anything changed
 * (a lapsed hold whose stock sold), nothing is ordered and the shopper reviews the bag. The server
 * prices every line from the database catalogue; the client only says how and where to deliver.
 */
export async function startCheckout(details: unknown): Promise<CheckoutResult> {
  const account = await currentAccount();
  if (!account) return SIGN_IN;

  const parsed = checkoutSchema.safeParse(details);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted details.", fields: fieldErrors(parsed.error) };

  const checked = await refreshBag();
  if (checked.messages.length > 0) {
    return { ok: false, error: `Your bag changed before checkout. ${checked.messages.join(" ")} Please check your bag, then try again.` };
  }

  const db = await shopperDb();
  const { data, error } = await db.rpc("bag_get");
  const snapshot = bagSnapshotSchema.safeParse(data);
  if (error || !snapshot.success) return { ok: false, error: "We couldn't read your bag. Please try again." };
  const bag = snapshot.data;
  if (bag.lines.length === 0) return { ok: false, error: "Your bag is empty." };
  if (!bag.lines.every((l) => l.held)) return { ok: false, error: "Some items in your bag are no longer held. Please check your bag, then try again." };

  const catalogue = await getCatalogue();
  const priced = catalogue.priceBag(
    bag.lines.map((l) => ({ slug: l.productSlug, ...(l.option ? { option: l.option } : {}), qty: l.qty })),
    { held: true },
  );
  const byKey = new Map(priced.lines.map((l) => [l.key, l]));
  const lines = bag.lines.map((l) => {
    const p = byKey.get(lineKey(l.productSlug, l.option ?? undefined));
    return p
      ? {
          variant_id: l.variantId,
          qty: l.qty,
          unit_price_cents: p.unitPriceCents,
          sku: l.sku,
          product_slug: l.productSlug,
          option_key: l.option,
          name: p.name,
          option_label: p.optionLabel ?? null,
        }
      : null;
  });
  if (lines.some((l) => l === null)) return { ok: false, error: "Something in your bag is no longer sold. Please check your bag." };

  const { method, payment, contact, address } = parsed.data;
  const { data: created, error: createError } = await serviceDb().rpc("order_create", {
    p_user: account.id,
    p_channel: "web",
    p_fulfilment: method,
    p_payment: payment,
    p_contact: { name: contact.name, phone: contact.phone, email: contact.email || account.email },
    p_address: method === "courier" && address ? address : null,
    p_lines: lines,
    p_delivery_cents: deliveryFeeCents(method, priced.subtotalCents),
  });
  if (createError) {
    return createError.code === "PT409"
      ? { ok: false, error: "Your bag changed. Please check it, then try again." }
      : { ok: false, error: "We couldn't place your order. Nothing was charged. Please try again." };
  }

  refresh();
  const order = await readOrder((created as { number: string }).number);
  return order ? { ok: true, order } : { ok: false, error: "Your order was placed, but we couldn't show it. See your orders." };
}

/**
 * The test gateway's answer, while no real provider is connected (PAYMENT_PROVIDER=mock, never in
 * production). It goes through the same recordPayment path a verified PayFast or Yoco notification
 * will use, and only for the signed-in shopper's own order.
 */
export async function payWithTestGateway(number: unknown, outcome: unknown): Promise<CheckoutResult> {
  if (activeProvider() !== "mock") return { ok: false, error: "Payments aren't connected yet." };
  if (typeof number !== "string" || (outcome !== "approve" && outcome !== "decline")) return { ok: false, error: "Something went wrong." };
  if (!(await currentAccount())) return SIGN_IN;

  const order = await readOrder(number);
  if (!order) return { ok: false, error: "We couldn't find that order." };
  if (order.paidAt) return { ok: true, order };
  if (order.cancelledAt) return { ok: false, error: "This order's payment window has closed. Your bag is still on the website." };

  const result = await recordPayment({
    orderId: order.dbId,
    provider: "mock",
    providerRef: randomUUID(),
    amountCents: order.totalCents,
    outcome: outcome === "approve" ? "paid" : "failed",
  });
  if ("error" in result) return { ok: false, error: "We couldn't record that payment. Please try again." };
  refresh();
  const updated = await readOrder(number);
  return updated ? { ok: true, order: updated } : { ok: false, error: "We couldn't find that order." };
}
