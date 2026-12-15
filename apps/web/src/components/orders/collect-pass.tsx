import { qrPath } from "@alert/core/qr";
import { addressLine, formatCollectCode, formatPhone, holdText, type Store } from "@alert/core/stores";
import type { CollectPassData } from "@/lib/collect-pass";

/**
 * The collection pass on the order page: the 8-digit code, the QR the store scans, where to go,
 * and the pass as a PDF to keep or print. Server-rendered for the order's owner only.
 */
export function CollectPassPanel({ orderNumber, pass, store }: { orderNumber: string; pass: CollectPassData; store: Store | null }) {
  const qr = qrPath(pass.qrText);
  const quiet = 4;
  const side = qr.size + quiet * 2;
  return (
    <section aria-labelledby="collect-pass" className="mt-10 border-y border-ink/10 py-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
        <svg
          viewBox={`${-quiet} ${-quiet} ${side} ${side}`}
          className="size-44 shrink-0 rounded-tile bg-sheet"
          shapeRendering="crispEdges"
          role="img"
          aria-label={`QR code for collecting order ${orderNumber}`}
        >
          {/* Ink on sheet white in both themes: scanners need dark modules on a light ground. */}
          <path d={qr.d} className="fill-on-sheet" />
        </svg>
        <div className="min-w-0">
          <h2 id="collect-pass" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
            Collection code
          </h2>
          <p className="type-display mt-1 text-[2.75rem] font-extrabold leading-none tabular-nums" aria-label={pass.code.split("").join(" ")}>
            {formatCollectCode(pass.code)}
          </p>
          {store ? (
            <p className="mt-3 text-[15px] font-semibold">
              {store.name}
              <span className="block font-normal text-muted">{addressLine(store)}</span>
            </p>
          ) : null}
          <p className="mt-3 max-w-md text-[14px] text-ink-soft">
            Show this code or the QR at the counter. Keep it to yourself: anyone with it can collect the order.
            {store ? ` ${holdText(store.holdDays)} once it’s ready.` : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={`/api/v1/orders/${orderNumber}/collect-pass`}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-paper transition-colors hover:bg-ink-soft"
            >
              Collection pass (PDF)
            </a>
            {store ? (
              <a
                href={`tel:${store.phone}`}
                className="inline-flex h-11 items-center rounded-full border border-ink/15 px-5 text-[14px] font-semibold tabular-nums hover:border-ink/40"
              >
                Call {formatPhone(store.phone)}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
