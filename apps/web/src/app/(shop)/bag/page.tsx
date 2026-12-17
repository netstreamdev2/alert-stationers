import { formatRand } from "@alert/core";
import { remoteNoteText } from "@alert/core/delivery";
import { orderMinimum } from "@alert/core/pricing";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BagLineRow } from "@/components/bag/bag-line-row";
import { BagRefresher } from "@/components/bag/bag-refresher";
import { FreeDeliveryNote } from "@/components/bag/free-delivery";
import { HoldTimer } from "@/components/bag/hold-timer";
import { OrderMinimumNote } from "@/components/bag/order-minimum";
import { ArrowRightIcon, ShieldCheckIcon } from "@/components/icons";
import { DeliveryRows } from "@/components/delivery/delivery-rows";
import { categoryTile } from "@/components/product/tile";
import { Ambient, ButtonLink } from "@/components/ui";
import { readBagState } from "@/lib/bag-store";
import { getCatalogue } from "@/lib/catalogue";
import { getDeliveryPricing, parcelsFor, priceDelivery } from "@/lib/delivery";
import { getMinOrderCents } from "@/lib/min-order";

export const metadata: Metadata = { title: "Your bag" };

export default function BagPage() {
  return (
    <div className="relative isolate">
      <Ambient />
      <div className="shell pb-28 pt-8 lg:pb-16 lg:pt-12">
        <Suspense fallback={<BagSkeleton />}>
          <BagContents />
        </Suspense>
      </div>
    </div>
  );
}

function BagSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your bag" className="animate-pulse">
      <div className="h-11 w-56 rounded-xl bg-ink/8" />
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="glass h-80 rounded-card" />
        <div className="glass h-72 rounded-card" />
      </div>
    </div>
  );
}

