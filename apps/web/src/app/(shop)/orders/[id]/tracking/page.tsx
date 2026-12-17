import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { PhoneBar } from "@/components/account/account-page";
import { AccountShell } from "@/components/account/account-shell";
import { OrderLive } from "@/components/orders/order-live";
import { ParcelTracking } from "@/components/tracking/parcel-tracking";
import { Breadcrumbs, ButtonLink } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { readOrder, readShipment } from "@/lib/orders";

export const metadata: Metadata = { title: "Track your parcel", robots: { index: false, follow: false } };

/** Where the parcel is and when it arrives: the same page as the app's, live while it's open. */
export default function TrackingPage({ params }: PageProps<"/orders/[id]/tracking">) {
  return (
    <AccountShell>
      <Suspense fallback={<TrackingLoading />}>
        <Tracking params={params} />
      </Suspense>
    </AccountShell>
  );
}

async function Tracking({ params }: { params: PageProps<"/orders/[id]/tracking">["params"] }) {
  await connection();
  const { id } = await params;
  if (!(await currentAccount())) redirect(`/sign-in?next=/orders/${encodeURIComponent(id)}/tracking`);
  const order = await readOrder(id);
  if (!order) notFound();
  if (order.method !== "courier") redirect(`/orders/${order.id}`);
  const shipment = await readShipment(order.dbId);
  const over = Boolean(order.cancelledAt) || order.status === "delivered";

  const frame = (children: ReactNode) => (
    <>
      <OrderLive number={order.id} active={!over} />
      <PhoneBar title="Track your parcel" back={{ href: `/orders/${order.id}`, label: "Back to your order" }} titleIsHeading={false} />
      <div className="hidden lg:block">
        <Breadcrumbs
          trail={[
            { href: "/account", label: "Account" },
            { href: "/account/orders", label: "Orders" },
            { href: `/orders/${order.id}`, label: order.id },
            { label: "Tracking" },
          ]}
        />
      </div>
      <div className="pb-16 pt-6 lg:pt-10">{children}</div>
    </>
  );

  if (!shipment) {
    return frame(
      <>
        <p className="text-[14px] font-semibold text-pink">Order {order.id}</p>
        <h1 className="type-display mt-2 text-[2rem] font-extrabold leading-[1.05] sm:text-[3rem]">
          {order.cancelledAt ? "This order was cancelled" : "Not with the courier yet"}
        </h1>
        <p className="mt-3 max-w-[52ch] text-[15px] text-ink-soft">
          {order.cancelledAt
            ? "There’s no parcel to track."
            : order.paidAt
              ? "We’re getting your order ready. The moment the courier is booked, your parcel’s journey starts here."
              : "Once your order is paid and packed, your parcel’s journey starts here."}
        </p>
        <ButtonLink href={`/orders/${order.id}`} variant="outline" className="mt-8">
          Back to your order
        </ButtonLink>
      </>,
    );
  }

  return frame(<ParcelTracking order={order} shipment={shipment} live={!over} />);
}

function TrackingLoading() {
  return (
    <div aria-busy="true" aria-label="Loading your tracking" className="animate-pulse pt-6 lg:pt-16">
      <div className="h-4 w-20 rounded-full bg-ink/8" />
      <div className="mt-3 h-12 w-72 max-w-full rounded-2xl bg-ink/8" />
      <div className="-mx-4 mt-8 h-64 bg-ink/5 sm:-mx-6 lg:mx-0" />
      <div className="mt-8 h-4 w-40 rounded-full bg-ink/8" />
      <div className="mt-4 h-24 w-full bg-ink/5" />
    </div>
  );
}
