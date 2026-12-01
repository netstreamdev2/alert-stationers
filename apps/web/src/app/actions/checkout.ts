"use server";

import {
  appCheckoutSchema,
  checkoutSchema,
  deliveryFeeCents,
  fieldErrors,
  priceBag,
  type Order,
  type PricedBag,
} from "@alert/core";
import { bagSnapshotSchema } from "@alert/db/bag";
import { refresh } from "next/cache";
import { randomInt } from "node:crypto";
import { fromSnapshot } from "@/lib/bag-store";
import { getCatalogue } from "@/lib/catalogue";
import { hasSession, shopperDb } from "@/lib/shopper";
import { readOrder, readOrders, writeOrder } from "@/lib/order-store";
import { clearBagNow, refreshBag } from "./bag";

export type CheckoutResult = { ok: true; order: Order } | { ok: false; error: string; fields?: Record<string, string> };

/**
 * Creates an order awaiting payment. The server prices every line from the catalogue;
 * the client only says what was chosen and where it's going.
 */
async function createOrder(details: unknown, bag: PricedBag, channel: Order["channel"]): Promise<CheckoutResult> {
  const parsed = checkoutSchema.safeParse(details);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted details.", fields: fieldErrors(parsed.error) };

  if (bag.lines.length === 0) return { ok: false, error: "Your bag is empty, or everything in it has sold out." };

  const { method, payment, contact, address } = parsed.data;
  const deliveryCents = deliveryFeeCents(method, bag.subtotalCents);
  const order: Order = {
    id: `AS-${randomInt(100000, 1000000)}`,
    channel,
    placedAt: new Date().toISOString(),
    method,
    payment,
    contact: { name: contact.name, phone: contact.phone, ...(contact.email ? { email: contact.email } : {}) },
    ...(method === "courier" && address ? { address } : {}),
    lines: bag.lines.map((l) => ({
      slug: l.slug,
      ...(l.option ? { option: l.option } : {}),
      ...(l.optionLabel ? { optionLabel: l.optionLabel } : {}),
      name: l.name,
      qty: l.qty,
      unitPriceCents: l.unitPriceCents,
    })),
    subtotalCents: bag.subtotalCents,
    deliveryCents,
    totalCents: bag.subtotalCents + deliveryCents,
    advances: [],
  };
  await writeOrder(order);
  return { ok: true, order };
}

/**
 * Website checkout: re-confirms every hold in the shopper's database bag first. If anything
 * changed (a lapsed hold whose stock sold), nothing is ordered and the shopper reviews the bag.
 */
export async function startCheckout(details: unknown): Promise<CheckoutResult> {
  const checked = await refreshBag();
  if (checked.messages.length > 0) {
    return { ok: false, error: `Your bag changed before checkout. ${checked.messages.join(" ")} Please check your bag, then try again.` };
  }
  const db = await shopperDb();
  if (!(await hasSession(db))) return { ok: false, error: "Your bag is empty." };
  const { data, error } = await db.rpc("bag_get");
  const snapshot = bagSnapshotSchema.safeParse(data);
  if (error || !snapshot.success) return { ok: false, error: "We couldn't read your bag. Please try again." };
  const state = fromSnapshot(snapshot.data);
  if (!state.allHeld) return { ok: false, error: "Some items in your bag are no longer held. Please check your bag, then try again." };
  const catalogue = await getCatalogue();
  return createOrder(details, catalogue.priceBag(state.lines, { held: true }), "web");
}

/** App preview checkout: the preview's demo bag comes with the request. */
export async function startAppCheckout(input: unknown): Promise<CheckoutResult> {
  const parsed = appCheckoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check the highlighted details.", fields: fieldErrors(parsed.error) };
  // The in-browser app preview is a prototype on demo data, priced by the seed catalogue.
  return createOrder(parsed.data.details, priceBag(parsed.data.lines), "app");
}

/**
 * The mock payment gateway's answer. In production this is the provider's verified
 * server-to-server notification (PayFast ITN / Yoco webhook), never the browser.
 */
export async function completePayment(id: unknown, outcome: unknown): Promise<CheckoutResult> {
  if (typeof id !== "string" || (outcome !== "approve" && outcome !== "decline")) return { ok: false, error: "Something went wrong." };
  const order = await readOrder(id);
  if (!order) return { ok: false, error: "We couldn't find that order." };
  if (order.paidAt) return { ok: true, order };

  const now = new Date().toISOString();
  let updated: Order;
  if (outcome === "approve") {
    // A retry after a decline clears the decline.
    const { failedAt, ...rest } = order;
    void failedAt;
    updated = { ...rest, paidAt: now };
  } else {
    updated = { ...order, failedAt: now };
  }
  await writeOrder(updated);
  if (outcome === "approve" && order.channel === "web") await clearBagNow();
  refresh();
  return { ok: true, order: updated };
}

/** Staff: move an order one step forward (admin). */
export async function advanceOrder(id: unknown): Promise<CheckoutResult> {
  if (typeof id !== "string") return { ok: false, error: "Something went wrong." };
  const order = await readOrder(id);
  if (!order) return { ok: false, error: "We couldn't find that order." };
  if (!order.paidAt || order.cancelledAt) return { ok: false, error: "Only paid orders can move forward." };
  const updated = { ...order, advances: [...order.advances, new Date().toISOString()].slice(-10) };
  await writeOrder(updated);
  refresh();
  return { ok: true, order: updated };
}

/** Staff: cancel an order (admin). */
export async function cancelOrder(id: unknown): Promise<CheckoutResult> {
  if (typeof id !== "string") return { ok: false, error: "Something went wrong." };
  const order = await readOrder(id);
  if (!order) return { ok: false, error: "We couldn't find that order." };
  const updated = { ...order, cancelledAt: new Date().toISOString() };
  await writeOrder(updated);
  refresh();
  return { ok: true, order: updated };
}

/** For the app preview's order list and tracking screen. */
export async function listMyOrders(): Promise<Order[]> {
  return readOrders();
}

export async function getMyOrder(id: unknown): Promise<Order | null> {
  return typeof id === "string" ? readOrder(id) : null;
}
