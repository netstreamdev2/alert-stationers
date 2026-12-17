import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PhoneBar } from "@/components/account/account-page";
import { AccountShell } from "@/components/account/account-shell";
import { ChevronRightIcon } from "@/components/icons";
import { OrderAutoRefresh } from "@/components/orders/order-auto-refresh";
import { OrderLive } from "@/components/orders/order-live";
import { dateTimeSA, OrderFacts, OrderLines, OrderTotals } from "@/components/orders/order-details";
import { OrderTracker } from "@/components/orders/order-tracker";
import { CollectPassPanel } from "@/components/orders/collect-pass";
import { CourierTracking } from "@/components/orders/courier-tracking";
import { ShortfallCard } from "@/components/orders/shortfall-card";
import { Breadcrumbs, ButtonLink } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { cn } from "@/lib/cn";
import { collectPassFor } from "@/lib/collect-pass";
import { readOrder, readShipment } from "@/lib/orders";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

/** One order, inside the account frame: on phones it opens full screen like a chat, with a bar back to the orders. */
export default function OrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  return (
    <AccountShell>
      <Suspense fallback={<OrderLoading />}>
        <OrderView params={params} searchParams={searchParams} />
      </Suspense>
    </AccountShell>
  );
}

async function OrderView({
  params,
  searchParams,
}: {
  params: PageProps<"/orders/[id]">["params"];
  searchParams: PageProps<"/orders/[id]">["searchParams"];
}) {
  await connection();
  const { id } = await params;
  // Back from PayFast: its notification usually lands within seconds of the shopper.
  const returned = (await searchParams).paid === "1";
  if (!(await currentAccount())) redirect(`/sign-in?next=/orders/${encodeURIComponent(id)}`);
  const order = await readOrder(id);
  if (!order) notFound();
  const confirming = returned && !order.paidAt && !order.cancelledAt && !order.failedAt;
  const [pass, shipment] = await Promise.all([collectPassFor(order), order.method === "courier" ? readShipment(order.dbId) : null]);

  return (
    <>
      <OrderLive number={order.id} active={!order.cancelledAt && !["delivered", "collected"].includes(order.status ?? "")} />
      <OrderAutoRefresh
        active={!order.cancelledAt && !["delivered", "collected"].includes(order.status ?? "")}
        every={confirming ? 3_000 : 60_000}
      />
      <PhoneBar title={order.id} back={{ href: "/account/orders", label: "Back to your orders" }} titleIsHeading={false} />
      <div className="hidden lg:block">
        <Breadcrumbs
          trail={[
            { href: "/", label: "Home" },
            { href: "/account", label: "Account" },
            { href: "/account/orders", label: "Orders" },
            { label: order.id },
          ]}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-12 lg:mt-10 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-label="Tracking" className="min-w-0">
          <p className="mb-5 text-[14px] text-muted">
            Order <span className="font-semibold text-ink">{order.id}</span> · Placed {dateTimeSA(order.placedAt)}
          </p>
          {order.shortfalls.length > 0 ? (
            <ShortfallCard
              shortfalls={order.shortfalls}
              status={order.status}
              nowMs={order.readAtMs}
              deadlines={Object.fromEntries(order.shortfalls.map((s) => [s.id, dateTimeSA(s.decideBy)]))}
            />
          ) : null}
          <OrderTracker order={order} headingAs="h1" />
          {pass ? <CollectPassPanel orderNumber={order.id} pass={pass} store={order.collectStore} /> : null}
          {shipment ? <CourierTracking shipment={shipment} orderNumber={order.id} nowMs={order.readAtMs} /> : null}
          {confirming ? (
            <p role="status" className="mt-6 text-[15px] font-medium text-ink-soft">
              Confirming your payment with PayFast. This page updates by itself.
            </p>
          ) : !order.paidAt && !order.cancelledAt ? (
            <div className="mt-6">
              <ButtonLink href={`/checkout/pay/${order.id}`}>{order.failedAt ? "Try paying again" : "Pay now"}</ButtonLink>
            </div>
          ) : null}
          <div className="mt-10 border-t border-ink/10 pt-6">
            <OrderFacts order={order} store={order.collectStore} />
          </div>
        </section>

        <aside aria-labelledby="order-items" className="border-t border-ink/10 pt-6 xl:sticky xl:top-28 xl:self-start xl:border-l xl:border-t-0 xl:pl-10 xl:pt-0">
          <h2 id="order-items" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
            In this order
          </h2>
          <div className="mt-2">
            <OrderLines order={order} shortfalls={order.shortfalls} />
          </div>
          <div className="mt-2 border-t border-ink/10 pt-4">
            <OrderTotals order={order} shortfalls={order.shortfalls} />
          </div>
          {order.paidAt ? (
            <a
              href={`/api/v1/orders/${order.id}/invoice`}
              target="_blank"
              rel="noopener"
              className="mt-8 flex items-center justify-between gap-3 border-t border-ink/10 py-4 text-[15px] font-semibold hover:text-pink"
            >
              Invoice (PDF)
              <ChevronRightIcon className="size-4 shrink-0 text-ink/30" />
            </a>
          ) : null}
          <Link
            href="/account/help"
            className={cn("flex items-center justify-between gap-3 border-y border-ink/10 py-4 text-[15px] font-semibold hover:text-pink", !order.paidAt && "mt-8")}
          >
            Need help with this order?
            <ChevronRightIcon className="size-4 shrink-0 text-ink/30" />
          </Link>
        </aside>
      </div>
    </>
  );
}

function OrderLoading() {
  return (
    <div aria-busy="true" className="mt-6 animate-pulse lg:mt-16">
      <div className="h-4 w-56 rounded-full bg-ink/8" />
      <div className="mt-5 h-12 w-80 max-w-full rounded-2xl bg-ink/8" />
      <div className="mt-8 h-72 rounded-tile bg-ink/5" />
    </div>
  );
}
