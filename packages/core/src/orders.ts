/**
 * Order rules shared by the website, the app and the admin. Pure functions with no
 * catalogue and no Zod, so client components can import them (@alert/core/orders).
 *
 * DEMO VALUES: delivery fees, the free-delivery threshold and the tracking speed are
 * placeholders for the proof of concept, not the client's real policy.
 */

export type FulfilmentMethod = "courier" | "collect";
/** "card" and "eft" are the proof of concept's demo methods; real orders are paid through PayFast. */
export type PaymentMethod = "card" | "eft" | "payfast";

/**
 * What the real checkout (web and app) offers. PayFast is the only provider (decided 2026-12-13):
 * the shopper picks a method on PayFast's page, from the ones the merchant account has switched on.
 */
export const CHECKOUT_PAYMENT_METHODS = ["payfast"] as const satisfies readonly PaymentMethod[];
/** The proof-of-concept prototype (/app preview and demo orders) keeps its own two. */
export const DEMO_PAYMENT_METHODS = ["card", "eft"] as const satisfies readonly PaymentMethod[];

export const DELIVERY_OPTIONS: Record<FulfilmentMethod, { label: string; detail: string; feeCents: number; freeFromCents?: number }> = {
  courier: { label: "Courier delivery", detail: "2–4 working days", feeCents: 9900, freeFromCents: 75000 },
  collect: { label: "Collect in store", detail: "Usually ready within 2 hours", feeCents: 0 },
};

export const PAYMENT_OPTIONS: Record<PaymentMethod, { label: string; detail: string; paidVia: string }> = {
  card: { label: "Card", detail: "Visa, Mastercard", paidVia: "by card" },
  eft: { label: "Instant EFT", detail: "Pay from your banking app", paidVia: "by Instant EFT" },
  payfast: { label: "PayFast", detail: "Choose how to pay on PayFast's secure page", paidVia: "through PayFast" },
};

export const SA_PROVINCES = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "North West",
  "Northern Cape",
  "Western Cape",
] as const;
export type Province = (typeof SA_PROVINCES)[number];

export function deliveryFeeCents(method: FulfilmentMethod, subtotalCents: number): number {
  const option = DELIVERY_OPTIONS[method];
  if (option.freeFromCents !== undefined && subtotalCents >= option.freeFromCents) return 0;
  return option.feeCents;
}

/** The VAT already inside a VAT-inclusive total (15%). */
/** "+27821234567" from "082 123 4567" or "+27 82 123 4567"; null if it isn't a South African number. Profiles store this form. */
export function toE164Phone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  if (/^0[1-8]\d{8}$/.test(digits)) return `+27${digits.slice(1)}`;
  if (/^\+27[1-8]\d{8}$/.test(digits)) return digits;
  return null;
}

