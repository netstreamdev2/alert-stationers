import { formatRand } from "@alert/core/money";
import { formatDateTimeSA } from "@alert/core/time";
import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { FILTERS, STAFF_STATUS, toneClass, type DbOrderStatus, type FilterKey } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { LiveOrders } from "./live-orders";

export const metadata: Metadata = { title: "Orders" };

type Search = { status?: string; q?: string };

/** Everything staff need to work through orders: what to do first, search, and live updates. */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff(["order_handler"]);
  const params = await searchParams;
  const filter: FilterKey = params.status && params.status in FILTERS ? (params.status as FilterKey) : "todo";
  // Search accepts order numbers, names and emails; anything else is stripped before it reaches the query.
  const q = (params.q ?? "").replace(/[^\p{L}\p{N}@.\- ]/gu, "").trim().slice(0, 60);

  const db = await staffDb();
  let query = db
    .from("orders")
    .select("id, number, status, fulfilment, channel, contact, total_cents, created_at, order_lines(qty), order_claims(staff(display_name))")
    .is("order_claims.released_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  const statuses = FILTERS[filter].statuses as readonly DbOrderStatus[];
  if (statuses.length) query = query.in("status", statuses);
  if (q) query = query.or(`number.ilike.*${q}*,contact->>name.ilike.*${q}*,contact->>email.ilike.*${q}*`);
  const [{ data: orders }, { data: all }] = await Promise.all([query, db.from("orders").select("status").limit(5000)]);

  const counts = Object.fromEntries(
    (Object.keys(FILTERS) as FilterKey[]).map((key) => {
      const set = FILTERS[key].statuses as readonly string[];
      return [key, (all ?? []).filter((o) => set.length === 0 || set.includes(o.status)).length];
    }),
  ) as Record<FilterKey, number>;

  const href = (next: Partial<Search>) => {
    const sp = new URLSearchParams({ status: next.status ?? filter, ...(next.q ?? q ? { q: next.q ?? q } : {}) });
    return `/orders?${sp}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-12">
      <LiveOrders />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow flex items-center gap-2.5 text-pink">
            <span aria-hidden="true" className="h-px w-6 bg-current" />
            Orders
          </p>
          <h1 className="type-display mt-2 text-[2.5rem] font-extrabold leading-none">
            {counts.todo > 0 ? (
              <>
                {counts.todo} to <span className="type-accent text-pink">work on.</span>
              </>
            ) : (
              <>
                All caught <span className="type-accent text-pink">up.</span>
              </>
            )}
          </h1>
        </div>
        <form action="/orders" className="flex w-full max-w-sm gap-2">
          <input type="hidden" name="status" value={filter} />
          <label htmlFor="order-search" className="sr-only">
            Search orders
          </label>
          <input
            id="order-search"
            name="q"
            defaultValue={q}
            placeholder="Order number, name or email"
            className="h-11 flex-1 rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          />
          <button className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">Search</button>
        </form>
      </div>

      <nav aria-label="Order status" className="mt-8 flex flex-wrap gap-1 border-b border-line">
        {(Object.keys(FILTERS) as FilterKey[]).map((key) => (
          <Link
            key={key}
            href={href({ status: key })}
            aria-current={key === filter ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-3 text-[14px] font-semibold transition-colors",
              key === filter ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {FILTERS[key].label} <span className="tabular-nums text-muted">{counts[key]}</span>
          </Link>
        ))}
      </nav>

      {(orders ?? []).length === 0 ? (
        <div className="mt-10 rounded-card border border-dashed border-line-strong p-10 text-center">
          <p className="type-display text-2xl font-extrabold">{q ? "No orders match that search." : "Nothing here right now."}</p>
          <p className="mt-2 text-[14px] text-muted">New orders appear on this page by themselves.</p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {(orders ?? []).map((order) => {
            const contact = (order.contact ?? {}) as { name?: string; email?: string };
            const status = STAFF_STATUS[order.status];
            const items = order.order_lines.reduce((n, l) => n + l.qty, 0);
            const picker = order.order_claims[0]?.staff?.display_name;
            return (
              <li key={order.id}>
                <Link
                  href={`/orders/${order.number}`}
                  className="grid grid-cols-1 gap-1 py-4 transition-colors hover:bg-ink/[0.03] sm:grid-cols-[8rem_minmax(0,1fr)_6rem_7rem_12rem] sm:items-center sm:gap-4 sm:px-3"
                >
                  <span>
                    <span className="block font-bold tabular-nums">{order.number}</span>
                    <span className="block text-[12px] text-muted">{formatDateTimeSA(order.created_at)}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{contact.name || "No name given"}</span>
                    <span className="block truncate text-[13px] text-muted">{contact.email}</span>
                  </span>
                  <span className="text-[13px] text-muted">
                    {items} {items === 1 ? "item" : "items"}
                    <span className="block">{order.fulfilment === "collect" ? "Collect" : "Courier"} · {order.channel === "app" ? "App" : "Web"}</span>
                  </span>
                  <span className="font-semibold tabular-nums sm:text-right">{formatRand(order.total_cents)}</span>
                  <span className="min-w-0 sm:text-right">
                    <span className={cn("eyebrow flex items-center gap-2 sm:justify-end", toneClass[status.tone])}>
                      <span aria-hidden="true" className="h-px w-4 bg-current" />
                      {status.label}
                    </span>
                    {picker ? <span className="mt-1 block truncate text-[13px] font-semibold text-pink">{picker} is picking</span> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
