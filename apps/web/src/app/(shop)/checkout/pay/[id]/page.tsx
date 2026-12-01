import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { MockGateway } from "@/components/checkout/mock-gateway";
import { currentAccount } from "@/lib/account";
import { readOrder } from "@/lib/orders";
import { activeProvider } from "@/lib/payments";

export const metadata: Metadata = { title: "Payment", robots: { index: false, follow: false } };

export default function PayPage({ params }: PageProps<"/checkout/pay/[id]">) {
  return (
    <div className="shell py-10 lg:py-16">
      <Suspense fallback={<div aria-busy="true" className="mx-auto h-[30rem] max-w-md animate-pulse rounded-[28px] bg-line/50" />}>
        <Gateway params={params} />
      </Suspense>
    </div>
  );
}

async function Gateway({ params }: { params: PageProps<"/checkout/pay/[id]">["params"] }) {
  const { id } = await params;
  if (!(await currentAccount())) redirect(`/sign-in?next=/checkout/pay/${encodeURIComponent(id)}`);
  const order = await readOrder(id);
  if (!order) notFound();
  if (order.paidAt || order.cancelledAt) redirect(`/orders/${order.id}`);
  if (activeProvider() !== "mock") {
    return <p className="mx-auto max-w-md text-center text-ink-soft">Online payment isn&rsquo;t connected yet. Your order is saved; you can pay once it is.</p>;
  }
  return <MockGateway id={order.id} totalCents={order.totalCents} payment={order.payment} declined={Boolean(order.failedAt)} />;
}
