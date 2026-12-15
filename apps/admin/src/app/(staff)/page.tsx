import { formatRand } from "@alert/core/money";
import { formatShortDateSA } from "@alert/core/time";
import Link from "next/link";
import { Page, Status } from "@/components/form";
import { can } from "@/lib/admin";
import { cn } from "@/lib/cn";
import { lowStock, salesFigures, type Sales } from "@/lib/dashboard";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export const metadata = { title: "Overview" };

function nowMs(): number {
  return Date.now();
}

/** What needs doing first, how the shop is selling, and what's running low: each part for the roles that can see it. */
export default async function OverviewPage() {
  const staff = await requireStaff();
  const now = nowMs();
  const [sales, low, customers] = await Promise.all([
    salesFigures(staff.role, now),
    lowStock(staff.role),
    staff.role === "owner" ? staffDb().then((db) => db.rpc("admin_customer_kpis").maybeSingle()) : null,
  ]);
  const kpis = customers?.data ?? null;

  return (
    <Page wide>
      <p className="text-[13px] font-bold text-pink">Overview</p>
      <h1 className="type-display mt-1 text-[2.25rem] font-extrabold leading-tight">
        Hello, <span className="type-accent text-pink">{staff.displayName.split(" ")[0]}.</span>
      </h1>

      {sales ? <ToDo sales={sales} lowCount={low?.length ?? null} /> : null}
      {sales ? <SalesBlock sales={sales} /> : null}

      <div className="mt-2 grid grid-cols-1 gap-x-12 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {sales ? <BestSellers sales={sales} /> : null}
        {low ? <LowStockBlock low={low} /> : null}
      </div>

      {kpis ? (
        <Block title="Customers" link={{ href: "/customers", label: "All customers" }}>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
            <Figure label="Signed up" value={Number(kpis.customers).toLocaleString("en-ZA")} />
            <Figure label="Bought at least once" value={Number(kpis.buyers).toLocaleString("en-ZA")} />
            <Figure label="Came back to buy again" value={Number(kpis.repeat_buyers).toLocaleString("en-ZA")} />
            <Figure label="New this month" value={Number(kpis.new_this_month).toLocaleString("en-ZA")} />
            <Figure label="Said yes to marketing" value={Number(kpis.marketing).toLocaleString("en-ZA")} />
            <Figure label="Blocked" value={Number(kpis.blocked).toLocaleString("en-ZA")} />
          </dl>
        </Block>
      ) : null}

      {can(staff.role, ["content_editor"]) ? (
        <Block title="Content">
          <Link href="/content/home" className="group flex items-baseline justify-between gap-4 border-b border-line py-3 hover:text-pink">
            <span className="text-[15px] font-bold">Home page</span>
            <span className="text-[13px] text-muted group-hover:text-pink">Arrange sections, edit words, add banners, publish →</span>
          </Link>
        </Block>
      ) : null}
    </Page>
  );
}