/** "082 123 4567" from a stored "+27821234567", for showing in a form. */
export function toLocalPhone(e164: string | null | undefined): string {
  if (!e164 || !/^\+27[1-8]\d{8}$/.test(e164)) return "";
  const local = `0${e164.slice(3)}`;
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

export function vatIncludedCents(totalCents: number): number {
  return Math.round((totalCents * 15) / 115);
}

export interface OrderLine {
  slug: string;
  option?: string;
  optionLabel?: string;
  name: string;
  qty: number;
  unitPriceCents: number;
}

export interface Contact {
  name: string;
  phone: string;
  email?: string;
}

export interface Address {
  street: string;
  suburb: string;
  city: string;
  province: Province;
  postalCode: string;
}

/** An order as stored. Status is never stored: it's worked out from these timestamps. */
export interface Order {
  id: string;
  channel: "web" | "app";
  placedAt: string;
  method: FulfilmentMethod;
  payment: PaymentMethod;
  contact: Contact;
  address?: Address;
  lines: OrderLine[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  paidAt?: string;
  failedAt?: string;
  cancelledAt?: string;
  /** Times staff moved the order forward by hand (admin). */
  advances: string[];
  /**
   * Real orders (from the database) carry their fulfilment status and its history. When present,
   * tracking follows them exactly; without them (demo orders) it advances on the demo timer.
   */
  status?: string;
  history?: { status: string; at: string }[];
}

/** Database status → the tracking step shoppers see. */
const DB_STEP: Record<string, OrderStatus> = {
  paid: "paid",
  packed: "packed",
  shipped: "shipped",
  out_for_delivery: "out-for-delivery",
  delivered: "delivered",
  ready: "ready",
  collected: "collected",
};

export type OrderStatus =
  | "awaiting-payment"
  | "payment-failed"
  | "cancelled"
  | "paid"
  | "packed"
  | "shipped"
  | "out-for-delivery"
  | "delivered"
  | "ready"
  | "collected";

const COURIER_STEPS = ["paid", "packed", "shipped", "out-for-delivery", "delivered"] as const;
const COLLECT_STEPS = ["paid", "packed", "ready", "collected"] as const;

export const STATUS_LABELS: Record<OrderStatus, string> = {
  "awaiting-payment": "Awaiting payment",
  "payment-failed": "Payment declined",
  cancelled: "Cancelled",
  paid: "Order confirmed",
  packed: "Packed",
  shipped: "With the courier",
  "out-for-delivery": "Out for delivery",
  delivered: "Delivered",
  ready: "Ready for collection",
  collected: "Collected",
};

/** Demo speed: each tracking step arrives this long after the previous one. */
export const DEMO_STEP_MS = 2 * 60 * 1000;

export interface TimelineStep {
  status: OrderStatus;
  label: string;
  /** When it happened, if it has. */
  at: string | null;
  done: boolean;
  current: boolean;
}

export interface OrderProgress {
  status: OrderStatus;
  steps: TimelineStep[];
  /** True once the last step is reached (or the order can't move any more). */
  final: boolean;
}

/**
 * Where an order is at `nowMs`. After payment, each step arrives DEMO_STEP_MS after
 * the last; every staff "advance" jumps one step ahead.
 */
export function orderProgress(
  order: Pick<Order, "method" | "paidAt" | "failedAt" | "cancelledAt" | "advances" | "status" | "history">,
  nowMs: number,
): OrderProgress {
  const keys: readonly OrderStatus[] = order.method === "courier" ? COURIER_STEPS : COLLECT_STEPS;
  const make = (reached: number, times: (string | null)[]): TimelineStep[] =>
    keys.map((status, i) => ({ status, label: STATUS_LABELS[status], at: times[i] ?? null, done: i < reached, current: i === reached - 1 }));

  if (order.cancelledAt) return { status: "cancelled", steps: make(0, []), final: true };
  if (!order.paidAt) {
    return { status: order.failedAt ? "payment-failed" : "awaiting-payment", steps: make(0, []), final: false };
  }

  // A real order: exactly the steps staff have recorded, with the time each happened.
  if (order.status !== undefined) {
    const step = DB_STEP[order.status] ?? "paid";
    const reached = Math.max(1, keys.indexOf(step) + 1);
    const times = keys.map((key, i) => {
      if (i >= reached) return null;
      if (i === 0) return order.paidAt ?? null;
      return order.history?.filter((h) => DB_STEP[h.status] === key).map((h) => h.at).sort().at(-1) ?? null;
    });
    return { status: keys[reached - 1] ?? "paid", steps: make(reached, times), final: reached === keys.length };
  }

  const paid = Date.parse(order.paidAt);
  const elapsed = Math.max(0, nowMs - paid);
  const auto = 1 + Math.floor(elapsed / DEMO_STEP_MS);
  const reached = Math.min(keys.length, auto + order.advances.length);

  const times = keys.map((_, i) => {
    if (i >= reached) return null;
    if (i === 0) return order.paidAt ?? null;
    const autoAt = paid + i * DEMO_STEP_MS;
    if (autoAt <= nowMs) return new Date(autoAt).toISOString();
    return order.advances[order.advances.length - 1] ?? null;
  });

  const status = keys[reached - 1] ?? "paid";
  return { status, steps: make(reached, times), final: reached === keys.length };
}

/** Short, readable order number. */
export function formatOrderId(id: string): string {
  return `#${id}`;
}
