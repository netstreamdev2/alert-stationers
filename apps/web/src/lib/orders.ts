/**
 * The signed-in shopper's orders, from the database. Read as the shopper, so Row Level Security
 * only ever returns their own. Mapped to the shared Order shape the order pages already use.
 */
import { addressSchema, type Order } from "@alert/core";
import { shopperDb, type ShopperDb } from "./shopper";
import { serviceDb } from "./supabase-service";

const SELECT =
  "id, number, channel, status, fulfilment, payment_method, contact, address, subtotal_cents, delivery_cents, total_cents, paid_at, created_at, order_lines(position, product_slug, option_key, option_label, name, qty, unit_price_cents), order_events(kind, at, status)";

type Row = {
  id: string;
  number: string;
  channel: string;
  status: string;
  fulfilment: string;
  payment_method: string;
  contact: unknown;
  address: unknown;
  subtotal_cents: number;
  delivery_cents: number;
  total_cents: number;
  paid_at: string | null;
  created_at: string;
  order_lines: { position: number; product_slug: string; option_key: string | null; option_label: string | null; name: string; qty: number; unit_price_cents: number }[];
  order_events: { kind: string; at: string; status: string | null }[];
};

export interface ShopperOrder extends Order {
  /** The database id, for server-side payment calls. Never a secret. */
  dbId: string;
}

function toOrder(row: Row): ShopperOrder {
  const last = (kind: string) =>
    row.order_events
      .filter((e) => e.kind === kind)
      .map((e) => e.at)
      .sort()
      .at(-1);
  const contact = (row.contact ?? {}) as { name?: string; phone?: string; email?: string };
  const address = addressSchema.safeParse(row.address);
  const failedAt = !row.paid_at ? last("payment_failed") : undefined;
  const closedAt = row.status === "expired" || row.status === "cancelled" ? (last("expired") ?? last("cancelled")) : undefined;
  return {
    dbId: row.id,
    id: row.number,
    channel: row.channel === "app" ? "app" : "web",
    placedAt: new Date(row.created_at).toISOString(),
    method: row.fulfilment === "collect" ? "collect" : "courier",
    payment: row.payment_method === "payfast" ? "payfast" : row.payment_method === "eft" ? "eft" : "card",
    contact: { name: contact.name ?? "", phone: contact.phone ?? "", ...(contact.email ? { email: contact.email } : {}) },
    ...(address.success ? { address: address.data } : {}),
    lines: [...row.order_lines]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        slug: l.product_slug,
        ...(l.option_key ? { option: l.option_key } : {}),
        ...(l.option_label ? { optionLabel: l.option_label } : {}),
        name: l.name,
        qty: l.qty,
        unitPriceCents: l.unit_price_cents,
      })),
    subtotalCents: row.subtotal_cents,
    deliveryCents: row.delivery_cents,
    totalCents: row.total_cents,
    ...(row.paid_at ? { paidAt: new Date(row.paid_at).toISOString() } : {}),
    ...(failedAt ? { failedAt: new Date(failedAt).toISOString() } : {}),
    ...(closedAt ? { cancelledAt: new Date(closedAt).toISOString() } : {}),
    advances: [],
    // Real orders track exactly what staff record.
    status: row.status,
    history: row.order_events.filter((e) => e.kind === "status" && e.status).map((e) => ({ status: e.status as string, at: new Date(e.at).toISOString() })),
  };
}

export async function readOrder(number: string, as?: ShopperDb): Promise<ShopperOrder | null> {
  if (!/^AS-\d{6,9}$/.test(number)) return null;
  const db = as ?? (await shopperDb());
  const { data, error } = await db.from("orders").select(SELECT).eq("number", number).maybeSingle();
  if (error || !data) return null;
  return toOrder(data as unknown as Row);
}

export async function readOrders(): Promise<ShopperOrder[]> {
  const db = await shopperDb();
  const { data, error } = await db.from("orders").select(SELECT).order("created_at", { ascending: false }).limit(50);
  if (error || !data) return [];
  return (data as unknown as Row[]).map(toOrder);
}

/**
 * SERVER ONLY, bypassing Row Level Security: for a request already authorised another way (a
 * verified signed payment link). Never call it on the strength of user input alone.
 */
export async function readOrderAsServer(number: string): Promise<ShopperOrder | null> {
  return readOrder(number, serviceDb());
}
