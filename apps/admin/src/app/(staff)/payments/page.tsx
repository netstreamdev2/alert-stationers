import { formatRand } from "@alert/core/money";
import { formatDateTimeSA } from "@alert/core/time";
import Link from "next/link";
import { Empty, Page, PageHeader, Status } from "@/components/form";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export const metadata = { title: "Payments" };

const SHOW = { payments: "Payments", refunds: "Refunds due", notices: "All notices", refused: "Refused notices" } as const;
const PER_PAGE = 50;

/**
 * Money in, read-only: payments recorded from verified notifications, money that reached an order
 * that couldn't take it (to refund), and every notification PayFast sent, accepted or not.
 */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ show?: string; page?: string }> }) {
  await requireStaff(["order_handler"]);
  const sp = await searchParams;
  const show = (sp.show && sp.show in SHOW ? sp.show : "payments") as keyof typeof SHOW;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const from = (page - 1) * PER_PAGE;
  const db = await staffDb();

  const [payments, refunds, notices] = await Promise.all([
    show === "payments"
      ? db.from("payments").select("id, provider, provider_ref, amount_cents, outcome, received_at, orders(number)", { count: "exact" }).order("received_at", { ascending: false }).range(from, from + PER_PAGE - 1)
      : null,
    show === "refunds"
      ? db.from("order_events").select("id, at, note, orders(number, total_cents)", { count: "exact" }).eq("kind", "refund_due").order("at", { ascending: false }).range(from, from + PER_PAGE - 1)
      : null,
    show === "notices" || show === "refused"
      ? (show === "refused"
          ? db.from("payment_notifications").select("id, received_at, verdict, reason, order_ref, provider_ref", { count: "exact" }).neq("verdict", "recorded")
          : db.from("payment_notifications").select("id, received_at, verdict, reason, order_ref, provider_ref", { count: "exact" })
        )
          .order("received_at", { ascending: false })
          .range(from, from + PER_PAGE - 1)
      : null,
  ]);
  const count = payments?.count ?? refunds?.count ?? notices?.count ?? 0;

  return (
    <Page wide>
      <PageHeader
        eyebrow="Payments"
        title="Money in"
        description="Only a verified PayFast notification marks an order paid. Refunds are made in the PayFast dashboard for now; refunding from here comes with the refunds work."
      />
      <nav aria-label="Show" className="mt-8 flex gap-1 overflow-x-auto border-b border-line">
        {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((key) => (
          <Link
            key={key}
            href={key === "payments" ? "/payments" : `/payments?show=${key}`}
            aria-current={key === show ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3.5 py-3 text-[14px] font-semibold transition-colors",
              key === show ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {SHOW[key]}
          </Link>
        ))}
      </nav>

      {count === 0 ? (
        <Empty title={show === "refunds" ? "No refunds due." : show === "refused" ? "No refused notices." : "Nothing yet."} />
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {payments?.data?.map((p) => (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-1 py-3 sm:grid-cols-[10rem_8rem_minmax(0,1fr)_7rem_7rem] sm:items-center">
              <span className="text-[13px] text-muted">{formatDateTimeSA(p.received_at)}</span>
              {p.orders ? (
                <Link href={`/orders/${p.orders.number}`} className="font-bold tabular-nums underline-offset-4 hover:underline max-sm:order-first">
                  {p.orders.number}
                </Link>
              ) : (
                <span />
              )}
              <span className="truncate text-[13px] text-muted">
                {p.provider === "payfast" ? "PayFast" : p.provider} · {p.provider_ref}
              </span>
              <span className="text-right">
                <Status tone={p.outcome === "paid" ? "good" : p.outcome === "refund_due" ? "bad" : "muted"}>{p.outcome.replace("_", " ")}</Status>
              </span>
              <span className="text-right font-semibold tabular-nums">{formatRand(p.amount_cents)}</span>
            </li>
          ))}
          {refunds?.data?.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-1 py-3 sm:grid-cols-[10rem_8rem_minmax(0,1fr)_7rem] sm:items-center">
              <span className="text-[13px] text-muted">{formatDateTimeSA(r.at)}</span>
              {r.orders ? (
                <Link href={`/orders/${r.orders.number}`} className="font-bold tabular-nums underline-offset-4 hover:underline max-sm:order-first">
                  {r.orders.number}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-[13px] max-sm:col-span-2">{r.note}</span>
              <span className="text-right">
                <Status tone="bad">Refund due</Status>
              </span>
            </li>
          ))}
          {notices?.data?.map((n) => (
            <li key={n.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-1 py-3 sm:grid-cols-[10rem_8rem_minmax(0,1fr)_7rem] sm:items-center">
              <span className="text-[13px] text-muted">{formatDateTimeSA(n.received_at)}</span>
              <span className="font-bold tabular-nums max-sm:order-first">{n.order_ref ?? "–"}</span>
              <span className="truncate text-[13px] text-muted max-sm:col-span-2">
                {n.reason ?? "Verified and recorded"}
                {n.provider_ref ? ` · ${n.provider_ref}` : ""}
              </span>
              <span className="text-right">
                <Status tone={n.verdict === "recorded" ? "good" : n.verdict === "failed" ? "warn" : "bad"}>{n.verdict}</Status>
              </span>
            </li>
          ))}
        </ul>
      )}
      {count > PER_PAGE ? (
        <div className="mt-4 flex justify-between text-[14px]">
          <p className="text-muted">{count.toLocaleString("en-ZA")} in all</p>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={`/payments?show=${show}&page=${page - 1}`} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                ← Newer
              </Link>
            ) : null}
            {page * PER_PAGE < count ? (
              <Link href={`/payments?show=${show}&page=${page + 1}`} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                Older →
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </Page>
  );
}
