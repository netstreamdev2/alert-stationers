"use client";

import { COURIER_NAME, SHIPMENT_LABELS } from "@alert/core/courier";
import { formatDateTimeSA } from "@alert/core/time";
import type { Shipment } from "@alert/db/shipment";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { bookCourier, checkCourier } from "../actions";

const time = formatDateTimeSA;

/**
 * A courier order's parcel: book it once packed, then the tracking number, the waybill to print
 * and what the courier says. The courier's updates move the order on by themselves.
 */
export function Courier({
  orderId,
  number,
  packed,
  shipment,
  fromSet,
}: {
  orderId: string;
  number: string;
  packed: boolean;
  shipment: Shipment | null;
  /** Whether Settings names the store couriers collect from. */
  fromSet: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const live = shipment && shipment.status !== "failed" && shipment.status !== "cancelled";

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      {live ? (
        <>
          <div>
            <p className="text-[13px] text-muted">{COURIER_NAME} · tracking number</p>
            <p className="text-[24px] font-extrabold tracking-tight tabular-nums">{shipment.tracking_ref ?? "Booking…"}</p>
            <p className="mt-1 text-[14px] font-semibold">{SHIPMENT_LABELS[shipment.status]}</p>
            {shipment.service ? <p className="text-[13px] text-muted">{shipment.service}</p> : null}
            {shipment.problem ? (
              <p role="alert" className="mt-2 text-[13px] font-semibold text-error">
                {shipment.problem}
              </p>
            ) : null}
          </div>
          {shipment.provider === "mock" ? (
            <p className="text-[13px] text-muted">Pretend courier: nothing is really collected. It moves on every 2 minutes once checked.</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {shipment.tracking_ref ? (
              <a
                href={`/orders/${number}/waybill?s=${shipment.id}`}
                target="_blank"
                rel="noopener"
                className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-paper hover:bg-ink-soft"
              >
                Print waybill
              </a>
            ) : null}
            <Button variant="quiet" disabled={pending} onClick={() => run(() => checkCourier(shipment.id))}>
              {pending ? "Asking the courier…" : "Check now"}
            </Button>
          </div>
          {shipment.shipment_events.length ? (
            <ol className="space-y-2 border-t border-line pt-3">
              {shipment.shipment_events.map((e) => (
                <li key={`${e.at}-${e.status}`} className="text-[13px]">
                  <span className="font-semibold">{e.description}</span>
                  <span className="text-muted">
                    {" "}
                    · {time(e.at)}
                    {e.location ? ` · ${e.location}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          {shipment.checked_at ? <p className="text-[12px] text-muted">Last checked {time(shipment.checked_at)}</p> : null}
        </>
      ) : packed && !fromSet ? (
        <p className="text-[14px] text-ink-soft">
          Packed and ready. First choose the store The Courier Guy collects from, in{" "}
          <Link href="/settings" className="font-semibold text-ink underline underline-offset-4 hover:text-pink">
            Settings
          </Link>
          .
        </p>
      ) : packed ? (
        <>
          {shipment?.status === "failed" && shipment.problem ? (
            <p role="alert" className="text-[13px] font-semibold text-error">
              Last try: {shipment.problem}
            </p>
          ) : null}
          <p className="text-[14px] text-ink-soft">Packed and ready. Book {COURIER_NAME} to collect it, then print the waybill for the box.</p>
          <Button variant="ink" disabled={pending} onClick={() => run(() => bookCourier(orderId))}>
            {pending ? "Booking…" : shipment?.status === "failed" ? "Try booking again" : "Book courier"}
          </Button>
        </>
      ) : (
        <p className="text-[14px] text-ink-soft">Book the courier once the order is packed.</p>
      )}
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
