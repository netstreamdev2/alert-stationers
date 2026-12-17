/**
 * Order rules shared by the website, the app and the admin. Pure functions with no
 * catalogue and no Zod, so client components can import them (@alert/core/orders).
 *
 * DEMO VALUES: the delivery fees here, the free-delivery threshold and the tracking speed belong to
 * the proof-of-concept prototype (the /app preview and demo orders). Real orders are charged by the
 * owner's settings through @alert/core/delivery.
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
  collect: { label: "Collect in store", detail: "From a store you choose", feeCents: 0 },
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

/** The prototype's delivery fee (the /app preview and demo orders only; real orders: @alert/core/delivery). */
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
  /** The line's place in the order (real orders): how missing items are matched to it. */
  position?: number;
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
  /** Real courier orders: the parts of deliveryCents that are surcharges (@alert/core/delivery). */
  deliveryHeavyCents?: number;
  deliveryRemoteCents?: number;
  totalCents: number;
  /** Paid from the wallet at checkout (the rest is paid through the payment provider). */
  walletCents?: number;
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
    keys.map((status, i) => ({
      status,
      label: STATUS_LABELS[status],
      at: times[i] ?? null,
      done: i < reached,
      current: i === reached - 1,
    }));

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
      return (
        order.history
          ?.filter((h) => DB_STEP[h.status] === key)
          .map((h) => h.at)
          .sort()
          .at(-1) ?? null
      );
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

// ─── Missing items ─────────────────────────────────────────────────────────────────────────────
// When packing finds an item missing, the customer chooses: one of up to three alternatives the
// database offers (never dearer, and the difference goes to their wallet), waiting for stock, or a
// refund of that item. No answer within 24 hours means a refund. The database decides all of it
// (order_choose_shortfall); these only read and explain.

export type ShortfallChoice = "alternative" | "wait" | "refund";

export interface Shortfall {
  id: number;
  /** The order line it belongs to. */
  position: number;
  name: string;
  optionLabel?: string;
  /** Units missing (can be fewer than the line's quantity). */
  qty: number;
  unitPriceCents: number;
  decideBy: string;
  /** The missing item itself, from the catalogue: its photos and details. */
  details?: ItemDetails;
  /** What the customer can pick instead, best first. */
  options: ShortfallOption[];
  /** The alternative chosen, once it is. */
  alternative?: { name: string; unitCents: number; image?: string };
  choice?: ShortfallChoice;
  chosenBy?: "customer" | "staff" | "auto";
  refundCents: number;
  /** The difference put in the wallet when the chosen alternative costs less. */
  creditCents: number;
  /**
   * An earlier swap's wallet difference the customer had already spent when that alternative turned
   * out to be missing too: theirs to keep, so it comes off whatever they choose next.
   */
  creditKeptCents: number;
  /** The alternative they chose last that couldn't be found at packing either. */
  failedName?: string;
  resolved: boolean;
}

export interface ShortfallOption {
  variantId: string;
  name: string;
  unitCents: number;
  image?: string;
  /** What the item is, from the catalogue, for a closer look before choosing. Missing if it has since gone off sale. */
  details?: ItemDetails;
}

/** A product's shopper-facing details. Image paths are our own ("/seed/..."); each app adds its origin. */
export interface ItemDetails {
  brand?: string;
  option?: string;
  swatch?: string;
  description?: string;
  images: string[];
  specs: { label: string; value: string }[];
  weightGrams?: number;
  /** "210 × 148 × 12 mm" */
  dimensions?: string;
}

interface VariantDetailsRow {
  option_label?: string | null;
  swatch?: string | null;
  image?: string | null;
  products?: {
    brand?: string | null;
    description?: string | null;
    specs?: unknown;
    image?: string | null;
    gallery?: unknown;
    weight_grams?: number | null;
    dimensions_mm?: unknown;
  } | null;
}

const ASSET = /^\/[A-Za-z0-9][A-Za-z0-9/_.-]*$/;

