import { formatRand } from "@alert/core/money";
import { centsToRands, checkoutForm } from "@alert/payments/payfast";
import { ArrowRightIcon } from "@/components/icons";
import { appOrderLink } from "@/lib/app-links";
import type { ShopperOrder } from "@/lib/orders";
import { payfastConfig, payfastNotifyUrl } from "@/lib/payments";
import { PayAlert, PaySummary } from "./pay-summary";

/**
 * Sends the shopper to PayFast's hosted page with a form signed on the server. The amount, order
 * reference and return addresses all come from the database order, never from the browser, and
 * PayFast rejects the form if anything in it is changed. Card details never reach us.
 */
export async function PayfastCheckout({
  order,
  origin,
  link,
  cancelled,
}: {
  order: ShopperOrder;
  origin: string;
  /** Set when opened from the app with a signed payment link. */
  link?: string | undefined;
  cancelled: boolean;
}) {
  const config = payfastConfig();
  const notifyUrl = await payfastNotifyUrl();
  if (!notifyUrl) {
    // Development only: without the tunnel PayFast could take the payment and we'd never hear.
    return (
      <div className="mx-auto max-w-lg">
        <PayAlert>PayFast can&rsquo;t reach this computer right now, so this payment would never be confirmed. Nothing was charged.</PayAlert>
        <p className="mt-4 text-ink-soft">Check that the PayFast tunnel is running, wait half a minute, then open this page again.</p>
      </div>
    );
  }
  // PayFast is paid what the wallet didn't cover; the database checks the notification against it.
  const dueCents = order.totalCents - (order.walletCents ?? 0);
  const [first = "", ...rest] = order.contact.name.trim().split(/\s+/);
  const backHere = (flag: string) => `${origin}/checkout/pay/${order.id}?${link ? `t=${encodeURIComponent(link)}&` : ""}${flag}=1`;
  const { action, fields } = checkoutForm(config, {
    return_url: link ? backHere("returned") : `${origin}/orders/${order.id}?paid=1`,
    cancel_url: backHere("cancelled"),
    notify_url: notifyUrl,
    name_first: first.slice(0, 100),
    name_last: rest.join(" ").slice(0, 100),
    email_address: order.contact.email ?? "",
    m_payment_id: order.dbId,
    amount: centsToRands(dueCents),
    item_name: `Alert Stationers order ${order.id}`,
  });

  return (
    <div className="mx-auto max-w-lg">
      {/* From the app there's no account session here, so no link to the order page. */}
      <PaySummary
        orderId={order.id}
        dueCents={dueCents}
        walletCents={order.walletCents}
        test={config.mode === "sandbox"}
        orderLink={!link}
      />

      <div className="mt-8 space-y-5 border-t border-ink/10 pt-8">
        {cancelled || order.failedAt ? (
          <PayAlert>
            {cancelled
              ? "You left PayFast before paying. Nothing was charged."
              : "Your last payment didn't go through. Nothing was charged."}{" "}
            You can try again.
          </PayAlert>
        ) : null}

        <form action={action} method="post">
          {fields.map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button
            type="submit"
            className="group flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink text-[16px] font-semibold text-paper transition-[background-color,transform] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98]"
          >
            Pay {formatRand(dueCents)} with PayFast
            <ArrowRightIcon className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </form>
        {link ? (
          <a href={appOrderLink(order.id)} className="block text-center text-[15px] font-semibold text-ink-soft underline-offset-4 hover:underline">
            Not now, back to the app
          </a>
        ) : null}
      </div>

      <dl className="mt-8 divide-y divide-ink/10 border-y border-ink/10 text-[14px]">
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted">What happens next</dt>
          <dd className="text-right font-medium">You choose how to pay on PayFast&rsquo;s secure page</dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted">Your card</dt>
          <dd className="text-right font-medium">Never touches our servers</dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted">After paying</dt>
          <dd className="text-right font-medium">{link ? "You come straight back to the app" : "You come straight back to your order"}</dd>
        </div>
      </dl>
      {config.mode === "sandbox" ? (
        <p className="mt-4 text-[13px] text-muted">This is PayFast&rsquo;s test system: no real money moves.</p>
      ) : null}
    </div>
  );
}
