import { formatRand } from "@alert/core/money";
import { formatDateTimeSA, formatShortDateSA } from "@alert/core/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Field, Page, Section, Status, Textarea } from "@/components/form";
import { STAFF_STATUS, toneClass } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { blockCustomer, unblockCustomer } from "../actions";
import { ContactReveal } from "./contact-reveal";

export const metadata = { title: "Customer" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One customer: their buying in figures, their orders, what they buy most, contact on request, and blocking. */
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff([]);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = await staffDb();
  const [{ data: c }, { data: orders }] = await Promise.all([
    db.rpc("admin_customers", { p_user: id, p_limit: 1 }).maybeSingle(),
    db
      .from("orders")
      .select("id, number, status, total_cents, created_at, paid_at, channel, order_lines(product_slug, name, qty, line_total_cents)")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (!c) notFound();

  const paid = (orders ?? []).filter((o) => o.paid_at);
  const products = new Map<string, { name: string; units: number; cents: number; orders: number }>();
  let units = 0;
  for (const o of paid) {
    for (const l of o.order_lines) {
      const p = products.get(l.product_slug) ?? { name: l.name, units: 0, cents: 0, orders: 0 };
      p.units += l.qty;
      p.cents += l.line_total_cents;
      p.orders += 1;
      products.set(l.product_slug, p);
      units += l.qty;
    }
  }
  const top = [...products.values()].sort((a, b) => b.units - a.units).slice(0, 8);
  const appOrders = paid.filter((o) => o.channel === "app").length;

  return (
    <Page wide>
      <Link href="/customers" className="text-[13px] font-semibold text-muted hover:text-ink">
        ← Customers
      </Link>
      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-bold text-pink">Customer</p>
          <h1 className="type-display mt-1 text-[2rem] font-extrabold leading-tight tabular-nums">{c.handle}</h1>
          <p className="mt-1 text-[14px] text-muted">
            {c.email_masked} · joined {formatShortDateSA(c.joined_at)}
            {c.last_sign_in_at ? ` · last signed in ${formatDateTimeSA(c.last_sign_in_at)}` : ""}
          </p>
        </div>
        <div className="flex gap-4">
          {c.blocked_at ? <Status tone="bad">Blocked</Status> : null}
          {c.marketing_consent ? <Status tone="muted">Marketing yes</Status> : <Status tone="muted">No marketing</Status>}
        </div>
      </header>

      <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Spent" value={formatRand(Number(c.spent_cents))} />
        <Kpi label="Paid orders" value={String(Number(c.paid_orders))} note={Number(c.orders) > Number(c.paid_orders) ? `${Number(c.orders) - Number(c.paid_orders)} unpaid or closed` : undefined} />
        <Kpi label="Average order" value={Number(c.paid_orders) ? formatRand(Number(c.avg_order_cents)) : "–"} />
        <Kpi label="Items bought" value={units.toLocaleString("en-ZA")} />
        <Kpi label="First bought" value={c.first_paid_at ? formatShortDateSA(c.first_paid_at) : "–"} />
        <Kpi label="Buys in the app" value={paid.length ? `${Math.round((appOrders / paid.length) * 100)}%` : "–"} />
      </dl>

      <div className="grid grid-cols-1 gap-x-12 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="mt-8">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">Orders</h2>
          {!orders?.length ? (
            <p className="mt-4 text-[14px] text-muted">No orders yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/orders/${o.number}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-1 py-3 hover:bg-ink/[0.03] sm:grid-cols-[8rem_minmax(0,1fr)_7rem_auto]"
                  >
                    <span className="font-bold tabular-nums">{o.number}</span>
                    <span className="text-[13px] text-muted max-sm:order-3">
                      {formatShortDateSA(o.created_at)} · {o.order_lines.reduce((n, l) => n + l.qty, 0)} items · {o.channel === "app" ? "App" : "Web"}
                    </span>
                    <span className={`text-[12px] font-bold uppercase tracking-[0.06em] max-sm:order-4 max-sm:text-right ${toneClass[STAFF_STATUS[o.status].tone]}`}>
                      {STAFF_STATUS[o.status].label}
                    </span>
                    <span className="text-right font-semibold tabular-nums">{formatRand(o.total_cents)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="mt-8">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">Buys most</h2>
          {top.length === 0 ? (
            <p className="mt-4 text-[14px] text-muted">Nothing bought yet.</p>
          ) : (
            <ol className="mt-4 divide-y divide-line border-y border-line">
              {top.map((p) => (
                <li key={p.name} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="min-w-0 truncate text-[14px] font-semibold">{p.name}</span>
                  <span className="shrink-0 text-right text-[13px] tabular-nums text-muted">
                    <span className="font-bold text-ink">{p.units}</span> in {p.orders} {p.orders === 1 ? "order" : "orders"} · {formatRand(p.cents)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <div className="mt-10">
        <Section title="Contact details" description="Hidden by default to protect their privacy.">
          <ContactReveal userId={id} />
        </Section>
        <Section
          title={c.blocked_at ? "Blocked" : "Block this account"}
          description="Right of admission reserved. A blocked account can still sign in and see its orders, but can't fill a bag or place an order."
        >
          {c.blocked_at ? (
            <>
              <p className="text-[14px]">
                Blocked on {formatDateTimeSA(c.blocked_at)}: <span className="font-semibold">{c.block_reason}</span>
              </p>
              <ActionForm action={unblockCustomer} submitLabel="Unblock" pendingLabel="Unblocking…" variant="outline" footerClassName="mt-3">
                <input type="hidden" name="user_id" value={id} />
              </ActionForm>
            </>
          ) : (
            <ActionForm action={blockCustomer} submitLabel="Block account" pendingLabel="Blocking…" variant="danger">
              <input type="hidden" name="user_id" value={id} />
              <Field label="Reason" hint="For the record: kept in the audit log, never shown to the customer.">
                <Textarea name="reason" rows={2} minLength={3} maxLength={300} required />
              </Field>
            </ActionForm>
          )}
        </Section>
      </div>
    </Page>
  );
}

function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-[1.4rem] font-extrabold leading-none tabular-nums">{value}</dd>
      {note ? <dd className="mt-1 text-[12px] text-muted">{note}</dd> : null}
    </div>
  );
}
