import { COURIER_NAME, SHIPMENT_LABELS } from "@alert/core/courier";
import type { Shipment } from "@alert/db/shipment";
import { dateTimeSA } from "./order-details";

/**
 * The parcel, once the courier has it: tracking number and what the courier has said, newest
 * first. Flat on paper, like the rest of the order page.
 */
export function CourierTracking({ shipment }: { shipment: Shipment }) {
  return (
    <section aria-labelledby="courier-tracking" className="mt-10 border-y border-ink/10 py-8">
      <h2 id="courier-tracking" className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
        {COURIER_NAME}
      </h2>
      <p className="mt-2 text-[14px] text-muted">Tracking number</p>
      <p className="type-display text-[2rem] font-extrabold leading-none tabular-nums">{shipment.tracking_ref}</p>
      <p className="mt-3 text-[15px] font-semibold">{SHIPMENT_LABELS[shipment.status]}</p>
      {shipment.shipment_events.length > 0 ? (
        <ol className="mt-5 space-y-3 border-t border-ink/10 pt-5">
          {shipment.shipment_events.map((e) => (
            <li key={`${e.at}-${e.status}`} className="text-[14px]">
              <span className="font-semibold">{e.description}</span>
              <span className="block text-muted">
                {dateTimeSA(e.at)}
                {e.location ? ` · ${e.location}` : ""}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
