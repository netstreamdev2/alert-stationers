"use client";

import {
  addressLine,
  byDistance,
  formatKm,
  formatMinutes,
  formatPhone,
  holdText,
  openState,
  readyText,
  saClock,
  weekHours,
  type Point,
  type Store,
  type StoreRoute,
} from "@alert/core/stores";
import { useMemo, useState, useTransition } from "react";
import { routeToStoreAction } from "@/app/actions/stores";
import { ShopperStoreMap, type StorePin } from "@/components/stores/store-map";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/use-now";

type Locating = { state: "idle" } | { state: "asking" } | { state: "found"; point: Point } | { state: "failed"; message: string };

/**
 * Choosing the store to collect from on the website: the stores on a map and as a list (nearest
 * first once the shopper shares where they are), and the chosen store's details underneath: the
 * way there by road, drawn in pink, its hours, and how soon an order is ready and how long it's kept.
 */
export function StorePicker({
  stores,
  value,
  onChange,
  error,
}: {
  stores: Store[];
  value: string | null;
  onChange: (id: string) => void;
  error?: string;
}) {
  const now = useNow();
  const [locating, setLocating] = useState<Locating>({ state: "idle" });
  const [routes, setRoutes] = useState<Record<string, StoreRoute | string>>({});
  const [routing, startRouting] = useTransition();

  const me = locating.state === "found" ? locating.point : null;
  const listed = useMemo(() => (me ? byDistance(stores, me) : stores.map((s) => ({ ...s, km: null as number | null }))), [stores, me]);
  const nearestId = me && listed.length > 1 ? listed[0]!.id : null;
  const chosen = listed.find((s) => s.id === value) ?? null;
  const pins: StorePin[] = useMemo(() => stores.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name })), [stores]);
  const route = chosen ? routes[chosen.id] : undefined;

  function findRoute(storeId: string, from: Point | null) {
    if (!from || routes[storeId]) return;
    startRouting(async () => {
      const result = await routeToStoreAction({ storeId, from });
      setRoutes((r) => ({ ...r, [storeId]: result.ok ? result.route : result.error }));
    });
  }

  function choose(id: string) {
    onChange(id);
    findRoute(id, me);
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setLocating({ state: "failed", message: "This browser can’t share your location." });
      return;
    }
    setLocating({ state: "asking" });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        // About 10 m: enough to sort the stores and find the way, and no more precise than that.
        const point = { lat: Math.round(position.coords.latitude * 1e4) / 1e4, lng: Math.round(position.coords.longitude * 1e4) / 1e4 };
        setLocating({ state: "found", point });
        const nearest = byDistance(stores, point)[0];
        if (!value && nearest) onChange(nearest.id);
        const target = value ?? nearest?.id;
        if (target) findRoute(target, point);
      },
      (e) =>
        setLocating({
          state: "failed",
          message: e.code === e.PERMISSION_DENIED ? "Location is blocked for this site. You can still pick a store from the list." : "We couldn’t tell where you are just now.",
        }),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }

  if (stores.length === 0) {
    return (
      <p className="mt-4 text-[15px] text-ink-soft">
        No stores are taking collections right now. Please choose delivery instead.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="relative h-64 overflow-hidden rounded-tile border border-ink/10 sm:h-80">
        <ShopperStoreMap
          className="h-full w-full"
          pins={pins}
          selected={value}
          onSelect={choose}
          me={me}
          route={route && typeof route !== "string" ? route.line : null}
          padding={{ top: 40, bottom: 40, left: 40, right: 40 }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {locating.state === "found" ? (
          <p className="text-[13px] text-muted">Nearest first. Your location isn&rsquo;t stored.</p>
        ) : (
          <button
            type="button"
            onClick={locate}
            disabled={locating.state === "asking"}
            className="text-[14px] font-semibold text-pink underline-offset-4 hover:underline disabled:opacity-60"
          >
            {locating.state === "asking" ? "Finding where you are…" : "Show my closest store"}
          </button>
        )}
        {locating.state === "failed" ? <p className="text-[13px] text-muted">{locating.message}</p> : null}
      </div>

      <fieldset aria-describedby={error ? "store-error" : undefined}>
        <legend className="sr-only">Store to collect from</legend>
        <ul className="divide-y divide-ink/10 border-y border-ink/10">
          {listed.map((s) => {
            const state = now ? openState(s.hours, now) : null;
            const selected = s.id === value;
            return (
              <li key={s.id}>
                <label className={cn("flex cursor-pointer items-center gap-4 py-3.5 transition-colors", selected ? "" : "hover:bg-ink/[0.03]")}>
                  <input
                    type="radio"
                    name="store"
                    value={s.id}
                    checked={selected}
                    onChange={() => choose(s.id)}
                    className="size-5 shrink-0 accent-[var(--pink)]"
                  />
                  <span className="min-w-0 flex-1">
                    {s.id === nearestId ? (
                      <span className="block text-[11px] font-extrabold uppercase tracking-[0.14em] text-pink">Nearest</span>
                    ) : null}
                    <span className="block text-[15px] font-semibold">{s.name}</span>
                    <span className="block truncate text-[13px] text-muted">{addressLine(s)}</span>
                    {state ? (
                      <span className={cn("block text-[13px] font-semibold", state.open ? "text-success" : "text-ink-soft")}>{state.text}</span>
                    ) : null}
                  </span>
                  {s.km !== null ? <span className="shrink-0 text-[15px] font-bold tabular-nums">{formatKm(s.km)}</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {error ? (
        <p id="store-error" role="alert" className="text-[13px] font-medium text-error">
          {error}
        </p>
      ) : null}

      {chosen ? <ChosenStore store={chosen} now={now} route={route} routing={routing} hasLocation={me !== null} /> : null}
    </div>
  );
}

function ChosenStore({
  store,
  now,
  route,
  routing,
  hasLocation,
}: {
  store: Store;
  now: number;
  route: StoreRoute | string | undefined;
  routing: boolean;
  hasLocation: boolean;
}) {
  const sameHours = JSON.stringify(store.hours) === JSON.stringify(store.collectHours);
  const today = now ? saClock(now).weekday : -1;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}`;
  return (
    <div className="grid grid-cols-1 gap-6 pt-2 sm:grid-cols-2">
      <div className="space-y-4">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-pink">Collecting from</p>
          <p className="type-display mt-1 text-[1.25rem] font-extrabold">{store.name}</p>
          <p className="text-[14px] text-muted">{addressLine(store)}</p>
        </div>
        <div aria-live="polite">
          {route && typeof route !== "string" ? (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="type-display text-[1.75rem] font-extrabold tabular-nums">{formatMinutes(route.minutes)}</span>
              <span className="text-[15px] font-semibold text-ink-soft tabular-nums">&middot; {formatKm(route.km)} by road</span>
            </p>
          ) : routing ? (
            <p className="text-[14px] text-muted">Finding the way by road&hellip;</p>
          ) : typeof route === "string" ? (
            <p className="text-[14px] text-muted">{route}</p>
          ) : !hasLocation ? (
            <p className="text-[14px] text-muted">Share your location to see the way there and the driving time.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center rounded-full border border-ink/15 px-4 text-[14px] font-semibold hover:border-ink/40"
          >
            Directions
          </a>
          <a
            href={`tel:${store.phone}`}
            className="inline-flex h-10 items-center rounded-full border border-ink/15 px-4 text-[14px] font-semibold tabular-nums hover:border-ink/40"
          >
            Call {formatPhone(store.phone)}
          </a>
        </div>
        <dl className="space-y-3 border-t border-ink/10 pt-4 text-[14px]">
          <div>
            <dt className="font-semibold">{readyText(store.readyHours)}</dt>
            <dd className="text-muted">We&rsquo;ll tell you as soon as it&rsquo;s ready to collect.</dd>
          </div>
          <div>
            <dt className="font-semibold">{holdText(store.holdDays)}</dt>
            <dd className="text-muted">Come in any time during collection hours, with your order number.</dd>
          </div>
          {store.collectNote ? (
            <div>
              <dt className="font-semibold">When you get there</dt>
              <dd className="text-muted">{store.collectNote}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      <div className="space-y-5">
        <Hours title={sameHours ? "Opening and collection hours" : "Collection hours"} hours={store.collectHours} today={today} />
        {!sameHours ? <Hours title="Store hours" hours={store.hours} today={today} /> : null}
      </div>
    </div>
  );
}

function Hours({ title, hours, today }: { title: string; hours: Store["hours"]; today: number }) {
  return (
    <div>
      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted">{title}</h3>
      <dl className="mt-2 text-[14px]">
        {weekHours(hours).map((d) => (
          <div key={d.weekday} className={cn("flex justify-between border-b border-ink/10 py-1.5", d.weekday === today ? "font-bold" : "text-ink-soft")}>
            <dt>
              {d.day}
              {d.weekday === today ? <span className="sr-only">, today</span> : null}
            </dt>
            <dd className={cn("tabular-nums", d.text === "Closed" && "text-muted")}>{d.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
