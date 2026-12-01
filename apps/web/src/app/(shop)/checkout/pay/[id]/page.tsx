import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MockGateway } from "@/components/checkout/mock-gateway";
import { currentAccount } from "@/lib/account";
import { verifyPayLink } from "@/lib/order-links";
import { readOrder, readOrderAsServer } from "@/lib/orders";
import { activeProvider } from "@/lib/payments";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false } };

export default function PayPage({ params, searchParams }: PageProps<"/checkout/pay/[id]">) {
  return (
    <div className="shell py-10 lg:py-16">
      <Suspense fallback={<div aria-busy="true" className="mx-auto h-[30rem] max-w-md animate-pulse rounded-[28px] bg-line/50" />}>
        <Gateway params={params} searchParams={searchParams} />
      </Suspense>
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
  const { t } = await searchParams;
  // The app arrives with a signed link for this order; the website with the shopper's session.
  const link = typeof t === "string" && verifyPayLink(t, id) ? t : undefined;
  if (!link && !(await currentAccount())) redirect(`/sign-in?next=/checkout/pay/${encodeURIComponent(id)}`);
  const order = link ? await readOrderAsServer(id) : await readOrder(id);
  if (!order) notFound();
  if (!link && (order.paidAt || order.cancelledAt)) redirect(`/orders/${order.id}`);
  if (link && (order.paidAt || order.cancelledAt)) {
    return <p className="mx-auto max-w-md text-center text-ink-soft">{order.paidAt ? "This order is paid. Close this page to go back to the app." : "This order's payment window has closed."}</p>;
  }
  if (activeProvider() !== "mock") {
    return <p className="mx-auto max-w-md text-center text-ink-soft">Online payment isn&rsquo;t connected yet. Your order is saved; you can pay once it is.</p>;
  }
  return <MockGateway id={order.id} totalCents={order.totalCents} payment={order.payment} declined={Boolean(order.failedAt)} link={link} />;
}