/** Reads a variants(…, products(…)) embed into ItemDetails, keeping only well-formed values. */
export function readItemDetails(v: VariantDetailsRow | VariantDetailsRow[] | null | undefined): ItemDetails | undefined {
  const row = Array.isArray(v) ? v[0] : v;
  if (!row) return undefined;
  const p = row.products ?? null;
  const gallery = Array.isArray(p?.gallery) ? (p.gallery as unknown[]) : [];
  const images = [
    ...new Set([row.image, p?.image, ...gallery].filter((x): x is string => typeof x === "string" && ASSET.test(x) && !x.includes(".."))),
  ];
  const specs = Array.isArray(p?.specs)
    ? (p.specs as unknown[])
        .filter((x): x is { label: unknown; value: unknown } => typeof x === "object" && x !== null && "label" in x && "value" in x)
        .map((x) => ({ label: String(x.label), value: String(x.value) }))
        .filter((x) => x.label && x.value)
    : [];
  const dims = (typeof p?.dimensions_mm === "object" && p.dimensions_mm !== null ? p.dimensions_mm : {}) as {
    l?: unknown;
    w?: unknown;
    h?: unknown;
  };
  const size = [dims.l, dims.w, dims.h].every((n) => typeof n === "number" && n > 0) ? `${dims.l} × ${dims.w} × ${dims.h} mm` : undefined;
  return {
    ...(p?.brand ? { brand: p.brand } : {}),
    ...(row.option_label ? { option: row.option_label } : {}),
    ...(row.swatch && /^#[0-9a-fA-F]{6}$/.test(row.swatch) ? { swatch: row.swatch } : {}),
    ...(p?.description ? { description: p.description } : {}),
    images,
    specs,
    ...(p?.weight_grams ? { weightGrams: p.weight_grams } : {}),
    ...(size ? { dimensions: size } : {}),
  };
}

/** Embed inside order_lines(...) in an orders select (one row per line at most). */
export const SHORTFALL_EMBED =
  "order_shortfalls(id, qty, decide_by, alternative_name, alternative_unit_cents, alternative_image, choice, chosen_by, refund_cents, credit_cents, credit_kept, failed_name, resolved_at, item:variants!order_shortfalls_variant_id_fkey(option_label, swatch, image, products(brand, description, specs, image, gallery, weight_grams, dimensions_mm)), order_shortfall_options(rank, variant_id, name, unit_cents, image, variants(option_label, swatch, image, products(brand, description, specs, image, gallery, weight_grams, dimensions_mm))))";

export interface ShortfallRow {
  id: number;
  qty: number;
  decide_by: string;
  alternative_name: string | null;
  alternative_unit_cents: number | null;
  alternative_image: string | null;
  choice: string | null;
  chosen_by: string | null;
  refund_cents: number;
  credit_cents?: number;
  credit_kept?: number;
  failed_name?: string | null;
  resolved_at: string | null;
  item?: VariantDetailsRow | VariantDetailsRow[] | null;
  order_shortfall_options?:
    | {
        rank: number;
        variant_id: string;
        name: string;
        unit_cents: number;
        image: string | null;
        variants?: VariantDetailsRow | VariantDetailsRow[] | null;
      }[]
    | null;
}

const CHOICES: readonly string[] = ["alternative", "wait", "refund"];
const CHOOSERS: readonly string[] = ["customer", "staff", "auto"];

/** The shortfalls of an order's lines, as embedded by SHORTFALL_EMBED (an object or a list, depending on the API's one-to-one detection). */
export function readShortfalls(
  lines: {
    position: number;
    name: string;
    option_label: string | null;
    unit_price_cents: number;
    order_shortfalls?: ShortfallRow | ShortfallRow[] | null;
  }[],
): Shortfall[] {
  const out: Shortfall[] = [];
  for (const line of lines) {
    const embedded = line.order_shortfalls;
    const rows = Array.isArray(embedded) ? embedded : embedded ? [embedded] : [];
    for (const r of rows) {
      out.push({
        id: r.id,
        position: line.position,
        name: line.name,
        ...(line.option_label ? { optionLabel: line.option_label } : {}),
        qty: r.qty,
        unitPriceCents: line.unit_price_cents,
        decideBy: new Date(r.decide_by).toISOString(),
        ...(() => {
          const details = readItemDetails(r.item);
          return details ? { details } : {};
        })(),
        options: [...(r.order_shortfall_options ?? [])]
          .sort((a, b) => a.rank - b.rank)
          .map((o) => {
            const details = readItemDetails(o.variants);
            return {
              variantId: o.variant_id,
              name: o.name,
              unitCents: o.unit_cents,
              ...(o.image ? { image: o.image } : {}),
              ...(details ? { details } : {}),
            };
          }),
        ...(r.alternative_name && r.alternative_unit_cents
          ? {
              alternative: {
                name: r.alternative_name,
                unitCents: r.alternative_unit_cents,
                ...(r.alternative_image ? { image: r.alternative_image } : {}),
              },
            }
          : {}),
        ...(r.choice && CHOICES.includes(r.choice) ? { choice: r.choice as ShortfallChoice } : {}),
        ...(r.chosen_by && CHOOSERS.includes(r.chosen_by) ? { chosenBy: r.chosen_by as NonNullable<Shortfall["chosenBy"]> } : {}),
        refundCents: r.refund_cents,
        creditCents: r.credit_cents ?? 0,
        creditKeptCents: r.credit_kept ?? 0,
        ...(r.failed_name ? { failedName: r.failed_name } : {}),
        resolved: r.resolved_at !== null,
      });
    }
  }
  return out.sort((a, b) => a.position - b.position);
}

/**
 * What the customer may still choose: anything while undecided and before the deadline, and a change
 * of mind while waiting for stock. Mirrors the database's rules for display only; it decides.
 */
export function shortfallChoices(s: Shortfall, orderStatus: string | undefined, nowMs: number): ShortfallChoice[] {
  if (orderStatus !== "paid" || s.resolved) return [];
  const open = s.choice === undefined ? Date.parse(s.decideBy) > nowMs : s.choice === "wait";
  if (!open) return [];
  const all: ShortfallChoice[] = s.options.length > 0 ? ["alternative", "wait", "refund"] : ["wait", "refund"];
  // Waiting pays nothing back, so it can't settle credit they've already kept.
  return all.filter((c) => c !== s.choice && !(c === "wait" && s.creditKeptCents > 0));
}

/** The refund a choice would mean: the whole item for a refund (less credit already kept), otherwise nothing. */
export function shortfallRefundFor(s: Shortfall, choice: ShortfallChoice): number {
  return choice === "refund" ? Math.max(0, s.qty * s.unitPriceCents - s.creditKeptCents) : 0;
}

/** What goes to the wallet if this alternative is chosen: the difference when it costs less (less credit already kept), never a negative. */
export function shortfallCreditFor(s: Shortfall, option: ShortfallOption): number {
  return Math.max(0, s.qty * (s.unitPriceCents - option.unitCents) - s.creditKeptCents);
}

/** Shortfalls still waiting for the customer's answer, past their deadline: the reader should ask the database to settle them. */
export function shortfallsDue(shortfalls: Shortfall[], nowMs: number): boolean {
  return shortfalls.some((s) => s.choice === undefined && Date.parse(s.decideBy) <= nowMs);
}

// ─── What happened to each line, and to the money ──────────────────────────────────────────────
// The order page tells the whole story: what went in the box, what didn't and why, what came
// instead, and what came back. Read from the database's own records; nothing is worked out twice.

export type LineFate = "ok" | "choose" | "waiting" | "back" | "refunded" | "swapped";

export interface LineOutcome {
  /** Units of the ordered item that go (or went) in the box. */
  packedQty: number;
  /** Units that weren't on the shelf (0 when they came back in stock). */
  missingQty: number;
  fate: LineFate;
  refundCents: number;
  creditCents: number;
  /** What was sent instead, when the customer chose an alternative. */
  alternative?: { name: string; unitCents: number; qty: number; image?: string };
  shortfall?: Shortfall;
}

export interface OrderMoney {
  paidCents: number;
  /** Of what they paid, the part that came from their wallet at checkout. */
  walletCents: number;
  /** Owed back to how they paid (whole items not sent), after what went back to the wallet. */
  refundCents: number;
  /**
   * Put in their wallet: the difference on cheaper swaps, plus refunds on an order the wallet paid
   * for (those go back to the wallet first, up to what it paid).
   */
  creditCents: number;
  /** What the order costs them now: paid, less what came back. */
  netCents: number;
  /** Something is still undecided, so these may change. */
  pending: boolean;
}

export function lineOutcome(line: { position?: number; qty: number }, shortfalls: Shortfall[]): LineOutcome {
  const s = line.position === undefined ? undefined : shortfalls.find((x) => x.position === line.position);
  if (!s) return { packedQty: line.qty, missingQty: 0, fate: "ok", refundCents: 0, creditCents: 0 };
  const base = { refundCents: s.refundCents, creditCents: s.creditCents + s.creditKeptCents, shortfall: s };
  if (s.choice === "wait" && s.resolved) return { ...base, packedQty: line.qty, missingQty: 0, fate: "back" };
  const packedQty = Math.max(0, line.qty - s.qty);
  if (s.choice === "refund") return { ...base, packedQty, missingQty: s.qty, fate: "refunded" };
  if (s.choice === "alternative" && s.alternative) {
    return {
      ...base,
      packedQty,
      missingQty: s.qty,
      fate: "swapped",
      alternative: {
        name: s.alternative.name,
        unitCents: s.alternative.unitCents,
        qty: s.qty,
        ...(s.alternative.image ? { image: s.alternative.image } : {}),
      },
    };
  }
  return { ...base, packedQty, missingQty: s.qty, fate: s.choice === "wait" ? "waiting" : "choose" };
}

export function orderMoney(totalCents: number, shortfalls: Shortfall[], walletCents = 0): OrderMoney {
  const refunds = shortfalls.reduce((n, s) => n + s.refundCents, 0);
  const credits = shortfalls.reduce((n, s) => n + s.creditCents + s.creditKeptCents, 0);
  // The database gives refunds back to the wallet first, up to what the wallet paid (shown here
  // as refunds before swaps, the usual order; the wallet page lists each movement exactly).
  const toWallet = Math.min(refunds, walletCents);
  return {
    paidCents: totalCents,
    walletCents,
    refundCents: refunds - toWallet,
    creditCents: credits + toWallet,
    netCents: Math.max(0, totalCents - refunds - credits),
    pending: shortfalls.some((s) => s.choice === undefined || (s.choice === "wait" && !s.resolved)),
  };
}

// ─── Paying with the wallet ───────────────────────────────────────────────────────────────────
// How much of the wallet goes towards a total. PayFast takes no less than R5.00, so the wallet covers
// the whole total or leaves at least that to pay. The database decides the real amount with the same
// rule (private.wallet_to_apply) when the order is created; checkout shows this as a preview.

export const MIN_CARD_PAYMENT_CENTS = 500;

export function walletToApply(totalCents: number, balanceCents: number): number {
  if (balanceCents <= 0 || totalCents <= 0) return 0;
  if (balanceCents >= totalCents) return totalCents;
  if (totalCents - balanceCents >= MIN_CARD_PAYMENT_CENTS) return balanceCents;
  return Math.max(totalCents - MIN_CARD_PAYMENT_CENTS, 0);
}

export const WALLET_ENTRY_KINDS = ["credit", "withdrawal", "reversal", "spend", "return"] as const;
export type WalletEntryKind = (typeof WALLET_ENTRY_KINDS)[number];

export interface WalletEntry {
  id: number;
  kind: WalletEntryKind;
  cents: number;
  note: string;
  at: string;
  /** The order this entry is about (for spending and giving back, the order the money went to). */
  orderNumber: string | null;
}
/**
 * Spending and giving back are recorded against the orders the money came from (so a withdrawal is
 * refunded to the right card); the shopper sees them against the order the money went to or came
 * back from, one line each.
 */
export const WALLET_ENTRY_SELECT =
  "id, kind, cents, note, at, source:orders!wallet_entries_order_id_fkey(number), towards:orders!wallet_entries_for_order_fkey(number)";

export interface WalletEntryRow {
  id: number;
  kind: string;
  cents: number;
  note: string;
  at: string;
  source: { number: string } | { number: string }[] | null;
  towards: { number: string } | { number: string }[] | null;
}

export function readWalletEntries(rows: WalletEntryRow[]): WalletEntry[] {
  const one = (o: WalletEntryRow["source"]) => (Array.isArray(o) ? o[0] : o)?.number ?? null;
  const out: WalletEntry[] = [];
  for (const e of rows) {
    if (!(WALLET_ENTRY_KINDS as readonly string[]).includes(e.kind)) continue;
    const orderNumber = e.kind === "spend" || e.kind === "return" ? one(e.towards) : one(e.source);
    const last = out.at(-1);
    if (
      last &&
      last.kind === e.kind &&
      last.at === e.at &&
      last.orderNumber === orderNumber &&
      (e.kind === "spend" || e.kind === "return")
    ) {
      last.cents += e.cents;
      continue;
    }
    out.push({ id: e.id, kind: e.kind as WalletEntryKind, cents: e.cents, note: e.note, at: e.at, orderNumber });
  }
  return out;
}

// ─── Picking ───────────────────────────────────────────────────────────────────────────────────
// How many units of a line go in the box. The database holds the same rule (private.pick_need) and
// refuses any count past it; this is for showing the pick list.

export interface PickLineState {
  qty: number;
  /** Units already short when the payment landed. */
  shortQty: number;
  shortfall?: { qty: number; choice?: ShortfallChoice | null; resolved: boolean; hasAlternative: boolean } | null;
}

/** The ordered item, or (alternative: true) the alternative the customer chose instead. */
export function pickNeed(line: PickLineState, alternative = false): number {
  const s = line.shortfall;
  if (alternative) return s && s.choice === "alternative" && s.hasAlternative ? s.qty : 0;
  if (s) return Math.max(0, s.choice === "wait" && s.resolved ? line.qty : line.qty - s.qty);
  return Math.max(0, line.qty - line.shortQty);
}

/** "3" for the ordered item on line 3, "alt:3" for its alternative. The admin's and the app's key. */
export function pickKey(position: number, alternative: boolean): string {
  return alternative ? `alt:${position}` : String(position);
}
