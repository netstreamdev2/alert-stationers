import { COURIER_NAME, courierTrackingUrl } from "@alert/core/courier";
import { trackingView } from "@alert/core/tracking";
import type { Shipment } from "@alert/db/shipment";
import { ArrowRightIcon, ArrowUpRightIcon } from "@/components/icons";
import { ButtonLink } from "@/components/ui";

/** The parcel on the order page: when it arrives, the latest news, and the way to its tracking page. */
export function CourierTracking({ shipment, orderNumber, nowMs }: { shipment: Shipment; orderNumber: string; nowMs: number }) {
  const view = trackingView(shipment, nowMs);
  const latest = view.days[0]?.events[0];
  // Only a real booking has a number the courier's own page knows (not the pretend courier).
  const track = shipment.provider === "shiplogic" ? courierTrackingUrl(shipment.tracking_ref) : null;
  return (
    <section aria-labelledby="courier-tracking" className="mt-10 border-t border-ink/10 pt-8">
      <h2 id="courier-tracking" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
        Your parcel
      </h2>
      <p className="mt-3 text-[14px] text-muted">{view.eyebrow === "Your parcel" ? COURIER_NAME : view.eyebrow}</p>
      <p className="type-display text-[1.75rem] font-extrabold leading-tight">{view.headline}</p>
      {latest ? (
        <p className="mt-2 text-[15px] text-ink-soft">
          {latest.text}
          <span className="text-muted">
            {" · "}
            {view.days[0]!.day} {latest.time}
          </span>
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <ButtonLink href={`/orders/${orderNumber}/tracking`}>
          Track your parcel
          <ArrowRightIcon className="size-[18px]" />
        </ButtonLink>
        {track ? (
          <a href={track} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold underline-offset-4 hover:underline">
            Track on {COURIER_NAME}
            <ArrowUpRightIcon className="size-4" />
            <span className="sr-only">(opens their website)</span>
          </a>
        ) : null}
      </div>
    </section>
  );
}
