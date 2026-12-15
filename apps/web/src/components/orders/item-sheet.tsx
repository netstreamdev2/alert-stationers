"use client";

import { formatRand } from "@alert/core/money";
import type { ItemDetails } from "@alert/core/orders";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface SheetItem {
  /** Small pink line above the name: "We couldn't find", "Instead, we can send". */
  eyebrow: string;
  name: string;
  /** Asset path saved with the order, for when the catalogue no longer has the item. */
  image?: string;
  priceCents?: number;
  note?: string;
  details?: ItemDetails;
}

/**
 * A closer look at an item: a sheet from the bottom on phones, a centred modal on wider screens (a
 * native <dialog>: focus stays inside, Escape
 * or a click above it closes). Every photo, what it is, its specs and description. Nothing leads out
 * of the order; an optional button acts on it ("Choose this one").
 */
export function ItemSheet({
  item,
  action,
  onClose,
}: {
  item: SheetItem | null;
  action?: { label: string; onClick: () => void };
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (item && !dialog.open) dialog.showModal();
    if (!item && dialog.open) dialog.close();
  }, [item]);

  const d = item?.details;
  const photos = (d && d.images.length > 0 ? d.images : item?.image ? [item.image] : []).filter((p) => p.startsWith("/"));
  const facts = d
    ? [
        ...d.specs,
        ...(d.dimensions ? [{ label: "Size", value: d.dimensions }] : []),
        ...(d.weightGrams ? [{ label: "Weight", value: d.weightGrams >= 1000 ? `${d.weightGrams / 1000} kg` : `${d.weightGrams} g` }] : []),
      ]
    : [];

  return (
    <dialog
      ref={ref}
      aria-labelledby="item-sheet-name"
      className="sheet"
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop targets the dialog itself.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {item ? (
        <div className="flex max-h-[88dvh] flex-col sm:max-h-[85dvh]">
          <div className="flex items-start gap-4 px-6 pb-3 pt-3">
            <span aria-hidden className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-ink/15 sm:hidden" />
            <div className="min-w-0 flex-1 pt-3 sm:pt-4">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-pink">
                {item.eyebrow}
                {d?.brand ? ` · ${d.brand}` : ""}
              </p>
              <h2 id="item-sheet-name" className="type-display mt-1 text-[1.5rem] font-extrabold leading-tight">
                {item.name}
              </h2>
              {d?.option ? (
                <p className="mt-1 flex items-center gap-2 text-[15px] font-semibold text-ink-soft">
                  {d.swatch ? (
                    <span aria-hidden className="size-4 rounded-[4px] border border-ink/10" style={{ backgroundColor: d.swatch }} />
                  ) : null}
                  {d.option}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 inline-flex h-10 items-center rounded-full px-3 text-[15px] font-bold text-ink-soft transition-colors hover:bg-ink/[0.06] hover:text-ink"
            >
              Close
            </button>
          </div>

          <div className="overflow-y-auto px-6 pb-8">
            <Photos photos={photos} name={item.name} />

            {item.priceCents !== undefined ? (
              <div className="mt-5">
                <p className="type-display text-[2rem] font-extrabold tabular-nums">{formatRand(item.priceCents)}</p>
                {item.note ? <p className="text-[15px] text-ink-soft">{item.note}</p> : null}
              </div>
            ) : null}

            {d?.description ? <p className="mt-5 max-w-prose text-[16px] leading-relaxed text-ink-soft">{d.description}</p> : null}

            {facts.length > 0 ? (
              <dl className="mt-5 divide-y divide-ink/10 border-y border-ink/10">
                {facts.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between gap-4 py-3 text-[15px]">
                    <dt className="text-muted">{f.label}</dt>
                    <dd className="text-right font-semibold">{f.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {action ? (
              <button
                type="button"
                onClick={action.onClick}
                className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-ink px-6 text-[16px] font-semibold text-paper transition-colors hover:bg-ink-soft"
              >
                {action.label}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

/** One big photo with thumbnails to switch; "2 / 4" says where you are. */
function Photos({ photos, name }: { photos: string[]; name: string }) {
  const [at, setAt] = useState(0);
  const shown = photos[Math.min(at, photos.length - 1)];
  if (!shown) {
    return (
      <div className="grid aspect-[4/3] place-items-center rounded-[var(--radius-tile)] bg-tint-sand text-[15px] font-semibold text-muted">
        No photo yet
      </div>
    );
  }
  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius-tile)] bg-tint-sand">
        <Image
          src={shown}
          alt={at === 0 ? name : `${name}, photo ${at + 1}`}
          fill
          sizes="(max-width: 640px) 100vw, 40rem"
          className="product-shot object-contain p-6"
        />
        {photos.length > 1 ? (
          <span className="absolute bottom-3 right-3 rounded-full bg-paper/90 px-2.5 py-1 text-[13px] font-bold tabular-nums text-ink-soft">
            {at + 1} / {photos.length}
          </span>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {photos.map((p, i) => (
            <button
              key={p}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === at}
              onClick={() => setAt(i)}
              className={cn(
                "relative size-16 shrink-0 overflow-hidden rounded-xl bg-tint-sand ring-2 ring-transparent transition",
                i === at && "ring-ink",
              )}
            >
              <Image src={p} alt="" fill sizes="64px" className="product-shot object-contain p-1" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
