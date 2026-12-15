"use client";

import { PAYMENT_OPTIONS, type PaymentMethod } from "@alert/core/orders";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { payWithTestGateway } from "@/app/actions/checkout";
import { appOrderLink } from "@/lib/app-links";
import { BackToApp } from "./back-to-app";
import { PayAlert, PaySummary } from "./pay-summary";

/**
 * Stands in for the provider's hosted payment page (PayFast / Yoco). Deliberately plain
 * and unbranded: it isn't a copy of any real gateway, and it never asks for card details.
 */
export function MockGateway({
  id,
  dueCents,
  walletCents,
  payment,
  declined: initiallyDeclined,
  link,
}: {
  id: string;
  /** Left to pay after the wallet. */
  dueCents: number;
  walletCents?: number | undefined;
  payment: PaymentMethod;
  declined: boolean;
  /** Set when opened from the app with a signed payment link. */
  link?: string | undefined;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<"approve" | "decline" | null>(null);
  const [declined, setDeclined] = useState(initiallyDeclined);
  const [paidInApp, setPaidInApp] = useState(false);

  function respond(outcome: "approve" | "decline") {
    setChoice(outcome);
    startTransition(async () => {
      const result = await payWithTestGateway(id, outcome, link);
      if (result.ok && outcome === "approve") {
        // From the app: it's tracking the order live, so send the shopper back there.
        if (link) setPaidInApp(true);
        else router.push(`/orders/${id}?paid=1`);
      } else setDeclined(true);
    });
  }

  return (
    <div className="mx-auto max-w-lg">
      <PaySummary orderId={id} dueCents={dueCents} walletCents={walletCents} test orderLink={!link} />

      <div className="mt-8 space-y-5 border-t border-ink/10 pt-8">
        {paidInApp ? (
          <>
            <p role="status" className="border-l-[3px] border-success pl-4 text-[15px] font-semibold text-ink">
              Paid. Your order is in the app.
            </p>
            <BackToApp href={appOrderLink(id, { done: true })} auto />
          </>
        ) : null}
        {declined && !pending && !paidInApp ? (
          <PayAlert>The test payment was declined. Nothing was charged. You can try again.</PayAlert>
        ) : null}

        <div className="grid gap-3">
          <button
            type="button"
            onClick={() => respond("approve")}
            disabled={pending || paidInApp}
            className="flex h-14 items-center justify-center rounded-full bg-ink text-[16px] font-semibold text-paper transition-[background-color,transform] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-70"
          >
            {pending && choice === "approve" ? "Approving…" : "Approve test payment"}
          </button>
          <button
            type="button"
            onClick={() => respond("decline")}
            disabled={pending || paidInApp}
            className="flex h-12 items-center justify-center rounded-full border border-ink/15 text-[15px] font-semibold text-ink-soft transition-colors hover:border-ink hover:text-ink disabled:opacity-70"
          >
            {pending && choice === "decline" ? "Declining…" : "Decline (test a failed payment)"}
          </button>
        </div>
      </div>

      <dl className="mt-8 divide-y divide-ink/10 border-y border-ink/10 text-[14px]">
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted">Reference</dt>
          <dd className="font-medium tabular-nums">{id}</dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="text-muted">Method</dt>
          <dd className="font-medium">{PAYMENT_OPTIONS[payment].label}</dd>
        </div>
      </dl>
      <p className="mt-4 text-[13px] text-muted">
        This page stands in for the payment provider&rsquo;s secure page. No money moves, and no card details are asked for.
      </p>
    </div>
  );
}
