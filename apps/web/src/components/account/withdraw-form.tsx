"use client";

import { formatRand } from "@alert/core/money";
import { useId, useState, useTransition } from "react";
import { withdrawFromWallet } from "@/app/actions/wallet";

/** Rands with two decimals, for the amount box ("145.00"). Cents stay integers until here. */
const asRands = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/**
 * Take money out of the wallet: the whole balance by default, or less. It goes back to how the
 * customer paid, which the database decides; there's nothing here to type a bank account into.
 */
export function WithdrawForm({ balanceCents }: { balanceCents: number }) {
  const id = useId();
  const [amount, setAmount] = useState(asRands(balanceCents));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="mt-5 max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        setDone(null);
        start(async () => {
          const result = await withdrawFromWallet({ amount });
          if (!result.ok) return setError(result.error);
          setDone(`On its way back to how you paid. ${formatRand(result.balanceCents)} left in your wallet.`);
          setAmount(asRands(result.balanceCents));
        });
      }}
    >
      <label htmlFor={id} className="text-[13px] font-semibold text-muted">
        Take out
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <span className="flex h-11 items-center rounded-full border border-ink/15 bg-paper px-4 focus-within:border-ink">
          <span aria-hidden className="text-[15px] font-semibold text-muted">
            R
          </span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={pending}
            className="w-28 bg-transparent pl-1 text-[15px] font-semibold tabular-nums outline-none"
          />
        </span>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send it back to me"}
        </button>
      </div>
      <p className="mt-2 text-[13px] text-muted">It goes back to the card or account you paid with for that order.</p>
      <p role="status" className="mt-2 min-h-5 text-[14px] font-semibold">
        {error ? <span className="text-error">{error}</span> : done}
      </p>
    </form>
  );
}
