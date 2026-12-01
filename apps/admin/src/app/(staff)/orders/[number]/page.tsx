import { formatRand } from "@alert/core/money";
import { vatIncludedCents } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cn } from "@/lib/cn";
import { STAFF_STATUS, nextStep, toneClass } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { LiveOrders } from "../live-orders";
import { CancelUnpaid, NextStep } from "./order-actions";

export const metadata: Metadata = { title: "Order" };

const EVENT_LABEL: Record<string, string> = {
  created: "Order placed",
  payment_failed: "Payment declined",
  paid: "Paid",
  shortfall: "Short on stock at payment",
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

export default async function OrderPage({ params }: { params: Promise<{ number: string }> }) {
  await requireStaff(["order_handler"]);
  const { number } = await params;
  if (!/^AS-\d{6,9}$/.test(number)) notFound();

  const db = await staffDb();
  const { data: order } = await db
    .from("orders")
    .select(
      "id, number, status, fulfilment, channel, payment_method, contact, address, subtotal_cents, delivery_cents, total_cents, created_at, paid_at, payment_expires_at, order_lines(position, sku, name, option_label, qty, unit_price_cents, line_total_cents, short_qty), order_events(id, at, kind, status, note, actor), payments(provider, provider_ref, amount_cents, outcome, received_at)",
    )
    .eq("number", number)
    .maybeSingle();
  if (!order) notFound();

  const actorIds = [...new Set(order.order_events.map((e) => e.actor).filter((a): a is string => Boolean(a)))];
  const { data: people } = actorIds.length ? await db.from("staff").select("user_id, display_name").in("user_id", actorIds) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));

  const contact = (order.contact ?? {}) as { name?: string; phone?: string; email?: string };
  const address = order.address as { street?: string; suburb?: string; city?: string; province?: string; postalCode?: string } | null;
  const status = STAFF_STATUS[order.status];
  const next = nextStep(order.fulfilment, order.status);
  const lines = [...order.order_lines].sort((a, b) => a.position - b.position);
  const events = [...order.order_events].sort((a, b) => a.id - b.id);
  const short = lines.filter((l) => l.short_qty > 0);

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
            {short.map((l) => `${l.short_qty} × ${l.name}`).join(", ")}. The shortfall flow (alternative, wait or refund) comes next; until then,
            contact the customer before packing.
          </p>
        </div>
      ) : null}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Section title="Items">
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
            <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[14px]">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd className="tabular-nums">{formatRand(order.subtotal_cents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{order.fulfilment === "collect" ? "Collection" : "Delivery"}</dt>
                <dd className="tabular-nums">{order.delivery_cents === 0 ? "Free" : formatRand(order.delivery_cents)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Total, VAT included</dt>
                <dd className="tabular-nums">{formatRand(order.total_cents)}</dd>
              </div>
              <div className="flex justify-between text-[12px] text-muted">
                <dt>VAT</dt>
                <dd className="tabular-nums">{formatRand(vatIncludedCents(order.total_cents))}</dd>
              </div>
            </dl>
          </Section>

          <Section title="History">
            <ol className="space-y-4">
              {events.map((e) => (
                <li key={e.id} className="flex gap-4">
                  <span className="w-28 shrink-0 text-[13px] tabular-nums text-muted">{formatDateTimeSA(e.at)}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      {e.kind === "status" && e.status ? STAFF_STATUS[e.status].label : EVENT_LABEL[e.kind] ?? e.kind}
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
          {next ? (
            <Section title="Next step" className="border-ink">
              <NextStep orderId={order.id} current={order.status} action={next.action} />
            </Section>
          ) : order.status === "awaiting_payment" ? (
            <Section title="Unpaid">
              <p className="text-[14px] text-ink-soft">
                Stock is held until {formatDateTimeSA(order.payment_expires_at)}, then released by itself. Cancel sooner if the customer asks.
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
                      {p.provider === "mock" ? "Test gateway" : p.provider} · {formatDateTimeSA(p.received_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
