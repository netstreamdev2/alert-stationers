import { formatRand } from "@alert/core/money";
import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheckIcon } from "@/components/icons";
import { Tag } from "@/components/ui";

/**
 * The top of the payment page, flat on the paper: what's being paid, to whom, for which order.
 * dueCents is what's left to pay: the total, less what the wallet paid at checkout.
 */
export function PaySummary({
  orderId,
  dueCents,
  walletCents = 0,
  test,
  orderLink = true,
}: {
  orderId: string;
  dueCents: number;
  walletCents?: number | undefined;
  test: boolean;
  orderLink?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[14px] font-bold text-pink">
          <ShieldCheckIcon className="size-4" strokeWidth={2.25} />
          Secure payment
        </p>
        {test ? <Tag tone="ink">Test mode</Tag> : null}
      </div>
      <h1 className="type-display mt-5 text-[3.25rem] font-extrabold leading-none tabular-nums sm:text-[4.5rem]">
        <span className="sr-only">Pay </span>
        {formatRand(dueCents)}
      </h1>
      <p className="mt-3 text-[15px] text-ink-soft">
        To Alert Stationers, for order{" "}
        {orderLink ? (
          <Link href={`/orders/${orderId}`} className="font-semibold text-ink underline-offset-4 hover:underline">
            {orderId}
          </Link>
        ) : (
          <span className="font-semibold text-ink">{orderId}</span>
        )}
        .{walletCents > 0 ? ` ${formatRand(walletCents)} of it came from your wallet.` : ""} Prices include VAT.
      </p>
    </div>
  );
}

/** A problem said plainly, flat: a red rule and red text, no box. */
export function PayAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="border-l-[3px] border-error pl-4 text-[14px] font-medium text-error">
      {children}
    </p>
  );
}
