import { COURIER_NAME, courierTrackingUrl } from "@alert/core/courier";
import { PARCEL_STAGES, trackingView } from "@alert/core/tracking";
import type { Shipment } from "@alert/db/shipment";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRightIcon, ChevronRightIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import type { ShopperOrder } from "@/lib/orders";
import { CopyNumber } from "./copy-number";
import { Logbook } from "./logbook";
import { ParcelWatch } from "./parcel-watch";
import { RouteDrawing } from "./route-drawing";

/** When it arrives, where it is, what has happened and how to reach the courier. */
export function ParcelTracking({ order, shipment, live }: { order: Pick<ShopperOrder, "id" | "address" | "contact" | "readAtMs">; shipment: Shipment; live: boolean }) {
  const view = trackingView(shipment, order.readAtMs);
  const track = shipment.provider === "shiplogic" ? courierTrackingUrl(shipment.tracking_ref) : null;
  const next = PARCEL_STAGES[view.stage + 1];
  const town = order.address?.city;
  return (
    <>
      <header aria-live="polite">
        <p className={cn("text-[14px] font-semibold", view.tone === "held" ? "text-warning" : view.tone === "done" ? "text-success" : "text-pink")}>{view.eyebrow}</p>
        <h1 className="type-display mt-1 text-[2.375rem] font-extrabold leading-[1.02] sm:text-[3.5rem] lg:text-[4rem]">{view.headline}</h1>
        {view.note ? <p className="mt-3 max-w-[52ch] text-[15px] text-ink-soft">{view.note}</p> : null}
      </header>

      {/* Edge to edge on phones; flat colour, no box. */}
      <figure className="-mx-4 mt-7 bg-tint-sky px-2 pb-5 pt-2 sm:-mx-6 sm:px-6 sm:pt-7 lg:mx-0 lg:px-4">
        <RouteDrawing drawn={view.drawn} before={view.drawnBefore} tone={view.tone} />
        <figcaption className="mt-1 flex items-start justify-between gap-6 px-3">
          <span>
            <span className="block text-[12px] text-ink-soft">From</span>
            <span className="block text-[17px] font-bold leading-tight">{view.from ?? "Our store"}</span>
          </span>
          <span className="text-right">
            <span className="block text-[12px] text-ink-soft">To you in</span>
            <span className="block text-[17px] font-bold leading-tight">{town}</span>
          </span>
        </figcaption>
      </figure>

      <ol aria-label="Progress" className="mt-5 hidden grid-cols-5 gap-3 sm:grid">
        {PARCEL_STAGES.map((stage, i) => (
          <li key={stage} aria-current={i === view.stage ? "step" : undefined} className={cn("border-t-[3px] pt-2.5 text-[14px] leading-snug", i <= view.stage ? "border-pink" : "border-ink/12 text-muted", i === view.stage && "font-bold")}>
            {stage}
            <span className="sr-only">{i < view.stage ? " (done)" : i === view.stage ? " (now)" : " (to come)"}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 flex items-baseline justify-between gap-4 text-[14px] sm:hidden">
        <span className="font-bold">
          <span className="sr-only">Now: </span>
          {PARCEL_STAGES[view.stage]}
        </span>
        {next ? <span className="text-muted">Next: {next}</span> : null}
      </p>
      <div className="mt-1 sm:mt-3">
        <ParcelWatch number={order.id} checkedAt={shipment.checked_at} active={live} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-10 border-t border-ink/10 pt-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <section aria-labelledby="journey">
          <h2 id="journey" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
            The journey so far
          </h2>
          <Logbook days={view.days} />
        </section>

        <aside aria-labelledby="parcel" className="border-t border-ink/10 pt-8 xl:border-l xl:border-t-0 xl:pl-10 xl:pt-0">
          <h2 id="parcel" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
            Your parcel
          </h2>
          <p className="mt-4 text-[13px] text-muted">Tracking number</p>
          <CopyNumber value={shipment.tracking_ref ?? ""} />
          <dl className="mt-5 divide-y divide-ink/10 border-y border-ink/10 text-[14px]">
            <Fact term="Courier">{COURIER_NAME}</Fact>
            {shipment.service ? <Fact term="Service">{shipment.service}</Fact> : null}
            {shipment.parcels > 0 ? <Fact term="Boxes">{shipment.parcels}</Fact> : null}
            {order.address ? (
              <Fact term="Going to">
                {order.contact.name}
                <span className="block font-normal text-muted">
                  {order.address.street}, {order.address.suburb}, {order.address.city}, {order.address.postalCode}
                </span>
              </Fact>
            ) : null}
          </dl>
          {track ? (
            <a href={track} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 border-b border-ink/10 py-4 text-[15px] font-semibold hover:text-pink">
              See it on {COURIER_NAME}
              <ArrowUpRightIcon className="size-4 shrink-0 text-ink/30" />
              <span className="sr-only">(opens their website)</span>
            </a>
          ) : null}
          <Link href="/account/help" className="flex items-center justify-between gap-3 border-b border-ink/10 py-4 text-[15px] font-semibold hover:text-pink">
            Need help with this delivery?
            <ChevronRightIcon className="size-4 shrink-0 text-ink/30" />
          </Link>
        </aside>
      </div>
    </>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6 py-3">
      <dt className="shrink-0 text-muted">{term}</dt>
      <dd className="min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}
