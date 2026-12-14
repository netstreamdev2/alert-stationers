import { formatRand } from "@alert/core/money";
import { centsToRands, checkoutForm } from "@alert/payments/payfast";
import { ArrowRightIcon } from "@/components/icons";
import type { ShopperOrder } from "@/lib/orders";
import { payfastConfig, payfastNotifyUrl } from "@/lib/payments";
import { PayAlert, PaySummary } from "./pay-summary";

/**
 * Sends the shopper to PayFast's hosted page with a form signed on the server. The amount, order
 * reference and return addresses all come from the database order, never from the browser, and
 * PayFast rejects the form if anything in it is changed. Card details never reach us.
 */
export function PayfastCheckout({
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
  const [first = "", ...rest] = order.contact.name.trim().split(/\s+/);
  const backHere = (flag: string) => `${origin}/checkout/pay/${order.id}?${link ? `t=${encodeURIComponent(link)}&` : ""}${flag}=1`;
  const { action, fields } = checkoutForm(config, {
    return_url: link ? backHere("returned") : `${origin}/orders/${order.id}?paid=1`,
    cancel_url: backHere("cancelled"),
    notify_url: payfastNotifyUrl(),
    name_first: first.slice(0, 100),
    name_last: rest.join(" ").slice(0, 100),
    email_address: order.contact.email ?? "",
    m_payment_id: order.dbId,
    amount: centsToRands(order.totalCents),
    item_name: `Alert Stationers order ${order.id}`,
  });

  return (
    <div className="mx-auto max-w-lg">
      {/* From the app there's no account session here, so no link to the order page. */}
      <PaySummary orderId={order.id} totalCents={order.totalCents} test={config.mode === "sandbox"} orderLink={!link} />

      <div className="mt-8 space-y-5 border-t border-ink/10 pt-8">
        {cancelled || order.failedAt ? (
          <PayAlert>
            {cancelled ? "You left PayFast before paying. Nothing was charged." : "Your last payment didn't go through. Nothing was charged."} You can try again.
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
            Pay {formatRand(order.totalCents)} with PayFast
            <ArrowRightIcon className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </form>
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
          <dd className="text-right font-medium">{link ? "Your order updates in the app" : "You come straight back to your order"}</dd>
        </div>
      </dl>
      {config.mode === "sandbox" ? <p className="mt-4 text-[13px] text-muted">This is PayFast&rsquo;s test system: no real money moves.</p> : null}
    </div>
  );
}
