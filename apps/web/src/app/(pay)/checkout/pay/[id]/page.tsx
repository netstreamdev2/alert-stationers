import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { BackToApp } from "@/components/checkout/back-to-app";
import { MockGateway } from "@/components/checkout/mock-gateway";
import { PayfastCheckout } from "@/components/checkout/payfast-checkout";
import { Ambient } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { appOrderLink } from "@/lib/app-links";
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
  if (typeof t === "string" && !link && !(await currentAccount())) {
    // The link was for the app but has run out. Only an order number's shape is ever put in a link.
    if (!/^AS-\d{1,12}$/.test(id)) notFound();
    return (
      <AppMessage title="This payment page has expired" href={appOrderLink(id, { done: returned === "1" })} auto={returned === "1"}>
        Open your order in the app to see where it&rsquo;s at.
      </AppMessage>
    );
  }
  if (!link && !(await currentAccount())) redirect(`/sign-in?next=/checkout/pay/${encodeURIComponent(id)}`);
  const order = link ? await readOrderAsServer(id) : await readOrder(id);
  if (!order) notFound();
  if (!link && (order.paidAt || order.cancelledAt)) redirect(`/orders/${order.id}`);
  if (link && (order.paidAt || order.cancelledAt)) {
    return order.paidAt ? (
      <AppMessage title="Paid. Thank you." href={appOrderLink(order.id, { done: true })} auto={returned === "1"}>
        Order {order.id} is confirmed.
      </AppMessage>
    ) : (
      <AppMessage title="This payment window has closed" href={appOrderLink(order.id)}>
        Order {order.id} can&rsquo;t be paid any more.
      </AppMessage>
    );
  }
  const provider = activeProvider();
  if (provider === "payfast") {
    // Back from PayFast in the app's browser: PayFast's notification usually lands within seconds.
    if (link && returned === "1" && !order.failedAt) {
      return (
        <AppMessage title="You're done here" href={appOrderLink(order.id, { done: true })} auto>
          PayFast is confirming your payment. Your order updates in the app.
        </AppMessage>
      );
    }
    return <PayfastCheckout order={order} origin={await storeOrigin()} link={link} cancelled={cancelled === "1"} />;
  }
  if (provider !== "mock") {
    return (
      <p className="mx-auto max-w-lg text-[17px] text-ink-soft">
        Online payment isn&rsquo;t connected yet. Your order is saved; you can pay once it is.
      </p>
    );
  }
  return (
    <MockGateway
      id={order.id}
      dueCents={order.totalCents - (order.walletCents ?? 0)}
      walletCents={order.walletCents}
      payment={order.payment}
      declined={Boolean(order.failedAt)}
      link={link}
    />
  );
}

/** A finished payment page opened from the app: one message, and the way back. */
function AppMessage({ title, href, auto = false, children }: { title: string; href: string; auto?: boolean; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-lg">
      <div role="status">
        <h1 className="type-display text-[2.25rem] font-extrabold leading-tight">{title}</h1>
        <p className="mt-3 text-[17px] text-ink-soft">{children}</p>
      </div>
      <div className="mt-8">
        <BackToApp href={href} auto={auto} />
      </div>
    </div>
  );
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
