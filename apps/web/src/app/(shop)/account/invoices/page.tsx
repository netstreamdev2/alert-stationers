import { formatRand } from "@alert/core/money";
import { vatIncludedCents } from "@alert/core/orders";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading } from "@/components/account/account-page";
import { ChevronRightIcon } from "@/components/icons";
import { dateTimeSA } from "@/components/orders/order-details";
import { currentAccount } from "@/lib/account";
import { readOrders } from "@/lib/orders";

export const metadata: Metadata = { title: "Invoices", robots: { index: false, follow: false } };

/**
 * Proof of purchase for every paid order. Downloadable tax invoices need the store's registered
 * name and VAT number, which come from Alert Stationers; until then each row shows what it covers.
 */
export default function InvoicesPage() {
  return (
    <div>
      <AccountHeader
        title="Invoices"
        lead="Every paid order gets a tax invoice. Downloadable PDFs arrive once the store's registered details are set up; until then, each order is your proof of purchase."
      />
      <Suspense fallback={<AccountLoading />}>
        <Invoices />
      </Suspense>
    </div>
  );
}

async function Invoices() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/invoices");
  const paid = (await readOrders()).filter((o) => o.paidAt);
  if (paid.length === 0) {
    return (
      <div className="mt-8 border-t border-ink/10 pt-6">
        <p className="type-display text-[1.375rem] font-extrabold">Nothing to invoice yet</p>
        <p className="mt-1 text-[15px] text-muted">Invoices appear here as soon as an order is paid.</p>
      </div>
    );
  }
  return (
    <ul className="mt-8 divide-y divide-ink/10 border-y border-ink/10">
      {paid.map((order) => (
        <li key={order.id}>
          <Link href={`/orders/${order.id}`} className="group flex items-center gap-4 py-5 hover:text-pink">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">Invoice · {order.id}</p>
              <p className="text-[13px] text-muted">
                Paid {dateTimeSA(order.paidAt!)} · includes VAT of {formatRand(vatIncludedCents(order.totalCents))}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[16px] font-bold tabular-nums">{formatRand(order.totalCents)}</p>
              <p className="eyebrow text-muted">PDF soon</p>
            </div>
            <ChevronRightIcon className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
