"use client";

import {
  addressLine,
  formatPhone,
  holdText,
  openState,
  parsePhone,
  readyText,
  saClock,
  weekHours,
  type DayHours,
} from "@alert/core/stores";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/use-now";

/**
 * The store as shoppers will see it in the app's store drawer, updating as staff type. Distance and
 * travel time are the shopper's own, so they show as an example.
 */
export function ShopperPreview({
  name,
  street,
  suburb,
  city,
  postalCode,
  phone,
  hours,
  collectHours,
  readyHours,
  holdDays,
  note,
  collects,
}: {
  name: string;
  street: string;
  suburb: string;
  city: string;
  postalCode: string;
  phone: string;
  hours: DayHours[];
  collectHours: DayHours[];
  readyHours: number | null;
  holdDays: number | null;
  note: string;
  collects: boolean;
}) {
  // The clock only in the browser, so the server render and the first browser render agree.
  const now = useNow();
  const state = now === null ? null : openState(hours, now);
  const today = now === null ? -1 : saClock(now).weekday;
  const e164 = parsePhone(phone);
  const address = addressLine({ street, suburb: suburb || null, city, postalCode: postalCode || null });
  const sameHours = JSON.stringify(hours) === JSON.stringify(collectHours);

  return (
    <div className="rounded-card border border-line bg-sheet p-6 text-on-sheet">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-pink">Collect from</p>
      <p className={cn("type-display mt-1.5 text-[22px] font-extrabold leading-tight", !name && "text-muted")}>{name || "Store name"}</p>
      <p className={cn("mt-1 text-[13px]", address ? "text-muted" : "text-muted/60")}>{address || "The address shows here"}</p>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
        {state ? <span className={cn("font-bold", state.open ? "text-success" : "text-ink")}>{state.text}</span> : null}
        <span className="text-muted">· 4.2 km · 12 min drive</span>
        <span className="text-[11px] uppercase tracking-[0.1em] text-muted/80">example</span>
      </div>

      {!collects ? (
        <p className="mt-5 border-l-2 border-warning pl-3 text-[13px] font-semibold text-warning">
          Collection is switched off: shoppers don&apos;t see this store yet.
        </p>
      ) : null}

      <dl className="mt-5 space-y-1.5 border-t border-sheet-rule pt-4 text-[13px]">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Ready</dt>
          <dd className="text-right font-semibold">{readyHours ? readyText(readyHours) : "—"}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Kept for you</dt>
          <dd className="text-right font-semibold">{holdDays ? holdText(holdDays).replace("We keep it for ", "") : "—"}</dd>
        </div>
        {e164 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Phone</dt>
            <dd className="text-right font-semibold tabular-nums">{formatPhone(e164)}</dd>
          </div>
        ) : null}
      </dl>

      <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted">
        {sameHours ? "Open and collection hours" : "Collection hours"}
      </p>
      <ul className="mt-2 space-y-1 text-[13px]">
        {weekHours(collectHours).map((d) => (
          <li key={d.weekday} className={cn("flex justify-between", d.weekday === today ? "font-bold text-ink" : "text-muted")}>
            <span>{d.day}</span>
            <span className="tabular-nums">{d.text}</span>
          </li>
        ))}
      </ul>

      {note ? (
        <div className="mt-5 border-l-2 border-ink pl-3">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted">When you collect</p>
          <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed">{note}</p>
        </div>
      ) : null}
    </div>
  );
}
