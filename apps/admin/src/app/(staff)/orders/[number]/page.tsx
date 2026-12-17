import { suggestedBoxes, type ParcelLine } from "@alert/core/courier";
import { pickKey } from "@alert/core/orders";
import { deliveryAmountText, deliveryLines, formatKg, orderDeliveryParts } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { vatIncludedCents } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import { currentShipment, SHIPMENT_SELECT } from "@alert/db/shipment";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cn } from "@/lib/cn";
import { STAFF_STATUS, nextStep, toneClass } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { LiveOrders } from "../live-orders";
import { Counter } from "../../collect/counter";
import { BeingPicked } from "./being-picked";
import { Boxes } from "./boxes";
import { Courier } from "./courier";
import { CancelUnpaid, NextStep } from "./order-actions";
import { PackingProvider, PackList, type PackLine, type Shortfall } from "./packing";

export const metadata: Metadata = { title: "Order" };

const EVENT_LABEL: Record<string, string> = {
  created: "Order placed",
  payment_failed: "Payment declined",
  paid: "Paid",
  shortfall: "Missing items",
  refund_due: "Refund due",
  amount_mismatch: "Payment amount didn't match",
  status: "Moved on",
  expired: "Payment window closed",
  cancelled: "Cancelled",
};

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-card border border-line bg-surface p-6", className)}>
      <h2 className="eyebrow flex items-center gap-2.5 text-muted">
        <span aria-hidden="true" className="h-px w-6 bg-current" />
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

type ShortfallRow = {
  id: number;
  qty: number;
  choice: string | null;
  chosen_by: string | null;
  decide_by: string;
  refund_cents: number;
  credit_cents: number;
  credit_kept: number;
  failed_name: string | null;
  resolved_at: string | null;
  order_shortfall_options: { rank: number; variant_id: string; name: string; unit_cents: number }[] | null;
  alternative_name: string | null;
  alternative_image: string | null;
  alternative: { sku: string; barcode: string | null } | null;
};

function toShortfall(f: ShortfallRow | undefined, origin: string): Shortfall | null {
  if (!f) return null;
  return {
    id: f.id,
    qty: f.qty,
    choice: f.choice as Shortfall["choice"],
    chosenBy: f.chosen_by as Shortfall["chosenBy"],
    decideBy: f.decide_by,
    refundCents: f.refund_cents,
    creditCents: f.credit_cents,
    creditKeptCents: f.credit_kept,
    failedName: f.failed_name,
    resolved: f.resolved_at !== null,
    options: [...(f.order_shortfall_options ?? [])]
      .sort((a, b) => a.rank - b.rank)
      .map((o) => ({ variantId: o.variant_id, name: o.name, unitCents: o.unit_cents })),
    alternative: f.alternative_name
      ? {
          name: f.alternative_name,
          image: f.alternative_image ? `${origin}${f.alternative_image}` : null,
          sku: f.alternative?.sku ?? null,
          barcode: f.alternative?.barcode ?? null,
        }
      : null,
  };
}