function Block({ title, link, children }: { title: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="mt-10 border-t border-line pt-6">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">{title}</h2>
        {link ? (
          <Link href={link.href} className="text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
            {link.label} →
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-[1.6rem] font-extrabold leading-none tabular-nums">{value}</dd>
      {note ? <dd className="mt-1.5 text-[12px] text-muted">{note}</dd> : null}
    </div>
  );
}

function ToDo({ sales, lowCount }: { sales: Sales; lowCount: number | null }) {
  const items = [
    { n: sales.toDo, label: sales.toDo === 1 ? "order to work on" : "orders to work on", href: "/orders", tone: "pink" as const },
    { n: sales.refundsDue, label: sales.refundsDue === 1 ? "refund due (30 days)" : "refunds due (30 days)", href: "/payments?show=refunds", tone: "bad" as const },
    { n: sales.failedNotifications, label: "refused payment notices (7 days)", href: "/payments?show=refused", tone: "warn" as const },
    { n: sales.awaitingPayment, label: "waiting for payment", href: "/orders?status=unpaid", tone: "muted" as const },
    ...(lowCount !== null ? [{ n: lowCount, label: lowCount === 1 ? "item at its reorder point" : "items at their reorder point", href: "/stock?show=low", tone: "warn" as const }] : []),
  ];
  return (
    <ul className="mt-8 grid grid-cols-1 border-y border-line sm:grid-cols-2 lg:grid-cols-5">
      {items.map((item) => (
        <li key={item.href} className="border-line max-sm:border-b max-sm:last:border-b-0 sm:[&:not(:last-child)]:border-r">
          <Link href={item.href} className="block px-1 py-4 transition-colors hover:bg-ink/[0.03] sm:px-4">
            <span className={cn("block text-[1.75rem] font-extrabold leading-none tabular-nums", item.n === 0 && "text-muted")}>{item.n}</span>
            <span className="mt-1.5 block text-[13px]">
              {item.n > 0 ? <Status tone={item.tone}>{item.label}</Status> : <span className="text-muted">{item.label}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SalesBlock({ sales }: { sales: Sales }) {
  const change = sales.prevMonthCents > 0 ? Math.round(((sales.monthCents - sales.prevMonthCents) / sales.prevMonthCents) * 100) : null;
  const max = Math.max(1, ...sales.daily.map((d) => d.cents));
  return (
    <Block title="Sales" link={{ href: "/orders?status=all", label: "All orders" }}>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-end">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6">
          <Figure label="Today" value={formatRand(sales.todayCents)} note={`${sales.todayOrders} paid ${sales.todayOrders === 1 ? "order" : "orders"}`} />
          <Figure
            label="Last 30 days"
            value={formatRand(sales.monthCents)}
            note={
              change === null ? (
                "Nothing to compare with yet"
              ) : (
                <span>
                  <span className={cn("font-bold", change >= 0 ? "text-success" : "text-error")}>
                    {change >= 0 ? "Up" : "Down"} {Math.abs(change)}%
                  </span>{" "}
                  on the 30 days before
                </span>
              )
            }
          />
          <Figure label="Paid orders, 30 days" value={sales.monthOrders.toLocaleString("en-ZA")} note={`${Math.round(sales.appShare * 100)}% in the app`} />
          <Figure label="Average order" value={formatRand(sales.avgOrderCents)} />
        </dl>
        <figure>
          <div className="flex h-36 items-end gap-[2px] border-b border-line" aria-hidden="true">
            {sales.daily.map((d) => (
              <div key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end" title={`${formatShortDateSA(`${d.day}T12:00:00Z`)}: ${formatRand(d.cents)}`}>
                <div
                  className="w-full rounded-t-[3px] bg-chart transition-opacity group-hover:opacity-70"
                  style={{ height: d.cents > 0 ? `${Math.max(3, (d.cents / max) * 100)}%` : "0%" }}
                />
              </div>
            ))}
          </div>
          <figcaption className="mt-2 flex justify-between text-[12px] text-muted">
            <span>{formatShortDateSA(`${sales.daily[0]!.day}T12:00:00Z`)}</span>
            <span>Paid sales per day · hover a day for its total</span>
            <span>Today</span>
          </figcaption>
          <table className="sr-only">
            <caption>Paid sales per day, last 30 days</caption>
            <tbody>
              {sales.daily.map((d) => (
                <tr key={d.day}>
                  <th scope="row">{formatShortDateSA(`${d.day}T12:00:00Z`)}</th>
                  <td>{formatRand(d.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      </div>
      {sales.capped ? <p className="mt-4 text-[13px] text-warning">These figures cover the latest 5,000 paid orders only.</p> : null}
    </Block>
  );
}

function BestSellers({ sales }: { sales: Sales }) {
  const top = sales.best[0]?.units ?? 1;
  return (
    <Block title="Best sellers · 30 days" link={{ href: "/products", label: "Products" }}>
      {sales.best.length === 0 ? (
        <p className="text-[14px] text-muted">Nothing sold in the last 30 days yet.</p>
      ) : (
        <ol className="divide-y divide-line border-y border-line">
          {sales.best.map((s, i) => (
            <li key={s.slug} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2.5">
              <span className="text-[13px] font-bold tabular-nums text-muted">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{s.name}</span>
                <span className="mt-1 block h-1.5 rounded-full bg-line" aria-hidden="true">
                  <span className="block h-full rounded-full bg-chart" style={{ width: `${(s.units / top) * 100}%` }} />
                </span>
              </span>
              <span className="text-right text-[13px] tabular-nums">
                <span className="block font-bold">{s.units.toLocaleString("en-ZA")} sold</span>
                <span className="block text-muted">{formatRand(s.revenueCents)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Block>
  );
}

function LowStockBlock({ low }: { low: NonNullable<Awaited<ReturnType<typeof lowStock>>> }) {
  return (
    <Block title="Running low" link={{ href: "/stock?show=low", label: "Stock" }}>
      {low.length === 0 ? (
        <p className="text-[14px] text-muted">Everything is above its reorder point.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {low.slice(0, 10).map((v) => (
            <li key={v.variantId}>
              <Link href={`/stock/${v.variantId}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2.5 hover:text-pink">
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold">{v.name}</span>
                  <span className="block text-[12px] text-muted">
                    {v.sku} · reorder at {v.reorderPoint}
                    {v.reorderQty ? `, order ${v.reorderQty}` : ""}
                  </span>
                </span>
                <span className={cn("text-[15px] font-extrabold tabular-nums", v.onHand <= 0 ? "text-error" : "text-warning")}>
                  {v.onHand <= 0 ? "Out" : `${v.onHand} left`}
                </span>
              </Link>
            </li>
          ))}
          {low.length > 10 ? <li className="py-2.5 text-[13px] text-muted">and {low.length - 10} more</li> : null}
        </ul>
      )}
    </Block>
  );
}
