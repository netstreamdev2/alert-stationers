import { collectQrText } from "@alert/core/stores";
import type { ShopperOrder } from "./orders";
import { shopperDb, type ShopperDb } from "./shopper";

/** Statuses a collection order can still be collected in. */
const COLLECTABLE = new Set(["paid", "packing", "packed", "ready"]);

export interface CollectPassData {
  code: string;
  qrText: string;
}

/**
 * The collection pass for one of the shopper's own orders: its 8-digit code and what the QR holds.
 * The database makes the code (my_collect_code), and only for the shopper's own paid collection order
 * that hasn't been collected, cancelled or expired. Null otherwise, so a pass never shows a made-up code.
 */
export async function collectPassFor(order: ShopperOrder, db?: ShopperDb): Promise<CollectPassData | null> {
  if (order.method !== "collect" || !order.paidAt || !order.status || !COLLECTABLE.has(order.status)) return null;
  const { data: code, error } = await (db ?? (await shopperDb())).rpc("my_collect_code", { p_order: order.dbId });
  return !error && typeof code === "string" && /^\d{8}$/.test(code) ? { code, qrText: collectQrText(order.id, code) } : null;
}
