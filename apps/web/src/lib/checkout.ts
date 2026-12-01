/**
 * Placing an order: one implementation for the website (cookie session) and the app (bearer
 * token). Re-confirms every hold, prices the bag from the database catalogue, and creates the order
 * through the server-only order_create, which refuses unless every line is still held for this
 * shopper. The client only ever says how and where to deliver.
 */
import { checkoutSchema, deliveryFeeCents, fieldErrors, lineKey } from "@alert/core";
import { bagSnapshotSchema, describeRefreshNotice } from "@alert/db/bag";
import type { Account } from "./account";
import { getCatalogue } from "./catalogue";
import type { ShopperDb } from "./shopper";
import { serviceDb } from "./supabase-service";

export type PlaceOrderResult = { ok: true; number: string } | { ok: false; error: string; fields?: Record<string, string> };

export async function placeOrder(db: ShopperDb, account: Account, details: unknown, channel: "web" | "app"): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(details);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted details.", fields: fieldErrors(parsed.error) };

  // Re-hold everything first; if anything had to shrink, the shopper reviews the bag.
  const refreshed = await db.rpc("bag_refresh");
  const snapshot = bagSnapshotSchema.safeParse(refreshed.data);
  if (refreshed.error || !snapshot.success) return { ok: false, error: "We couldn't read your bag. Please try again." };
  const bag = snapshot.data;
  const catalogue = await getCatalogue();
  if (bag.notices.length > 0) {
    const names = new Map(bag.lines.map((l) => [l.variantId, catalogue.findProduct(l.productSlug)?.name ?? "An item"]));
    const changes = bag.notices.map((n) => describeRefreshNotice(n, names.get(n.variantId) ?? "An item")).join(" ");
    return { ok: false, error: `Your bag changed before checkout. ${changes} Please check your bag, then try again.` };
  }
  if (bag.lines.length === 0) return { ok: false, error: "Your bag is empty." };
  if (!bag.lines.every((l) => l.held)) return { ok: false, error: "Some items in your bag are no longer held. Please check your bag." };

  const priced = catalogue.priceBag(
    bag.lines.map((l) => ({ slug: l.productSlug, ...(l.option ? { option: l.option } : {}), qty: l.qty })),
    { held: true },
  );
  const byKey = new Map(priced.lines.map((l) => [l.key, l]));
  const lines = [];
  for (const l of bag.lines) {
    const p = byKey.get(lineKey(l.productSlug, l.option ?? undefined));
    if (!p) return { ok: false, error: "Something in your bag is no longer sold. Please check your bag." };
    lines.push({
      variant_id: l.variantId,
      qty: l.qty,
      unit_price_cents: p.unitPriceCents,
      sku: l.sku,
      product_slug: l.productSlug,
      option_key: l.option,
      name: p.name,
      option_label: p.optionLabel ?? null,
    });
  }

  const { method, payment, contact, address } = parsed.data;
  const { data, error } = await serviceDb().rpc("order_create", {
    p_user: account.id,
    p_channel: channel,
    p_fulfilment: method,
    p_payment: payment,
    p_contact: { name: contact.name, phone: contact.phone, email: contact.email || account.email },
    p_address: method === "courier" && address ? address : null,
    p_lines: lines,
    p_delivery_cents: deliveryFeeCents(method, priced.subtotalCents),
  });
  if (error) {
    return error.code === "PT409"
      ? { ok: false, error: "Your bag changed. Please check it, then try again." }
      : { ok: false, error: "We couldn't place your order. Nothing was charged. Please try again." };
  }
  return { ok: true, number: (data as { number: string }).number };
}
