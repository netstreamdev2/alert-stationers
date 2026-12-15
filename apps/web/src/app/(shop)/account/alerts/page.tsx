import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading } from "@/components/account/account-page";
import { MarkAlertsRead } from "@/components/account/mark-alerts-read";
import { ChevronRightIcon } from "@/components/icons";
import { OrderAutoRefresh } from "@/components/orders/order-auto-refresh";
import { dateTimeSA } from "@/components/orders/order-details";
import { currentAccount } from "@/lib/account";
import { readAlerts, type Alert } from "@/lib/alerts";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Alerts", robots: { index: false, follow: false } };

export default function AlertsPage() {
  return (
    <div>
      <AccountHeader
        title="Alerts"
        lead="Everything about your orders, newest first: when they move on, when we need your choice, and money back. We email each one too."
      />
      <Suspense fallback={<AccountLoading />}>
        <Alerts />
      </Suspense>
    </div>
  );
}

const KIND_LABEL: Record<Alert["kind"], string> = {
  order: "Order update",
  shortfall: "Your choice needed",
  refund: "Refund",
  wallet: "Wallet",
};

async function Alerts() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/alerts");
  const alerts = await readAlerts();
  const unread = alerts.filter((a) => !a.read).length;
  if (alerts.length === 0) {
    return (
      <div className="mt-8 border-t border-ink/10 pt-6">
        <p className="type-display text-[1.375rem] font-extrabold">Nothing yet</p>
        <p className="mt-1 text-[15px] text-muted">When an order moves on, or we need your choice about something, it shows up here.</p>
      </div>
    );
  }
  return (
    <>
      <MarkAlertsRead unread={unread} />
      <OrderAutoRefresh active every={30_000} />
      <ul className="mt-8 divide-y divide-ink/10 border-y border-ink/10">
        {alerts.map((a) => {
          const inner = (
            <>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[12px] font-extrabold uppercase tracking-[0.1em]",
                    a.needsAction ? "text-pink" : a.read ? "text-muted" : "text-ink",
                  )}
                >
                  {KIND_LABEL[a.kind]}
                  {a.read ? "" : " · New"}
                </p>
                <p className={cn("mt-0.5 text-[16px]", a.read ? "font-semibold" : "font-extrabold")}>{a.title}</p>
                <p className="mt-0.5 max-w-prose text-[14px] text-ink-soft">{a.body}</p>
                <p className="mt-1 text-[13px] text-muted">{dateTimeSA(a.at)}</p>
              </div>
              {a.href ? (
                <ChevronRightIcon className="size-5 shrink-0 self-center text-muted transition-transform group-hover:translate-x-0.5" />
              ) : null}
            </>
          );
          return (
            <li key={a.id}>
              {a.href ? (
                <Link href={a.href} className="group flex gap-4 py-5 hover:text-pink">
                  {inner}
                </Link>
              ) : (
                <div className="flex gap-4 py-5">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
