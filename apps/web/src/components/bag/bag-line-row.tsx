"use client";

// Client component: light entry points only.
import type { PricedLine } from "@alert/core";
import { formatRand } from "@alert/core/money";
import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { updateBagLine } from "@/app/actions/bag";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

/** One bag line. Every change goes to the server, which re-holds the stock and re-prices the bag. */
export function BagLineRow({ line, tintClass }: { line: PricedLine; tintClass: string }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const setQty = (qty: number) =>
    startTransition(async () => {
      const result = await updateBagLine(line.key, qty);
      setNote(result.ok ? (result.message ?? null) : result.error);
    });
  const step =
    "inline-flex size-9 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 hover:bg-ink/8 active:scale-90 disabled:pointer-events-none disabled:opacity-30";
  const atMax = line.qty >= line.maxQty;

  return (
    <li className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-5 transition-opacity sm:gap-6 sm:py-6", pending && "opacity-60")}>
      <Link
        href={`/product/${line.slug}`}
        className={cn("relative size-24 shrink-0 overflow-hidden rounded-tile ring-1 ring-inset ring-ink/5 sm:size-28", tintClass)}
      >
        {line.image ? (
          <Image src={line.image} alt="" fill sizes="112px" className="product-shot object-contain p-2.5" />
        ) : (
          <span aria-hidden="true" className="absolute inset-x-2.5 bottom-2.5 text-[13px] font-semibold leading-tight text-ink/70">
            {line.name.split(",")[0]}
          </span>
        )}
      </Link>

      <div className="flex min-w-0 flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href={`/product/${line.slug}`} className="block text-[16px] font-semibold leading-snug hover:text-pink">
              {line.name}
            </Link>
            <p className="mt-0.5 text-[13px] text-muted">
              {line.brand}
              {line.optionLabel ? ` · ${line.optionLabel}` : ""}
            </p>
          </div>
          <p className="shrink-0 text-[17px] font-bold tabular-nums">{formatRand(line.lineTotalCents)}</p>
        </div>

        <p className="mt-1 text-[13px] tabular-nums text-muted">
          {line.qty > 1 ? `${formatRand(line.unitPriceCents)} each` : null}
          {line.bulkApplied ? <span className="font-semibold text-pink"> · bulk price, was {formatRand(line.regularUnitPriceCents)}</span> : null}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-3">
          <div className="glass-strong flex h-11 items-center rounded-full px-1" role="group" aria-label={`Quantity of ${line.name}`}>
            <button type="button" className={step} onClick={() => setQty(line.qty - 1)} disabled={pending} aria-label={line.qty === 1 ? `Remove ${line.name}` : "One fewer"}>
              <MinusIcon className="size-4" />
            </button>
            <output aria-live="polite" className="w-9 text-center text-[15px] font-semibold tabular-nums">
              {line.qty}
            </output>
            <button type="button" className={step} onClick={() => setQty(line.qty + 1)} disabled={pending || atMax} aria-label="One more">
              <PlusIcon className="size-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setQty(0)}
            disabled={pending}
            className="text-[13px] font-semibold text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
          >
            Remove
          </button>
        </div>
        {note ? (
          <p role="status" className="mt-2 text-[13px] font-semibold text-warning">
            {note}
          </p>
        ) : atMax ? (
          <p className="mt-2 text-[12px] text-muted">That&rsquo;s the most you can add of this one.</p>
        ) : null}
      </div>
    </li>
  );
}
