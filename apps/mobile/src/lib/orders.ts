/**
 * The signed-in shopper's orders, read straight from the database as them: Row Level Security only
 * ever returns their own. Order pages update live when a payment lands or staff move an order on.
 */
import { addressSchema } from "@alert/core/address-schema";
import { currentShipment, SHIPMENT_SELECT } from "@alert/db/shipment";
import {
  readShortfalls,
  SHORTFALL_EMBED,
  shortfallsDue,
  type Order,
  type Shortfall,
  type ShortfallChoice,
  type ShortfallRow,
} from "@alert/core/orders";
import { readStore, STORE_SELECT, type Store, type StoreRow } from "@alert/core/stores";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ownAccountId } from "./account";
import { db, liveChannel } from "./supabase";

const LINES = "position, product_slug, option_key, option_label, name, qty, unit_price_cents";
const BASE =
  "id, number, status, fulfilment, payment_method, contact, address, subtotal_cents, delivery_cents, delivery_heavy_cents, delivery_remote_cents, total_cents, wallet_cents, paid_at, created_at";
// One order also brings its missing items; the list doesn't need them.
// A collection order also brings its store (address, hours, phone) for the collection pass.
const SELECT_ONE = `${BASE}, order_lines(${LINES}, ${SHORTFALL_EMBED}), order_events(kind, at, status), collect_store:locations!orders_collect_location_id_fkey(${STORE_SELECT})`;
const SELECT_MANY = `${BASE}, order_lines(${LINES}), order_events(kind, at, status)`;

type Row = {
  id: string;
  number: string;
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

/** dbId for server calls; shortfalls are items packing couldn't find, and what the customer chose. */
export type AppOrder = Order & { dbId: string; shortfalls: Shortfall[]; collectStore: Store | null };

function toOrder(row: Row): AppOrder {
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
    shortfalls: readShortfalls(row.order_lines),
    collectStore: row.collect_store ? readStore(row.collect_store) : null,
    id: row.number,
    channel: "app",
    placedAt: new Date(row.created_at).toISOString(),
    method: row.fulfilment === "collect" ? "collect" : "courier",
    payment: row.payment_method === "eft" ? "eft" : "card",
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

export function useMyOrders(enabled: boolean) {
  return useQuery({
    queryKey: ["orders"],
    enabled,
    queryFn: async () => {
      // Only their own: staff may read every order, and this is the shopper's list.
      const me = await ownAccountId();
      if (!me) return [];
      const { data, error } = await db
        .from("orders")
        .select(SELECT_MANY)
        .eq("user_id", me)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error("We couldn't load your orders.");
      return (data as unknown as Row[]).map(toOrder);
    },
  });
}

/** While a payment is being confirmed the order is also asked for every few seconds, in case the live update is missed. */
export function useOrder(number: string, { confirming = false }: { confirming?: boolean } = {}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["order", number],
    refetchInterval: (q) => (confirming && q.state.data && !q.state.data.paidAt && !q.state.data.cancelledAt ? 3_000 : false),
    queryFn: async () => {
      const me = await ownAccountId();
      if (!me) return null;
      const read = async () => {
        const { data, error } = await db.from("orders").select(SELECT_ONE).eq("number", number).eq("user_id", me).maybeSingle();
        if (error) throw new Error("We couldn't load that order.");
        return data ? toOrder(data as unknown as Row) : null;
      };
      const order = await read();
      // A missing item nobody answered for in time becomes a refund; the database settles it when asked.
      if (order?.status === "paid" && shortfallsDue(order.shortfalls, Date.now())) {
        await db.rpc("order_settle_shortfalls", { p_order: order.dbId });
        return read();
      }
      return order;
    },
  });
  const dbId = query.data?.dbId;
  useEffect(() => {
    if (!dbId) return;
    const channel = liveChannel(`order-${dbId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${dbId}` }, () => {
        void client.invalidateQueries({ queryKey: ["order", number] });
        void client.invalidateQueries({ queryKey: ["orders"] });
        // A swap that costs less puts money in the wallet in the same change.
        void client.invalidateQueries({ queryKey: ["wallet"] });
        void client.invalidateQueries({ queryKey: ["shipment", dbId] });
      })
      // The courier's updates (on its way, at the hub) don't always change the order itself.
      .on("postgres_changes", { event: "*", schema: "public", table: "shipments", filter: `order_id=eq.${dbId}` }, () => {
        void client.invalidateQueries({ queryKey: ["shipment", dbId] });
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [dbId, number, client]);
  return query;
}

/**
 * The courier parcel for one of the shopper's own orders (`dbId` from useOrder, which already
 * filtered to theirs): the live shipment only, never a failed booking's staff notes.
 */
export function useShipment(dbId: string | undefined) {
  return useQuery({
    queryKey: ["shipment", dbId],
    enabled: Boolean(dbId),
    queryFn: async () => {
      const { data, error } = await db.from("shipments").select(SHIPMENT_SELECT).eq("order_id", dbId!);
      if (error) throw new Error("We couldn't load the tracking.");
      const s = currentShipment(data ?? []);
      return s && s.tracking_ref && s.status !== "failed" && s.status !== "cancelled" ? s : null;
    },
  });
}

/** The database's own words for a refused choice are written for shoppers; anything else stays generic. */
const SHOPPER_CODES = new Set(["PT404", "PT409", "PT422"]);

/**
 * The customer's answer for a missing item. Sent as them: the database checks the order is theirs,
 * the choice is still open and the alternative still in stock, and works out any refund itself.
 */
export function useChooseShortfall(number: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ shortfall, choice, alternative }: { shortfall: number; choice: ShortfallChoice; alternative?: string }) => {
      const { error } = await db.rpc("order_choose_shortfall", {
        p_shortfall: shortfall,
        p_choice: choice,
        ...(choice === "alternative" && alternative ? { p_alternative: alternative } : {}),
      });
      if (error) throw new Error(SHOPPER_CODES.has(error.code) ? error.message : "That didn't go through. Please try again.");
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["order", number] });
      void client.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
}
