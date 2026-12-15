"use client";

import { addressLine, openState, readyText } from "@alert/core/stores";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Status } from "@/components/form";
import { StoreMap } from "@/components/store-map";
import { cn } from "@/lib/cn";
import type { AdminStore } from "@/lib/stores";
import { useNow } from "@/lib/use-now";

/** Every store on the KZN map beside the list. Choosing one in either place points it out in the other. */
export function StoresOverview({ stores, justSaved }: { stores: AdminStore[]; justSaved: string | null }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(justSaved);
  const saved = stores.find((s) => s.id === justSaved);
  // Fly to the saved store once: a stable value, so re-renders (hovering a row) don't fly again.
  const savedLat = saved?.lat ?? null;
  const savedLng = saved?.lng ?? null;
  const focus = useMemo(
    () => (savedLat !== null && savedLng !== null ? { lat: savedLat, lng: savedLng, zoom: 13 } : null),
    [savedLat, savedLng],
  );
  // The "just saved" mark shows for a few seconds, then the address goes back to plain /stores.
  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => router.replace("/stores", { scroll: false }), 5000);
    return () => clearTimeout(t);
  }, [justSaved, router]);
  const now = useNow();
  const placed = stores.filter((s) => s.lat !== null && s.lng !== null);

  return (
    <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <ul className="divide-y divide-line border-y border-line lg:order-1">
        {stores.map((s) => {
          const hours = s.hours.filter((h) => h.kind === "open");
          const state = now === null ? null : openState(hours, now);
          const missing = !s.lat ? "No pin on the map" : !s.phone ? "No phone number" : null;
          return (
            <li key={s.id} id={`store-${s.id}`}>
              <Link
                href={`/stores/${s.code}`}
                onMouseEnter={() => setSelected(s.id)}
                onFocus={() => setSelected(s.id)}
                className={cn(
                  "-mx-3 block rounded-xl px-3 py-4 transition-colors hover:bg-ink/[0.04]",
                  selected === s.id && "bg-ink/[0.04]",
                  s.id === justSaved && "bg-success/[0.08] hover:bg-success/[0.1]",
                )}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-2 text-[16px] font-bold">
                    {s.name}
                    {s.id === justSaved ? (
                      <span className="inline-flex items-center gap-1 text-[13px] font-bold text-success">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="size-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="tick-in" />
                        </svg>
                        Saved
                      </span>
                    ) : null}
                  </span>
                  {!s.active ? (
                    <Status tone="muted">Closed for now</Status>
                  ) : s.collects ? (
                    <Status tone="good">Collection on</Status>
                  ) : (
                    <Status tone="muted">No collection</Status>
                  )}
                </span>
                <span className="mt-0.5 block text-[13px] text-muted">
                  {s.street && s.city
                    ? addressLine({ street: s.street, suburb: s.suburb, city: s.city, postalCode: s.postalCode })
                    : "No address yet"}
                </span>
                <span className="mt-1.5 flex flex-wrap gap-x-3 text-[13px]">
                  {state ? <span className={cn("font-semibold", state.open ? "text-success" : "text-ink")}>{state.text}</span> : null}
                  {s.collects && s.readyHours ? <span className="text-muted">{readyText(s.readyHours)}</span> : null}
                  {missing ? <span className="font-semibold text-warning">{missing}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="lg:order-2">
        <StoreMap
          pins={placed.map((s) => ({ id: s.id, lat: s.lat!, lng: s.lng!, label: s.name }))}
          selected={selected}
          focus={focus}
          onSelect={(id) => {
            setSelected(id);
            document.getElementById(`store-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}
          className="h-[24rem] rounded-card lg:sticky lg:top-6 lg:h-[calc(100dvh-8rem)]"
        />
      </div>
    </div>
  );
}
