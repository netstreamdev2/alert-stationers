import { formatRand } from "@alert/core/money";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading } from "@/components/account/account-page";
import { WithdrawForm } from "@/components/account/withdraw-form";
import { dateTimeSA } from "@/components/orders/order-details";
import { Label } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { cn } from "@/lib/cn";
import { readWallet, type WalletEntry } from "@/lib/wallet";

export const metadata: Metadata = { title: "Wallet", robots: { index: false, follow: false } };

export default function WalletPage() {
  return (
    <div>
      <AccountHeader
        title="Wallet"
        lead="When we swap a missing item for one that costs less, the difference lands here instead of a small refund. Use it at checkout, or take it out whenever you like: it goes back to how you paid."
      />
      <Suspense fallback={<AccountLoading />}>
        <WalletBody />
      </Suspense>
    </div>
  );
}

const TITLES: Record<WalletEntry["kind"], string> = {
  credit: "Difference from a swapped item",
  withdrawal: "Taken out",
  reversal: "Swap undone",
  spend: "Paid towards an order",
  return: "Back in your wallet",
};

async function WalletBody() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/credits");
  const wallet = await readWallet();
  return (
    <>
      <section aria-labelledby="balance" className="mt-8 border-t border-ink/10 pt-6">
        <Label>In your wallet</Label>
        <p id="balance" className="type-display mt-2 text-[2.75rem] font-extrabold leading-none tabular-nums">
          {formatRand(wallet.balanceCents)}
        </p>
        {wallet.balanceCents > 0 ? (
          <WithdrawForm balanceCents={wallet.balanceCents} />
        ) : (
          <p className="mt-2 text-[14px] text-muted">Nothing in it right now.</p>
        )}
      </section>

      <section aria-labelledby="history" className="mt-10">
        <h2 id="history" className="text-[13px] font-extrabold uppercase tracking-[0.1em] text-pink">
          History
        </h2>
        {wallet.entries.length === 0 ? (
          <p className="mt-3 border-t border-ink/10 pt-4 text-[15px] text-muted">
            No money in or out yet. If an item you ordered runs out and you pick a cheaper one instead, the difference shows up here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-ink/10 border-y border-ink/10">
            {wallet.entries.map((e) => (
              <li key={e.id} className="flex items-start gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{TITLES[e.kind]}</p>
                  <p className="text-[14px] text-ink-soft">{e.note}</p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {dateTimeSA(e.at)}
                    {e.orderNumber ? (
                      <>
                        {" · "}
                        <Link href={`/orders/${e.orderNumber}`} className="underline decoration-ink/30 underline-offset-2 hover:text-ink">
                          {e.orderNumber}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <p className={cn("shrink-0 text-[16px] font-bold tabular-nums", e.cents > 0 ? "text-success" : "text-ink")}>
                  {e.cents > 0 ? "+" : "−"}
                  {formatRand(Math.abs(e.cents))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