async function BagContents() {
  const [state, catalogue, minCents, pricing] = await Promise.all([readBagState(), getCatalogue(), getMinOrderCents(), getDeliveryPricing()]);
  const bag = catalogue.priceBag(state.lines, { held: true });
  // Under the minimum order, checkout gives way to "keep shopping" (the server refuses it anyway).
  const minimum = orderMinimum(bag.subtotalCents, minCents);
  // Courier delivery as checkout will charge it, before the address is known (an outlying address
  // adds its surcharge there). Collection is free, and checkout says so.
  const delivery = priceDelivery(pricing, bag.subtotalCents, await parcelsFor(state.lines), null);
  const totalCents = bag.subtotalCents + delivery.charge.totalCents;
  const remoteNote = remoteNoteText(delivery.remoteCents);

  if (bag.lines.length === 0) {
    return (
      <div className="glass mx-auto max-w-xl rounded-card px-6 py-14 text-center sm:px-12">
        <h1 className="type-display text-[2.25rem] font-extrabold leading-none sm:text-[2.75rem]">Your bag is empty</h1>
        <p className="mx-auto mt-4 max-w-[38ch] text-[16px] text-ink-soft">
          Start with your school&rsquo;s list and get the whole grade in one go, or browse the aisles.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/school-lists">Find your school list</ButtonLink>
          <ButtonLink href="/shop" variant="outline">
            Browse the shop
          </ButtonLink>
        </div>
      </div>
    );
  }

  const count = `${bag.count} ${bag.count === 1 ? "item" : "items"}`;
  // The phone bar's one line, short enough to sit beside its button; the notes above say the rest.
  // With a surcharge there's no "free delivery" to count down to (see freeDeliveryText).
  const surcharged = delivery.charge.heavyCents + delivery.charge.remoteCents > 0;
  const barText = !minimum.met
    ? `${formatRand(minimum.shortCents)} to checkout`
    : delivery.freeShortCents && delivery.charge.standardCents > 0 && !surcharged
      ? `${formatRand(delivery.freeShortCents)} to free delivery`
      : `${count} · with delivery`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h1 id="bag-title" className="type-display text-[2.5rem] font-extrabold leading-none sm:text-[3rem]">
          Your bag <span className="text-muted">({bag.count})</span>
        </h1>
        {state.holdsExpireAt ? <HoldTimer expiresAt={state.holdsExpireAt} /> : null}
      </div>
      <BagRefresher />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
        <section aria-labelledby="bag-title" className="glass rounded-card px-4 sm:px-7">
          <ul className="divide-y divide-ink/8">
            {bag.lines.map((line) => (
              <BagLineRow key={line.key} line={line} tintClass={categoryTile[line.category].tint} />
            ))}
          </ul>
        </section>

        <aside aria-labelledby="summary-title" className="lg:sticky lg:top-28 lg:self-start">
          <div className="glass rounded-card p-6 sm:p-7">
            <h2 id="summary-title" className="text-[17px] font-semibold">
              Order summary
            </h2>
            <dl className="mt-5 space-y-3 text-[15px]">
              <div className="flex justify-between gap-4">
                <dt className="text-ink-soft">Subtotal · {count}</dt>
                <dd className="font-semibold tabular-nums">{formatRand(bag.subtotalCents)}</dd>
              </div>
              <DeliveryRows charge={delivery.charge} />
            </dl>
            <p className="mt-2 text-[12px] leading-snug text-muted">
              Or collect in store for free.{remoteNote ? ` ${remoteNote}` : ""}
            </p>
            <div className="mt-5 flex items-baseline justify-between gap-4 border-t border-ink/10 pt-5">
              <p className="font-semibold">Total</p>
              <p className="type-display text-[2rem] font-extrabold leading-none tabular-nums">{formatRand(totalCents)}</p>
            </div>
            <p className="mt-1.5 text-right text-[12px] text-muted">Prices include VAT</p>
            {minimum.met ? (
              <FreeDeliveryNote
                shortCents={delivery.freeShortCents}
                freeFromCents={delivery.freeFromCents}
                charge={delivery.charge}
                className="mt-5 border-t border-ink/10 pt-5"
              />
            ) : (
              <OrderMinimumNote minimum={minimum} className="mt-5 border-t border-ink/10 pt-5" />
            )}
            {minimum.met ? (
              <ButtonLink href="/checkout" className="mt-6 h-14 w-full text-[16px]">
                Checkout
                <ArrowRightIcon className="size-[18px]" />
              </ButtonLink>
            ) : (
              <ButtonLink href="/shop" variant="outline" className="mt-6 h-14 w-full text-[16px]">
                Keep shopping
                <ArrowRightIcon className="size-[18px]" />
              </ButtonLink>
            )}
            <p className="mt-4 flex items-center justify-center gap-2 text-[13px] text-muted">
              <ShieldCheckIcon className="size-4 text-success" />
              Secure payment with PayFast
            </p>
          </div>
          <Link href="/shop" className="mt-4 hidden items-center justify-center gap-1.5 text-[14px] font-semibold text-ink-soft hover:text-ink lg:flex">
            Continue shopping
          </Link>
        </aside>
      </div>

      {/* Phones: the total and checkout stay in reach while scrolling the bag. */}
      <div className="glass-strong fixed inset-x-3 bottom-3 z-30 flex items-center justify-between gap-4 rounded-full py-2 pl-6 pr-2 shadow-lift lg:hidden">
        <div className="min-w-0">
          <p className="truncate text-[12px] text-muted">{barText}</p>
          <p className="text-[18px] font-bold leading-tight tabular-nums">{formatRand(totalCents)}</p>
        </div>
        {minimum.met ? (
          <ButtonLink href="/checkout" className="h-12 shrink-0">
            Checkout
            <ArrowRightIcon className="size-[18px]" />
          </ButtonLink>
        ) : (
          <ButtonLink href="/shop" variant="outline" className="h-12 shrink-0">
            Keep shopping
          </ButtonLink>
        )}
      </div>
    </>
  );
}
