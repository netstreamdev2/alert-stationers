"use client";

// Client component: light entry points only.
import { formatRand } from "@alert/core/money";
import { MIN_CARD_PAYMENT_CENTS } from "@alert/core/orders";
import { cn } from "@/lib/cn";

/**
 * The wallet, offered where the shopper chooses how to pay: money they already have, worth spending.
 * One big green button takes it off the order; once used, it says so plainly and can be undone.
 * The amount is a preview of walletToApply; the server decides when it places the order.
 */
export function WalletOffer({
  balanceCents,
  totalCents,
  applyCents,
  using,
  onChange,
}: {
  balanceCents: number;
  totalCents: number;
  /** What the wallet takes off this order (the R5.00 card minimum can make it less than the balance). */
  applyCents: number;
  using: boolean;
  onChange: (using: boolean) => void;
}) {
  if (balanceCents <= 0 || applyCents <= 0) return null;
  const stays = balanceCents - applyCents;
  const coversAll = applyCents === totalCents;
  const heldBack = applyCents < Math.min(balanceCents, totalCents);
  return (
    <div className="rounded-2xl bg-tint-sage p-4 sm:p-5" aria-live="polite">
      {using ? (
        <>
          <p className="text-[17px] font-extrabold">
            {coversAll ? "Your wallet pays for all of it" : `${formatRand(applyCents)} off this order`}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">
            {heldBack
              ? `Card payments start at ${formatRand(MIN_CARD_PAYMENT_CENTS)}, so ${formatRand(stays)} stays in your wallet.`
              : stays > 0
                ? `Paid from your wallet. ${formatRand(stays)} stays in it for next time.`
                : coversAll
                  ? "No card needed."
                  : "Paid from your wallet."}
          </p>
        </>
      ) : (
        <>
          <p className="text-[17px] font-extrabold">You have {formatRand(balanceCents)} to spend</p>
          <p className="mt-0.5 text-[13px] text-ink-soft">It&rsquo;s sitting in your wallet. Take it off this order.</p>
        </>
      )}
      <button
        type="button"
        aria-pressed={using}
        onClick={() => onChange(!using)}
        className={cn(
          "mt-3 flex h-12 w-full items-center justify-center rounded-full text-[15px] font-semibold transition-[background-color,transform] duration-200 ease-glide active:scale-[0.98]",
          using ? "border border-success/40 bg-paper text-success hover:bg-surface" : "bg-success text-paper hover:bg-success/90",
        )}
      >
        {using
          ? "Keep it in my wallet instead"
          : coversAll
            ? `Pay with my wallet · ${formatRand(applyCents)}`
            : `Use ${formatRand(applyCents)} off this order`}
      </button>
    </div>
  );
}
