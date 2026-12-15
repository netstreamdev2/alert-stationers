"use client";

import { formatRand } from "@alert/core/money";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { ItemInfo } from "./packing";

export interface SheetItem {
  name: string;
  option: string | null;
  sku: string;
  barcode: string | null;
  shelf: string | null;
  /** Units to pick. */
  need: number;
  unitCents: number | null;
  /** Set when this is an alternative going in instead of the ordered item. */
  insteadOf: string | null;
  info: ItemInfo;
}

/**
 * A closer look at what to pick: every photo, the codes to match, and what it is. Frameless: the
 * whole screen turns to paper, with nothing boxed in. Esc, the close button or a tap outside the
 * content closes it.
 */
export function ItemSheet({ item, open, onClose }: { item: SheetItem; open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const { info } = item;
  const swatch = info.swatch && /^#[0-9a-fA-F]{6}$/.test(info.swatch) ? info.swatch : null;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="item-sheet-name"
      onClose={onClose}
      onClick={(e) => {
        // A tap on the paper itself (not on the content) closes it.
        if (e.target === e.currentTarget) onClose();
      }}
      className="item-sheet m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-paper/95 p-0 text-ink backdrop-blur-md backdrop:bg-transparent"
    >
      {open ? (
        <div className="mx-auto grid min-h-full max-w-5xl grid-cols-1 content-start gap-8 px-5 pb-16 pt-16 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-12 md:px-10 md:pt-20">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="fixed right-4 top-4 grid size-11 place-items-center rounded-full text-[22px] leading-none text-ink hover:bg-ink/[0.06] md:right-8 md:top-6"
          >
            ×
          </button>

          <Photos images={info.images} name={item.name} />

          <div className="min-w-0">
            {item.insteadOf ? (
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-pink">Instead of {item.insteadOf}</p>
            ) : info.brand ? (
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-pink">{info.brand}</p>
            ) : null}
            <h2 id="item-sheet-name" className="mt-2 text-[26px] font-extrabold leading-tight tracking-tight md:text-[32px]">
              {item.name}
            </h2>
            {item.option ? (
              <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold text-ink-soft">
                {swatch ? (
                  <span aria-hidden="true" className="size-4 rounded-[3px] ring-1 ring-ink/15" style={{ backgroundColor: swatch }} />
                ) : null}
                {item.option}
              </p>
            ) : null}

            <p className="mt-6 text-[15px] text-muted">
              Pick <span className="text-[28px] font-extrabold tabular-nums text-ink">{item.need}</span>
              {item.shelf ? (
                <>
                  {" "}
                  from shelf <span className="text-[20px] font-extrabold text-ink">{item.shelf}</span>
                </>
              ) : null}
            </p>

            <dl className="mt-6 divide-y divide-ink/10 border-y border-ink/10">
              <Fact label="SKU">
                <span className="font-mono text-[17px] font-bold tracking-wide">{item.sku}</span>
              </Fact>
              <Fact label="Barcode">
                {item.barcode ? (
                  <span className="font-mono text-[17px] font-bold tracking-[0.12em]">{item.barcode}</span>
                ) : (
                  <span className="text-muted">None on record</span>
                )}
              </Fact>
              {item.unitCents !== null ? <Fact label="Price each">{formatRand(item.unitCents)}</Fact> : null}
              {info.weightGrams ? (
                <Fact label="Weight">{info.weightGrams >= 1000 ? `${info.weightGrams / 1000} kg` : `${info.weightGrams} g`}</Fact>
              ) : null}
              {info.dimensions ? <Fact label="Size">{info.dimensions}</Fact> : null}
              {info.specs.map((s) => (
                <Fact key={s.label} label={s.label}>
                  {s.value}
                </Fact>
              ))}
            </dl>

            {info.description ? (
              <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{info.description}</p>
            ) : null}

            {info.storeUrl ? (
              <a
                href={info.storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex text-[14px] font-semibold text-ink underline decoration-ink/25 underline-offset-4 hover:decoration-ink"
              >
                See it on the store ↗
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-3 text-[15px]">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Swipe or step through the photos; thumbnails jump straight to one. */
function Photos({ images, name }: { images: string[]; name: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(images.length - 1, i));
    el.scrollTo({
      left: next * el.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  if (images.length === 0) {
    return (
      <div className="grid aspect-square place-items-center rounded-2xl bg-tint-sand text-[14px] font-semibold text-muted">
        No photo yet
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <div className="relative">
        <div
          ref={track}
          onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex aspect-square snap-x snap-mandatory overflow-x-auto rounded-2xl bg-tint-sand [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-roledescription="carousel"
          aria-label={`Photos of ${name}`}
        >
          {images.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- the store serves its own optimised WebP
            <img
              key={src}
              src={src}
              alt={i === 0 ? name : `${name}, photo ${i + 1}`}
              className="size-full shrink-0 snap-center object-contain p-6"
              aria-roledescription="slide"
            />
          ))}
        </div>
        {images.length > 1 ? (
          <>
            <StepButton side="left" disabled={at === 0} onClick={() => go(at - 1)} />
            <StepButton side="right" disabled={at >= images.length - 1} onClick={() => go(at + 1)} />
            <p aria-live="polite" className="absolute bottom-3 right-4 text-[12px] font-bold tabular-nums text-ink/60">
              {at + 1} / {images.length}
            </p>
          </>
        ) : null}
      </div>
      {images.length > 1 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-current={i === at}
              onClick={() => go(i)}
              className={cn(
                "size-16 shrink-0 overflow-hidden rounded-lg bg-tint-sand ring-2 transition-shadow",
                i === at ? "ring-ink" : "ring-transparent hover:ring-ink/25",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- the store serves its own optimised WebP */}
              <img src={src} alt="" className="size-full object-contain p-1" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function StepButton({ side, disabled, onClick }: { side: "left" | "right"; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-paper/85 text-[20px] font-bold leading-none text-ink transition-opacity hover:bg-paper disabled:pointer-events-none disabled:opacity-0",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      {side === "left" ? "‹" : "›"}
    </button>
  );
}
