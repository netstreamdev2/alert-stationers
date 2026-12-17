/**
 * The signed-in shopper's orders, from the database. Read as the shopper, so Row Level Security
 * only ever returns their own. Mapped to the shared Order shape the order pages already use.
 */
import { currentShipment, SHIPMENT_SELECT, type Shipment } from "@alert/db/shipment";
import { addressSchema, type Order } from "@alert/core";
import { readShortfalls, SHORTFALL_EMBED, shortfallsDue, type Shortfall, type ShortfallRow } from "@alert/core/orders";
import { readStore, STORE_SELECT, type Store, type StoreRow } from "@alert/core/stores";
import { ownAccountId, shopperDb, type ShopperDb } from "./shopper";
import { serviceDb } from "./supabase-service";

const LINES = "position, product_slug, option_key, option_label, name, qty, unit_price_cents";
const BASE =
  "id, number, channel, status, fulfilment, payment_method, contact, address, subtotal_cents, delivery_cents, delivery_heavy_cents, delivery_remote_cents, total_cents, wallet_cents, paid_at, created_at";
// One order also brings its missing items; the list doesn't need them.
// A collection order also brings its store (address, hours, phone) for the collection pass.
const SELECT_ONE = `${BASE}, order_lines(${LINES}, ${SHORTFALL_EMBED}), order_events(kind, at, status), collect_store:locations!orders_collect_location_id_fkey(${STORE_SELECT})`;
const SELECT_MANY = `${BASE}, order_lines(${LINES}), order_events(kind, at, status)`;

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
  delivery_heavy_cents: number;
  delivery_remote_cents: number;
  total_cents: number;
  wallet_cents: number;
  paid_at: string | null;
  created_at: string;
  order_lines: {
    position: number;
    product_slug: string;
    option_key: string | null;
    option_label: string | null;
    name: string;
    qty: number;
    unit_price_cents: number;
    order_shortfalls?: ShortfallRow | ShortfallRow[] | null;
  }[];
  order_events: { kind: string; at: string; status: string | null }[];
  collect_store?: StoreRow | null;
};

export interface ShopperOrder extends Order {
  /** The database id, for server-side payment calls. Never a secret. */
  dbId: string;
  /** Items packing couldn't find, and what the customer chose for each. */
  shortfalls: Shortfall[];
  /** When this was read (ms since 1970): the "now" its shortfall deadlines are judged against. */
  readAtMs: number;
  /** Where a collection order is collected (null for deliveries, or a store no longer listed). */
  collectStore: Store | null;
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
    shortfalls: readShortfalls(row.order_lines),
    readAtMs: Date.now(),
    collectStore: row.collect_store ? readStore(row.collect_store) : null,
    channel: row.channel === "app" ? "app" : "web",
    placedAt: new Date(row.created_at).toISOString(),
    method: row.fulfilment === "collect" ? "collect" : "courier",
    payment: row.payment_method === "payfast" ? "payfast" : row.payment_method === "eft" ? "eft" : "card",
    contact: { name: contact.name ?? "", phone: contact.phone ?? "", ...(contact.email ? { email: contact.email } : {}) },
    ...(address.success ? { address: address.data } : {}),
    lines: [...row.order_lines]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        position: l.position,
        slug: l.product_slug,
        ...(l.option_key ? { option: l.option_key } : {}),
        ...(l.option_label ? { optionLabel: l.option_label } : {}),
        name: l.name,
        qty: l.qty,
        unitPriceCents: l.unit_price_cents,
      })),
    subtotalCents: row.subtotal_cents,
    deliveryCents: row.delivery_cents,
    deliveryHeavyCents: row.delivery_heavy_cents,
    deliveryRemoteCents: row.delivery_remote_cents,
    totalCents: row.total_cents,
    walletCents: row.wallet_cents,
    ...(row.paid_at ? { paidAt: new Date(row.paid_at).toISOString() } : {}),
    ...(failedAt ? { failedAt: new Date(failedAt).toISOString() } : {}),
    ...(closedAt ? { cancelledAt: new Date(closedAt).toISOString() } : {}),
    advances: [],
    // Real orders track exactly what staff record.
    status: row.status,
    history: row.order_events
      .filter((e) => e.kind === "status" && e.status)
      .map((e) => ({ status: e.status as string, at: new Date(e.at).toISOString() })),
  };
}

/**
 * One of the signed-in shopper's own orders (or, with `as`, the account a bearer token belongs to).
 * Filtered to their own as well as by Row Level Security, which lets verified staff read every order.
 */
export async function readOrder(number: string, as?: { db: ShopperDb; userId: string }): Promise<ShopperOrder | null> {
  if (!/^AS-\d{6,9}$/.test(number)) return null;
  const db = as?.db ?? (await shopperDb());
  const userId = as ? as.userId : await ownAccountId(db);
  if (!userId) return null;
  return readOrderWith(db, number, userId);
}

/** `userId` null reads any order: only for the service client, behind a signed payment link. */
async function readOrderWith(db: ShopperDb, number: string, userId: string | null): Promise<ShopperOrder | null> {
  const read = async () => {
    let q = db.from("orders").select(SELECT_ONE).eq("number", number);
    if (userId) q = q.eq("user_id", userId);
    const { data, error } = await q.maybeSingle();
    return error || !data ? null : toOrder(data as unknown as Row);
  };
  const order = await read();
  // A missing item nobody answered for in time becomes a refund. The database settles it when asked,
  // so it needs no scheduler; ask only when one is actually due.
  if (order?.status === "paid" && shortfallsDue(order.shortfalls, order.readAtMs)) {
    await db.rpc("order_settle_shortfalls", { p_order: order.dbId });
    return read();
  }
  return order;
}

/** The signed-in shopper's own orders, newest first (filtered to theirs: staff may read every order). */
export async function readOrders(): Promise<ShopperOrder[]> {
  const db = await shopperDb();
  const userId = await ownAccountId(db);
  if (!userId) return [];
  const { data, error } = await db
    .from("orders")
    .select(SELECT_MANY)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return (data as unknown as Row[]).map(toOrder);
}

/**
 * SERVER ONLY, bypassing Row Level Security: for a request already authorised another way (a
 * verified signed payment link). Never call it on the strength of user input alone.
 */
export async function readOrderAsServer(number: string): Promise<ShopperOrder | null> {
  if (!/^AS-\d{6,9}$/.test(number)) return null;
  return readOrderWith(serviceDb(), number, null);
}

/**
 * The courier parcel for one of the shopper's own orders (`orderDbId` from readOrder, which already
 * checked it's theirs): the live shipment only, never a failed booking's staff notes.
 */
export async function readShipment(orderDbId: string): Promise<Shipment | null> {
  const db = await shopperDb();
  const { data } = await db.from("shipments").select(SHIPMENT_SELECT).eq("order_id", orderDbId);
  const shipment = currentShipment(data ?? []);
  return shipment && shipment.tracking_ref && shipment.status !== "failed" && shipment.status !== "cancelled" ? shipment : null;
}
