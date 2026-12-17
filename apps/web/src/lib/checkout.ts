/**
 * Placing an order: one implementation for the website (cookie session) and the app (bearer
 * token). Re-confirms every hold, prices the bag and its delivery on the server, and creates the
 * order through the server-only order_create, which refuses unless every line is still held for
 * this shopper. The client only ever says how and where to deliver, and what delivery it was shown.
 * The email always comes from the signed-in account, never from the form.
 */
import { CHECKOUT_PAYMENT_METHODS, orderDetailsSchema, fieldErrors, formatRand, lineKey, toE164Phone } from "@alert/core";
import type { DeliveryCharge } from "@alert/core/delivery";
import { orderMinimum, orderMinimumText } from "@alert/core/pricing";
import { bagSnapshotSchema, describeRefreshNotice } from "@alert/db/bag";
import type { Account } from "./account";
import { getCatalogue } from "./catalogue";
import { parcelsFor, priceDelivery, readDeliveryPricing } from "./delivery";
import { checkAddress, openCheck } from "./delivery-check";
import { readMinOrderCents } from "./min-order";
import type { ShopperDb } from "./shopper";
import { serviceDb } from "./supabase-service";

/** The store has blocked this account (the database refuses its bag and orders). */
export const BLOCKED = "This account can\u2019t place orders here. If you think this is a mistake, contact the store.";

/** order_create’s answer when the store is missing, closed for collection or switched off. */
const STORE_UNAVAILABLE = "Choose a store to collect from";

/**
 * paid: the wallet covered the whole order, so there is nothing left to pay. delivery: the charge as
 * it is now, when it differs from the one the shopper was shown.
 */
export type PlaceOrderResult =
  | { ok: true; number: string; paid: boolean }
  | { ok: false; error: string; fields?: Record<string, string>; delivery?: DeliveryCharge };

export async function placeOrder(db: ShopperDb, account: Account, details: unknown, channel: "web" | "app"): Promise<PlaceOrderResult> {
  const parsed = orderDetailsSchema.safeParse(details);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted details.", fields: fieldErrors(parsed.error) };
  // Real orders are paid only the ways the store offers (the demo methods belong to the prototype).
  if (!(CHECKOUT_PAYMENT_METHODS as readonly string[]).includes(parsed.data.payment)) {
    return { ok: false, error: "Please choose how to pay.", fields: { payment: "Choose how to pay" } };
  }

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

  // The minimum order, read fresh: goods incl. VAT, before delivery. The database refuses an order
  // under it whatever happens here; this check only gives the shopper the plain reason first.
  const minimum = orderMinimum(priced.subtotalCents, await readMinOrderCents(db));
  if (!minimum.met) {
    const text = orderMinimumText(minimum);
    return { ok: false, error: `${text.title}. ${text.detail}` };
  }

  const { method, payment, contact, address, useWallet, storeId, deliveryCheck, expectedDeliveryCents } = parsed.data;

  // Courier delivery, worked out again here: today's prices, the bag as held, and the courier's
  // answer about the address (sealed by the delivery check, or asked now). If it isn't what the
  // shopper was shown, they see the new figure before anything is created.
  let deliveryCents = 0;
  let delivery: Record<string, number | string | boolean> | null = null;
  if (method === "courier" && address) {
    const [pricing, parcels] = await Promise.all([readDeliveryPricing(db), parcelsFor(bag.lines.map((l) => ({ slug: l.productSlug, qty: l.qty })))]);
    let check = deliveryCheck ? openCheck(deliveryCheck, account.id, address, parcels) : null;
    if (!check) {
      const asked = await checkAddress(db, address, parcels);
      if (!asked.ok) return { ok: false, error: asked.error };
      check = { ...asked.check, sameBoxes: true };
    }
    const estimate = priceDelivery(pricing, priced.subtotalCents, parcels, check.reach);
    if (expectedDeliveryCents !== estimate.charge.totalCents) {
      return {
        ok: false,
        error:
          expectedDeliveryCents === undefined
            ? "Please check the delivery charge, then place your order."
            : `Delivery is now ${formatRand(estimate.charge.totalCents)}, not ${formatRand(expectedDeliveryCents)}. Please check your total, then place your order again.`,
        delivery: estimate.charge,
      };
    }
    deliveryCents = estimate.charge.totalCents;
    delivery = {
      heavyCents: estimate.charge.heavyCents,
      remoteCents: estimate.charge.remoteCents,
      shippingKg: estimate.shippingKg,
      ...(check.reach === "regional" || check.reach === "standard" ? { regional: check.reach === "regional" } : {}),
      // The courier's price, for staff, only if it was for these same boxes.
      ...(check.sameBoxes && check.quoteCents !== null ? { quoteCents: check.quoteCents } : {}),
      ...(check.sameBoxes && check.service ? { quoteService: check.service } : {}),
    };
  }

  const { data, error } = await serviceDb().rpc("order_create", {
    p_user: account.id,
    p_channel: channel,
    p_fulfilment: method,
    p_payment: payment,
    p_contact: { name: contact.name, phone: contact.phone, email: account.email },
    p_address: method === "courier" && address ? address : null,
    p_lines: lines,
    p_delivery_cents: deliveryCents,
    ...(delivery ? { p_delivery: delivery } : {}),
    // Only whether to use it: the database reads the balance and decides how much.
    p_use_wallet: useWallet === true,
    // The database checks the store is open for collection; a delivery names none.
    ...(method === "collect" && storeId ? { p_collect_location: storeId } : {}),
  });
  if (error) {
    if (error.code === "PT403") return { ok: false, error: BLOCKED };
    // The minimum changed between our check and the insert: the database has the last word.
    if (error.code === "PT422" && error.message.startsWith("Orders start at")) return { ok: false, error: `${error.message}, before delivery.` };
    if (error.code === "PT422" && error.message === STORE_UNAVAILABLE) {
      return {
        ok: false,
        error: "That store isn\u2019t taking collections right now. Please choose another.",
        fields: { storeId: "Choose another store" },
      };
    }
    return error.code === "PT409"
      ? { ok: false, error: "Your bag changed. Please check it, then try again." }
      : { ok: false, error: "We couldn't place your order. Nothing was charged. Please try again." };
  }
  // Fill in a name or mobile the profile doesn't have yet, so the next checkout is pre-filled. Never
  // overwrite: an order can be for someone else, and the shopper's own details are theirs to change
  // in Account settings. Written as the shopper (RLS: their own row). A failure never undoes the order.
  const { data: saved } = await db.from("profiles").select("full_name, phone").eq("user_id", account.id).maybeSingle();
  const fill = {
    ...(!saved?.full_name ? { full_name: contact.name } : {}),
    ...(!saved?.phone ? { phone: toE164Phone(contact.phone) } : {}),
  };
  if (Object.keys(fill).length > 0) {
    const { error: profileError } = await db.from("profiles").upsert({ user_id: account.id, ...fill }, { onConflict: "user_id" });
    if (profileError) console.error("checkout: profile not saved:", profileError.code ?? "-");
  }
  const created = data as { number: string; paid?: boolean };
  return { ok: true, number: created.number, paid: created.paid === true };
}
