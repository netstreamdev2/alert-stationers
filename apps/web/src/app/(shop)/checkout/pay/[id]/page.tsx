import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MockGateway } from "@/components/checkout/mock-gateway";
import { PayfastCheckout } from "@/components/checkout/payfast-checkout";
import { OrderAutoRefresh } from "@/components/orders/order-auto-refresh";
import { Ambient } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { verifyPayLink } from "@/lib/order-links";
import { readOrder, readOrderAsServer } from "@/lib/orders";
import { storeOrigin } from "@/lib/origin";
import { activeProvider } from "@/lib/payments";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false } };

export default function PayPage({ params, searchParams }: PageProps<"/checkout/pay/[id]">) {
  return (
    <div className="relative isolate">
      <Ambient />
      <div className="shell py-10 lg:py-20">
        <Suspense fallback={<PayLoading />}>
          <Gateway params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Gateway({
  params,
  searchParams,
}: {
  params: PageProps<"/checkout/pay/[id]">["params"];
  searchParams: PageProps<"/checkout/pay/[id]">["searchParams"];
}) {
  // Per request: checks a link's expiry and the live order, never a prerendered copy.
  await connection();
  const { id } = await params;
  const { t, returned, cancelled } = await searchParams;
  // The app arrives with a signed link for this order; the website with the shopper's session.
  const link = typeof t === "string" && verifyPayLink(t, id) ? t : undefined;
  if (!link && !(await currentAccount())) redirect(`/sign-in?next=/checkout/pay/${encodeURIComponent(id)}`);
  const order = link ? await readOrderAsServer(id) : await readOrder(id);
  if (!order) notFound();
  if (!link && (order.paidAt || order.cancelledAt)) redirect(`/orders/${order.id}`);
  if (link && (order.paidAt || order.cancelledAt)) {
    return <p className="mx-auto max-w-lg text-[17px] text-ink-soft">{order.paidAt ? "This order is paid. Close this page to go back to the app." : "This order's payment window has closed."}</p>;
  }
  const provider = activeProvider();
  if (provider === "payfast") {
    // Back from PayFast in the app's browser: PayFast's notification usually lands within seconds.
    if (link && returned === "1" && !order.failedAt) {
      return (
        <div className="mx-auto max-w-lg">
          <OrderAutoRefresh active every={3_000} />
          <p role="status" className="text-[17px] font-semibold">Confirming your payment with PayFast.</p>
          <p className="mt-2 text-ink-soft">Close this page to go back to the app: your order updates there.</p>
        </div>
      );
    }
    return <PayfastCheckout order={order} origin={await storeOrigin()} link={link} cancelled={cancelled === "1"} />;
  }
  if (provider !== "mock") {
    return <p className="mx-auto max-w-lg text-[17px] text-ink-soft">Online payment isn&rsquo;t connected yet. Your order is saved; you can pay once it is.</p>;
  }
  return <MockGateway id={order.id} totalCents={order.totalCents} payment={order.payment} declined={Boolean(order.failedAt)} link={link} />;
}

function PayLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-lg animate-pulse">
      <div className="h-4 w-36 rounded-full bg-ink/8" />
      <div className="mt-5 h-16 w-64 rounded-2xl bg-ink/8" />
      <div className="mt-10 h-14 rounded-full bg-ink/8" />
    </div>
  );
}
