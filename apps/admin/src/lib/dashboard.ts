import { can, type StaffRole } from "./admin";
import { staffDb } from "./supabase/server";

/**
 * The overview's figures, each fetched only for roles the database lets read it. Sales figures
 * cover paid orders only: an order counts the moment a verified payment notification marks it paid.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Enough for months of this store's orders; the page says so if a window ever hits it. */
const WINDOW_CAP = 5000;

export interface Seller {
  slug: string;
  name: string;
  units: number;
  revenueCents: number;
}

export interface Sales {
  todayCents: number;
  todayOrders: number;
  monthCents: number;
  monthOrders: number;
  prevMonthCents: number;
  avgOrderCents: number;
  appShare: number;
  daily: { day: string; cents: number }[];
  best: Seller[];
  capped: boolean;
  toDo: number;
  awaitingPayment: number;
  refundsDue: number;
  failedNotifications: number;
}

export interface LowStock {
  variantId: string;
  sku: string;
  name: string;
  onHand: number;
  reorderPoint: number;
  reorderQty: number;
}

/** Midnight in South Africa (UTC+2, no daylight saving), as a UTC timestamp. */
function saMidnight(now: number): number {
  const sa = now + 2 * 60 * 60 * 1000;
  return sa - (sa % DAY) - 2 * 60 * 60 * 1000;
}

/** The SA calendar day of a timestamp, "2026-12-14". */
function saDay(iso: string): string {
  return new Date(Date.parse(iso) + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function salesFigures(role: StaffRole, now: number): Promise<Sales | null> {
  if (!can(role, ["order_handler"])) return null;
  const db = await staffDb();
  const today = saMidnight(now);
  const monthStart = today - 29 * DAY;
  const prevStart = monthStart - 30 * DAY;

  const [month, prev, toDo, awaiting, refunds, failed] = await Promise.all([
    db
      .from("orders")
      .select("total_cents, paid_at, channel, order_lines(product_slug, name, qty, line_total_cents)")
      .not("paid_at", "is", null)
      .gte("paid_at", new Date(monthStart).toISOString())
      .order("paid_at", { ascending: false })
      .limit(WINDOW_CAP),
    db
      .from("orders")
      .select("total_cents")
      .not("paid_at", "is", null)
      .gte("paid_at", new Date(prevStart).toISOString())
      .lt("paid_at", new Date(monthStart).toISOString())
      .limit(WINDOW_CAP),
    db.from("orders").select("id", { count: "exact", head: true }).in("status", ["paid", "packing", "packed", "shipped", "out_for_delivery", "ready"]),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "awaiting_payment"),
    db.from("order_events").select("id", { count: "exact", head: true }).eq("kind", "refund_due").gte("at", new Date(monthStart).toISOString()),
    db
      .from("payment_notifications")
      .select("id", { count: "exact", head: true })
      .neq("verdict", "recorded")
      .gte("received_at", new Date(today - 6 * DAY).toISOString()),
  ]);

  const orders = month.data ?? [];
  const byDay = new Map<string, number>();
  for (let i = 0; i < 30; i++) byDay.set(new Date(monthStart + i * DAY + 2 * 60 * 60 * 1000).toISOString().slice(0, 10), 0);
  const sellers = new Map<string, Seller>();
  let todayCents = 0;
  let todayOrders = 0;
  let monthCents = 0;
  let app = 0;
  for (const order of orders) {
    monthCents += order.total_cents;
    if (order.channel === "app") app++;
    if (Date.parse(order.paid_at!) >= today) {
      todayCents += order.total_cents;
      todayOrders++;
    }
    const day = saDay(order.paid_at!);
    byDay.set(day, (byDay.get(day) ?? 0) + order.total_cents);
    for (const line of order.order_lines) {
      const s = sellers.get(line.product_slug) ?? { slug: line.product_slug, name: line.name, units: 0, revenueCents: 0 };
      s.units += line.qty;
      s.revenueCents += line.line_total_cents;
      sellers.set(line.product_slug, s);
    }
  }

  return {
    todayCents,
    todayOrders,
    monthCents,
    monthOrders: orders.length,
    prevMonthCents: (prev.data ?? []).reduce((n, o) => n + o.total_cents, 0),
    avgOrderCents: orders.length ? Math.round(monthCents / orders.length) : 0,
    appShare: orders.length ? app / orders.length : 0,
    daily: [...byDay].map(([day, cents]) => ({ day, cents })),
    best: [...sellers.values()].sort((a, b) => b.units - a.units || b.revenueCents - a.revenueCents).slice(0, 10),
    capped: orders.length >= WINDOW_CAP,
    toDo: toDo.count ?? 0,
    awaitingPayment: awaiting.count ?? 0,
    refundsDue: refunds.count ?? 0,
    failedNotifications: failed.count ?? 0,
  };
}

/** Variants at or below their reorder point, lowest first. */
export async function lowStock(role: StaffRole): Promise<LowStock[] | null> {
  if (!can(role, ["stock_manager"])) return null;
  const db = await staffDb();
  const [{ data: levels }, { data: admin }] = await Promise.all([
    db.from("stock_levels").select("variant_id, on_hand, variants(sku, option_label, active, products(name, status))").limit(5000),
    db.from("variant_admin").select("variant_id, reorder_point, reorder_qty").limit(5000),
  ]);
  const rules = new Map((admin ?? []).map((a) => [a.variant_id, a]));
  const onHand = new Map<string, { sku: string; name: string; onHand: number }>();
  for (const l of levels ?? []) {
    const v = l.variants;
    if (!v || !v.active || v.products?.status !== "active") continue;
    const prev = onHand.get(l.variant_id);
    const name = v.option_label ? `${v.products.name} · ${v.option_label}` : v.products.name;
    onHand.set(l.variant_id, { sku: v.sku, name, onHand: (prev?.onHand ?? 0) + l.on_hand });
  }
  const low: LowStock[] = [];
  for (const [variantId, s] of onHand) {
    const rule = rules.get(variantId);
    const point = rule?.reorder_point ?? 0;
    if (s.onHand <= point) low.push({ variantId, ...s, reorderPoint: point, reorderQty: rule?.reorder_qty ?? 0 });
  }
  return low.sort((a, b) => a.onHand - b.onHand || a.name.localeCompare(b.name));
}
