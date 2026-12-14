import { formatRand } from "@alert/core/money";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRightIcon } from "@/components/icons";
import { dateTimeSA, lineImage } from "@/components/orders/order-details";
import { getCatalogue } from "@/lib/catalogue";
import { OrderStatusText } from "@/components/orders/order-status-text";
import { AccountHeader, AccountLoading } from "@/components/account/account-page";
import { ButtonLink } from "@/components/ui";
import { cn } from "@/lib/cn";
import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/account";
import { readOrders } from "@/lib/orders";

export const metadata: Metadata = { title: "Your orders", robots: { index: false, follow: false } };

export default function OrdersPage() {
  return (
    <div>
      <AccountHeader title="Orders" lead="Everything you've ordered, on the website and in the app. Each order updates by itself as it moves." />
      <Suspense fallback={<AccountLoading tall />}>
        <OrderList />
      </Suspense>
    </div>
  );
}

function itemCount(order: { lines: { qty: number }[] }): string {
  const n = order.lines.reduce((sum, l) => sum + l.qty, 0);
  return `${n} ${n === 1 ? "item" : "items"}`;
}

async function OrderList() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/orders");
  const [orders, catalogue] = await Promise.all([readOrders(), getCatalogue()]);
  if (orders.length === 0) {
    return (
      <div className="mt-10 border-t border-ink/10 pt-8">
        <p className="type-display text-[1.75rem] font-extrabold">
          No orders yet
        </p>
        <div className="mt-6 flex">
          <ButtonLink href="/shop">Start shopping</ButtonLink>
        </div>
      </div>
    );
  }
  return (
    <ul className="mt-8 divide-y divide-ink/10 border-y border-ink/10">
      {orders.map((order) => (
        <li key={order.id}>
          <Link href={`/orders/${order.id}`} className="group flex items-center gap-5 py-5">
            <div className="hidden w-36 shrink-0 -space-x-3 sm:flex">
              {order.lines.slice(0, 3).map((line) => {
                const { src, tint } = lineImage(line, catalogue);
                return (
                  <span key={`${line.slug}-${line.option ?? ""}`} className={cn("relative size-14 overflow-hidden rounded-xl ring-2 ring-paper", tint)}>
                    {src ? <Image src={src} alt="" fill sizes="56px" className="object-contain p-1" /> : null}
                  </span>
                );
              })}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">
                {order.id} <span className="font-normal text-muted">· {order.channel === "app" ? "App" : "Website"}</span>
              </p>
              <p className="text-[13px] text-muted">
                {dateTimeSA(order.placedAt)} · {itemCount(order)}
              </p>
              <OrderStatusText order={order} className="text-[14px]" />
            </div>
            <p className="text-[16px] font-bold tabular-nums">{formatRand(order.totalCents)}</p>
            <ChevronRightIcon className="size-5 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
