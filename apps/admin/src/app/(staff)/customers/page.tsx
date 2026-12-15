import { formatRand } from "@alert/core/money";
import { formatShortDateSA } from "@alert/core/time";
import Link from "next/link";
import { Empty, Page, PageHeader, Status } from "@/components/form";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export const metadata = { title: "Customers" };

const FILTERS = {
  all: "Everyone",
  buyers: "Bought",
  repeat: "Bought again",
  no_orders: "Never ordered",
  lapsed: "Quiet 90+ days",
  marketing: "Marketing yes",
  blocked: "Blocked",
} as const;
const SORTS = { newest: "Newest first", spend: "Most spent", orders: "Most orders", recent: "Ordered recently" } as const;
const PER_PAGE = 50;

type Search = { q?: string; filter?: string; sort?: string; page?: string };

/**
 * Every signed-up shopper, with what they buy and spend, never who they are: rows show a short
 * handle and a masked email. Search still finds people by full email, name or mobile, inside the
 * database. Filtering, sorting and paging happen there too, so thousands of customers stay quick.
 */
export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff([]);
  const sp = await searchParams;
  const filter = (sp.filter && sp.filter in FILTERS ? sp.filter : "all") as keyof typeof FILTERS;
  const sort = (sp.sort && sp.sort in SORTS ? sp.sort : "newest") as keyof typeof SORTS;
  const q = (sp.q ?? "").replace(/[^\p{L}\p{N}@.+\- ]/gu, "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(1000, Number.parseInt(sp.page ?? "1", 10) || 1));

  const db = await staffDb();
  const [{ data: rows, error }, { data: kpis }] = await Promise.all([
    db.rpc("admin_customers", { p_query: q || undefined, p_filter: filter, p_sort: sort, p_limit: PER_PAGE, p_offset: (page - 1) * PER_PAGE }),
    db.rpc("admin_customer_kpis").maybeSingle(),
  ]);
  const total = Number(rows?.[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const href = (next: Partial<Search>) => {
    const p = new URLSearchParams();
    const merged = { q, filter, sort, page: "1", ...next };
    if (merged.q) p.set("q", merged.q);
    if (merged.filter !== "all") p.set("filter", merged.filter);
    if (merged.sort !== "newest") p.set("sort", merged.sort);
    if (merged.page !== "1") p.set("page", merged.page);
    const s = p.toString();
    return s ? `/customers?${s}` : "/customers";
  };

  return (
    <Page wide>
      <PageHeader
        eyebrow="Customers"
        title={kpis ? `${Number(kpis.customers).toLocaleString("en-ZA")} signed up` : "Customers"}
        description="What each customer buys and spends. Who they are stays hidden: open a customer to see their contact details, and that look is recorded."
      />

      {kpis ? (
        <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 border-y border-line py-5 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label="Bought at least once" value={Number(kpis.buyers).toLocaleString("en-ZA")} />
          <Kpi label="Bought again" value={Number(kpis.repeat_buyers).toLocaleString("en-ZA")} />
          <Kpi
            label="Of buyers came back"
            value={Number(kpis.buyers) ? `${Math.round((Number(kpis.repeat_buyers) / Number(kpis.buyers)) * 100)}%` : "–"}
          />
          <Kpi label="Spent, all time" value={formatRand(Number(kpis.spent_cents))} />
          <Kpi label="New this month" value={Number(kpis.new_this_month).toLocaleString("en-ZA")} />
          <Kpi label="Blocked" value={Number(kpis.blocked).toLocaleString("en-ZA")} />
        </dl>
      ) : null}

      <form action="/customers" className="mt-6 flex flex-wrap items-end gap-3">
        {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
        <label className="min-w-0 flex-1 basis-64">
          <span className="sr-only">Search customers</span>
          <input
            name="q"
            defaultValue={q}
            placeholder="Search by email, name or mobile"
            className="h-11 w-full rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          />
        </label>
        <label>
          <span className="sr-only">Sort</span>
          <select
            name="sort"
            defaultValue={sort}
            className="h-11 rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          >
            {Object.entries(SORTS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">Search</button>
      </form>

      <nav aria-label="Filter customers" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((key) => (
          <Link
            key={key}
            href={href({ filter: key })}
            aria-current={key === filter ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3.5 py-3 text-[14px] font-semibold transition-colors",
              key === filter ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {FILTERS[key]}
          </Link>
        ))}
      </nav>

      {error ? (
        <Empty title="Couldn't load customers.">Reload the page to try again.</Empty>
      ) : !rows?.length ? (
        <Empty title={q ? "No customers match that search." : "No customers here yet."}>
          {q || filter !== "all" ? <Link href="/customers" className="font-semibold text-ink underline underline-offset-4">Show everyone</Link> : null}
        </Empty>
      ) : (
        <>
          <div className="mt-2 hidden grid-cols-[7rem_minmax(0,1fr)_6rem_6rem_7rem_7rem_7rem_6rem] gap-4 px-3 py-2 text-[12px] font-semibold text-muted lg:grid">
            <span>Customer</span>
            <span>Email</span>
            <span>Joined</span>
            <span className="text-right">Orders</span>
            <span className="text-right">Spent</span>
            <span className="text-right">Avg order</span>
            <span>Last order</span>
            <span />
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((c) => (
              <li key={c.user_id}>
                <Link
                  href={`/customers/${c.user_id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-1 py-3 transition-colors hover:bg-ink/[0.03] lg:grid-cols-[7rem_minmax(0,1fr)_6rem_6rem_7rem_7rem_7rem_6rem] lg:items-center lg:px-3"
                >
                  <span className="font-bold tabular-nums">{c.handle}</span>
                  <span className="truncate text-[14px] text-muted max-lg:order-3">{c.email_masked}</span>
                  <span className="hidden text-[13px] text-muted lg:block">{formatShortDateSA(c.joined_at)}</span>
                  <span className="text-right text-[14px] tabular-nums max-lg:hidden">{Number(c.paid_orders)}</span>
                  <span className="text-right text-[14px] font-semibold tabular-nums">{formatRand(Number(c.spent_cents))}</span>
                  <span className="hidden text-right text-[14px] tabular-nums lg:block">
                    {Number(c.paid_orders) ? formatRand(Number(c.avg_order_cents)) : "–"}
                  </span>
                  <span className="text-[13px] text-muted max-lg:order-4 max-lg:text-right">
                    {c.last_order_at ? formatShortDateSA(c.last_order_at) : "Never"}
                    <span className="lg:hidden"> · {Number(c.paid_orders)} paid</span>
                  </span>
                  <span className="max-lg:col-span-2 max-lg:order-5 lg:text-right">
                    {c.blocked_at ? <Status tone="bad">Blocked</Status> : c.marketing_consent ? <Status tone="muted">Marketing</Status> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[14px]">
            <p className="text-muted">
              {((page - 1) * PER_PAGE + 1).toLocaleString("en-ZA")}–{Math.min(page * PER_PAGE, total).toLocaleString("en-ZA")} of{" "}
              {total.toLocaleString("en-ZA")}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link href={href({ page: String(page - 1) })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                  ← Previous
                </Link>
              ) : null}
              {page < pages ? (
                <Link href={href({ page: String(page + 1) })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                  Next →
                </Link>
              ) : null}
            </div>
          </div>
        </>
      )}
    </Page>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-[1.4rem] font-extrabold leading-none tabular-nums">{value}</dd>
    </div>
  );
}