export default async function OrderPage({ params }: { params: Promise<{ number: string }> }) {
  await requireStaff(["order_handler"]);
  const { number } = await params;
  if (!/^AS-\d{6,9}$/.test(number)) notFound();

  const db = await staffDb();
  // A passed 24-hour deadline becomes a refund before the page shows anything.
  const { data: settleTarget } = await db.from("orders").select("id").eq("number", number).maybeSingle();
  if (settleTarget) await db.rpc("order_settle_shortfalls", { p_order: settleTarget.id });
  const { data: order } = await db
    .from("orders")
    .select(
      "id, number, status, fulfilment, channel, payment_method, contact, address, subtotal_cents, delivery_cents, delivery_heavy_cents, delivery_remote_cents, shipping_kg, total_cents, wallet_cents, created_at, paid_at, payment_expires_at, order_lines(position, variant_id, sku, name, option_label, qty, unit_price_cents, line_total_cents, short_qty, variants(barcode, image, swatch, products(slug, image, gallery, brand, description, specs, weight_grams, dimensions_mm))), order_events(id, at, kind, status, note, actor), payments(provider, provider_ref, amount_cents, outcome, received_at), order_claims(claimed_at, staff(display_name))",
    )
    .eq("number", number)
    .is("order_claims.released_at", null)
    .maybeSingle();
  if (!order) notFound();

  const actorIds = [...new Set(order.order_events.map((e) => e.actor).filter((a): a is string => Boolean(a)))];
  const { data: people } = actorIds.length ? await db.from("staff").select("user_id, display_name").in("user_id", actorIds) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));

  const contact = (order.contact ?? {}) as { name?: string; phone?: string; email?: string };
  const address = order.address as { street?: string; suburb?: string; city?: string; province?: string; postalCode?: string } | null;
  const status = STAFF_STATUS[order.status];
  const next = nextStep(order.fulfilment, order.status);
  const { data: shipmentRows } = order.fulfilment === "courier" ? await db.from("shipments").select(SHIPMENT_SELECT).eq("order_id", order.id) : { data: [] };
  const shipment = currentShipment(shipmentRows ?? []);
  const { data: settings } = order.fulfilment === "courier" ? await db.from("shop_settings").select("courier_from_location_id").maybeSingle() : { data: null };
  // The boxes as packed, and what the courier charges against what the customer paid (staff only).
  const [{ data: boxRows }, { data: cost }] =
    order.fulfilment === "courier"
      ? await Promise.all([
          db.from("order_parcels").select("length_cm, width_cm, height_cm, weight_grams").eq("order_id", order.id).order("position"),
          db.from("delivery_costs").select("quote_cents, quote_service, regional, booked_cents, booked_kg").eq("order_id", order.id).maybeSingle(),
        ])
      : [{ data: [] }, { data: null }];
  const boxes = (boxRows ?? []).map((b) => ({ lengthCm: b.length_cm, widthCm: b.width_cm, heightCm: b.height_cm, weightGrams: b.weight_grams }));
  // Once a courier has the parcel, its tracking moves the order on; the manual step steps aside.
  const courierLive = shipment !== null && shipment.status !== "failed" && shipment.status !== "cancelled";
  const showCourier = order.fulfilment === "courier" && (["packed", "shipped", "out_for_delivery", "delivered"].includes(order.status) || shipment !== null);
  const lines = [...order.order_lines].sort((a, b) => a.position - b.position);
  const events = [...order.order_events].sort((a, b) => a.id - b.id);
  const short = lines.filter((l) => l.short_qty > 0);
  const packingNow = next?.to === "packed";
  // Courier boxes are weighed while packing, and can be corrected until the courier is booked.
  const showBoxes = order.fulfilment === "courier" && (packingNow || (order.status === "packed" && !courierLive));
  const deliveryParts = orderDeliveryParts({
    deliveryCents: order.delivery_cents,
    heavyCents: order.delivery_heavy_cents,
    remoteCents: order.delivery_remote_cents,
  });
  const courierCents = cost?.booked_cents ?? cost?.quote_cents ?? null;
  const claim = order.order_claims[0];
  const { data: shortfalls } = await db
    .from("order_shortfalls")
    .select(
      "id, position, qty, choice, chosen_by, decide_by, refund_cents, credit_cents, credit_kept, failed_name, resolved_at, alternative_name, alternative_image, alternative:variants!order_shortfalls_alternative_variant_id_fkey(sku, barcode), order_shortfall_options(rank, variant_id, name, unit_cents)",
    )
    .eq("order_id", order.id);
  const shortfallBy = new Map((shortfalls ?? []).map((f) => [f.position, f as ShortfallRow]));

  // Shelves are staff-only stock data: order handlers may not see them, and then the list keeps its order.
  const { data: shelves } = packingNow
    ? await db
        .from("variant_admin")
        .select("variant_id, bin_location")
        .in(
          "variant_id",
          lines.map((l) => l.variant_id),
        )
    : { data: [] };
  // The pick counts, which a phone scanning the shelf also writes.
  const { data: picks } = packingNow
    ? await db.from("order_picks").select("position, alternative, qty").eq("order_id", order.id)
    : { data: [] };
  const initialPicks = Object.fromEntries((picks ?? []).map((p) => [pickKey(p.position, p.alternative), p.qty]));
  const shelfBy = new Map((shelves ?? []).map((s) => [s.variant_id, s.bin_location]));
  // What's in the box, for the box sizes weighing starts from: the counted picks (the item ordered,
  // or the alternative chosen instead), or what was ordered when nothing has been counted.
  const counted = (picks ?? []).length > 0;
  const goods: ParcelLine[] = lines.flatMap((l) => {
    const product = l.variants?.products;
    const own = counted ? (initialPicks[pickKey(l.position, false)] ?? 0) : Math.max(0, l.qty - l.short_qty);
    const instead = counted ? (initialPicks[pickKey(l.position, true)] ?? 0) : 0;
    return [
      ...(own > 0
        ? [{ qty: own, name: l.name, weightGrams: product?.weight_grams ?? null, dimensionsMm: (product?.dimensions_mm ?? null) as ParcelLine["dimensionsMm"] }]
        : []),
      ...(instead > 0 ? [{ qty: instead, name: "Alternative", weightGrams: null, dimensionsMm: null }] : []),
    ];
  });
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  const packLines: PackLine[] = lines
    .map((l) => {
      const product = l.variants?.products;
      const image = l.variants?.image ?? product?.image ?? null;
      const dims = product?.dimensions_mm as { l?: number; w?: number; h?: number } | null | undefined;
      // Every picture of what to pick: this option's own photo first, then the product's.
      const images = [...new Set([l.variants?.image, product?.image, ...(Array.isArray(product?.gallery) ? product.gallery : [])])]
        .filter((p): p is string => typeof p === "string" && p.startsWith("/"))
        .map((p) => `${origin}${p}`);
      return {
        key: String(l.position),
        name: l.name,
        option: l.option_label,
        sku: l.sku,
        barcode: l.variants?.barcode ?? null,
        image: image ? `${origin}${image}` : null,
        shelf: shelfBy.get(l.variant_id) ?? null,
        qty: l.qty,
        position: l.position,
        paymentShort: l.short_qty,
        shortfall: toShortfall(shortfallBy.get(l.position), origin),
        lineTotalCents: l.line_total_cents,
        unitCents: l.unit_price_cents,
        info: {
          brand: product?.brand ?? null,
          description: product?.description ?? null,
          images,
          swatch: l.variants?.swatch ?? null,
          specs: Array.isArray(product?.specs)
            ? (product.specs as unknown[])
                .filter((s): s is { label: string; value: string } => typeof s === "object" && s !== null && "label" in s && "value" in s)
                .map((s) => ({ label: String(s.label), value: String(s.value) }))
            : [],
          weightGrams: product?.weight_grams ?? null,
          dimensions: dims?.l && dims.w && dims.h ? `${dims.l} × ${dims.w} × ${dims.h} mm` : null,
          storeUrl: product?.slug ? `${origin}/product/${product.slug}` : null,
        },
      };
    })
    .sort((a, b) => (a.shelf && b.shelf ? a.shelf.localeCompare(b.shelf, "en", { numeric: true }) : a.shelf ? -1 : b.shelf ? 1 : 0));

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-12">
      <LiveOrders />
      <Link href="/orders" className="text-[14px] font-semibold text-muted hover:text-ink">
        ← All orders
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className={cn("eyebrow flex items-center gap-2.5", toneClass[status.tone])}>
            <span aria-hidden="true" className="h-px w-6 bg-current" />
            {status.label}
          </p>
          <h1 className="type-display mt-2 text-[2.75rem] font-extrabold leading-none tabular-nums">{order.number}</h1>
          <p className="mt-2 text-[14px] text-muted">
            Placed {formatDateTimeSA(order.created_at)} on the {order.channel === "app" ? "app" : "website"} ·{" "}
            {order.fulfilment === "collect" ? "Collect in store" : "Courier delivery"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-muted">Total</p>
          <p className="text-[2rem] font-bold tabular-nums">{formatRand(order.total_cents)}</p>
        </div>
      </div>

      {short.length > 0 ? (
        <div role="alert" className="mt-6 rounded-2xl border border-warning/40 bg-surface p-4 text-[14px]">
          <p className="font-semibold text-warning">Paid for, but short on stock</p>
          <p className="mt-1 text-ink-soft">
            {short.map((l) => `${l.short_qty} × ${l.name}`).join(", ")}. Report it from the pick list, and the customer chooses an
            alternative, waiting for stock, or a refund.
          </p>
        </div>
      ) : null}

      {packingNow && claim ? (
        <BeingPicked orderId={order.id} name={claim.staff?.display_name ?? "Someone"} since={formatDateTimeSA(claim.claimed_at)} />
      ) : null}

      <PackingProvider orderId={order.id} lines={packLines} active={packingNow} initialPicks={initialPicks}>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-6">
            <Section title={packingNow ? "Pick list" : "Items"}>
              {packingNow ? (
                <PackList lines={packLines} />
              ) : (
                <ul className="divide-y divide-line">
                  {lines.map((l) => (
                    <li key={l.position} className="flex items-start justify-between gap-4 py-3">
                      <span className="min-w-0">
                        <span className="block font-semibold">
                          <span className="tabular-nums">{l.qty} ×</span> {l.name}
                        </span>
                        <span className="block text-[13px] text-muted">
                          {l.sku}
                          {l.option_label ? ` · ${l.option_label}` : ""}
                          {l.short_qty > 0 ? <span className="font-semibold text-warning"> · {l.short_qty} short</span> : null}
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block font-semibold">{formatRand(l.line_total_cents)}</span>
                        <span className="block text-[12px] text-muted">{formatRand(l.unit_price_cents)} each</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[14px]">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tabular-nums">{formatRand(order.subtotal_cents)}</dd>
                </div>
                {order.fulfilment === "collect" ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">Collection</dt>
                    <dd>Free</dd>
                  </div>
                ) : (
                  deliveryLines(deliveryParts).map((line) => (
                    <div key={line.key} className="flex justify-between">
                      <dt className="text-muted">{line.label}</dt>
                      <dd className="tabular-nums">{deliveryAmountText(line.cents)}</dd>
                    </div>
                  ))
                )}
                <div className="flex justify-between font-semibold">
                  <dt>Total, VAT included</dt>
                  <dd className="tabular-nums">{formatRand(order.total_cents)}</dd>
                </div>
                {order.wallet_cents > 0 ? (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-muted">Paid from the customer&rsquo;s wallet</dt>
                      <dd className="tabular-nums">{formatRand(order.wallet_cents)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Paid through PayFast</dt>
                      <dd className="tabular-nums">{formatRand(order.total_cents - order.wallet_cents)}</dd>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between text-[12px] text-muted">
                  <dt>VAT</dt>
                  <dd className="tabular-nums">{formatRand(vatIncludedCents(order.total_cents))}</dd>
                </div>
              </dl>
              {order.fulfilment === "courier" ? (
                <div className="mt-4 border-t border-line pt-3 text-[13px]">
                  <p className="font-semibold">What this delivery costs the store</p>
                  <dl className="mt-2 space-y-1.5">
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted">Customer paid for delivery</dt>
                      <dd className="tabular-nums">{formatRand(order.delivery_cents)}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted">Courier quoted at checkout</dt>
                      <dd className="text-right tabular-nums">
                        {cost?.quote_cents != null ? formatRand(cost.quote_cents) : "No quote"}
                        {cost?.quote_service ? <span className="block text-[12px] text-muted">{cost.quote_service}</span> : null}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted">Courier charged when booked</dt>
                      <dd className="text-right tabular-nums">
                        {cost?.booked_cents != null ? formatRand(cost.booked_cents) : "Not booked"}
                        {cost?.booked_kg != null ? <span className="block text-[12px] text-muted">at {formatKg(cost.booked_kg)}</span> : null}
                      </dd>
                    </div>
                    {courierCents !== null ? (
                      <div className="flex justify-between gap-4 font-semibold">
                        <dt>{order.delivery_cents >= courierCents ? "Covered, with to spare" : "The store pays the difference"}</dt>
                        <dd className={cn("tabular-nums", order.delivery_cents >= courierCents ? "text-success" : "text-error")}>
                          {formatRand(Math.abs(order.delivery_cents - courierCents))}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <p className="mt-2 text-[12px] text-muted">
                    {order.shipping_kg != null ? `Estimated at checkout to ship at ${formatKg(order.shipping_kg)}.` : ""}
                    {cost?.regional ? " An outlying address: the courier reaches it on its regional services." : ""}
                  </p>
                </div>
              ) : null}
            </Section>

            <Section title="History">
              <ol className="space-y-4">
                {events.map((e) => (
                  <li key={e.id} className="flex gap-4">
                    <span className="w-28 shrink-0 text-[13px] tabular-nums text-muted">{formatDateTimeSA(e.at)}</span>
                    <span className="min-w-0">
                      <span className="block font-semibold">
                        {e.kind === "status" && e.status ? STAFF_STATUS[e.status].label : (EVENT_LABEL[e.kind] ?? e.kind)}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {(e.actor && names.get(e.actor)) ?? (e.kind === "created" ? "Customer" : "System")}
                        {e.note ? ` · ${e.note}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          </div>

          <div className="space-y-6">
            {next?.to === "collected" ? (
              <Section title="Hand over" className="border-ink">
                <p className="mb-3 text-[14px] text-ink-soft">Scan the QR on the customer&rsquo;s order page, or type their 8-digit code.</p>
                <Counter only={order.number} />
              </Section>
            ) : null}
            {showCourier ? (
              <Section title="Courier" className="border-ink">
                <Courier
                  orderId={order.id}
                  number={order.number}
                  packed={order.status === "packed"}
                  shipment={shipment}
                  fromSet={Boolean(settings?.courier_from_location_id)}
                />
              </Section>
            ) : null}
            {showBoxes ? (
              <Section title="Boxes" className={packingNow && boxes.length === 0 ? "border-ink" : undefined}>
                <Boxes orderId={order.id} recorded={boxes} suggested={suggestedBoxes(goods)} editable={showBoxes} />
              </Section>
            ) : null}
            {next?.to === "collected" ? null : next && !courierLive ? (
              <Section title="Next step" className="border-ink">
                <NextStep
                  orderId={order.id}
                  current={order.status}
                  action={next.action}
                  needsBoxes={order.fulfilment === "courier" && next.to === "packed" && boxes.length === 0}
                />
              </Section>
            ) : order.status === "awaiting_payment" ? (
              <Section title="Unpaid">
                <p className="text-[14px] text-ink-soft">
                  Stock is held until {formatDateTimeSA(order.payment_expires_at)}, then released by itself. Cancel sooner if the customer
                  asks.
                </p>
                <div className="mt-4">
                  <CancelUnpaid orderId={order.id} />
                </div>
              </Section>
            ) : null}

            <Section title="Customer">
              <p className="font-semibold">{contact.name || "No name given"}</p>
              {contact.phone ? (
                <a href={`tel:${contact.phone}`} className="mt-1 block text-[14px] text-ink-soft underline-offset-4 hover:underline">
                  {contact.phone}
                </a>
              ) : null}
              {contact.email ? (
                <a href={`mailto:${contact.email}`} className="block text-[14px] text-ink-soft underline-offset-4 hover:underline">
                  {contact.email}
                </a>
              ) : null}
            </Section>

            <Section title={order.fulfilment === "collect" ? "Collection" : "Delivery address"}>
              {order.fulfilment === "collect" ? (
                <p className="text-[14px] text-ink-soft">Collects in store. Check the name against the order when they collect.</p>
              ) : address ? (
                <address className="text-[14px] not-italic leading-relaxed text-ink-soft">
                  {address.street}
                  <br />
                  {address.suburb}, {address.city}
                  <br />
                  {address.province}, {address.postalCode}
                </address>
              ) : (
                <p className="text-[14px] text-error">No address on this order.</p>
              )}
            </Section>

            <Section title="Payments">
              {order.payments.length === 0 ? (
                <p className="text-[14px] text-muted">No payment notifications yet.</p>
              ) : (
                <ul className="space-y-3">
                  {order.payments.map((p) => (
                    <li key={p.provider_ref} className="text-[14px]">
                      <span className={cn("font-semibold", p.outcome === "paid" ? "text-success" : "text-error")}>
                        {p.outcome === "paid" ? "Paid" : "Declined"} · {formatRand(p.amount_cents)}
                      </span>
                      <span className="block text-[12px] text-muted">
                        {p.provider === "mock" ? "Test gateway" : p.provider === "wallet" ? "Customer's wallet" : p.provider} ·{" "}
                        {formatDateTimeSA(p.received_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      </PackingProvider>
    </div>
  );
}
