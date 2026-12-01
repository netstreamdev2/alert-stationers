/**
 * The signed-in shopper's orders, read straight from the database as them: Row Level Security only
 * ever returns their own. Order pages update live when a payment lands or staff move an order on.
 */
import type { Order } from "@alert/core/orders";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { db } from "./supabase";

const SELECT =
  "id, number, status, fulfilment, payment_method, contact, address, subtotal_cents, delivery_cents, total_cents, paid_at, created_at, order_lines(position, product_slug, option_key, option_label, name, qty, unit_price_cents), order_events(kind, at, status)";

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
  total_cents: number;
  paid_at: string | null;
  created_at: string;
  order_lines: { position: number; product_slug: string; option_key: string | null; option_label: string | null; name: string; qty: number; unit_price_cents: number }[];
  order_events: { kind: string; at: string; status: string | null }[];
};

export type AppOrder = Order & { dbId: string };

function toOrder(row: Row): AppOrder {
  const last = (kind: string) =>
    row.order_events
      .filter((e) => e.kind === kind)
      .map((e) => e.at)
      .sort()
      .at(-1);
  const contact = (row.contact ?? {}) as { name?: string; phone?: string; email?: string };
  const failedAt = !row.paid_at ? last("payment_failed") : undefined;
  const closedAt = row.status === "expired" || row.status === "cancelled" ? (last("expired") ?? last("cancelled")) : undefined;
  return {
    dbId: row.id,
    id: row.number,
    channel: "app",
    placedAt: new Date(row.created_at).toISOString(),
    method: row.fulfilment === "collect" ? "collect" : "courier",
    payment: row.payment_method === "eft" ? "eft" : "card",
    contact: { name: contact.name ?? "", phone: contact.phone ?? "", ...(contact.email ? { email: contact.email } : {}) },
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

export function useMyOrders(enabled: boolean) {
  return useQuery({
    queryKey: ["orders"],
    enabled,
    queryFn: async () => {
      const { data, error } = await db.from("orders").select(SELECT).order("created_at", { ascending: false }).limit(50);
      if (error) throw new Error("We couldn't load your orders.");
      return (data as unknown as Row[]).map(toOrder);
    },
  });
}

export function useOrder(number: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["order", number],
    queryFn: async () => {
      const { data, error } = await db.from("orders").select(SELECT).eq("number", number).maybeSingle();
      if (error) throw new Error("We couldn't load that order.");
      return data ? toOrder(data as unknown as Row) : null;
    },
  });
  const dbId = query.data?.dbId;
  useEffect(() => {
    if (!dbId) return;
    const channel = db
      .channel(`order-${dbId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${dbId}` }, () => {
        void client.invalidateQueries({ queryKey: ["order", number] });
        void client.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [dbId, number, client]);
  return query;
}
