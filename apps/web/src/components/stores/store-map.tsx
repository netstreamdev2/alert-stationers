"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { colors } from "@alert/tokens";
import { DURBAN, KZN_BOUNDS, MAP_STYLE, mapPaint } from "@alert/tokens/map";
// The ES-module build: the package main file is a UMD bundle that exports nothing when bundled as a module.
import type { GeoJSONSource, LngLatBoundsLike, Map as MapboxMap, Marker } from "mapbox-gl/esm";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/** Public by design (Mapbox "pk." tokens are meant for browsers); restricted to our sites in the Mapbox account. */
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface StorePin extends MapPoint {
  id: string;
  label: string;
}

/** Room the map keeps clear around what it frames, for a drawer or a header laid over it. */
export interface MapPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const ROUTE = "store-route";
const NO_PADDING: MapPadding = { top: 24, bottom: 24, left: 24, right: 24 };

/**
 * The shopper's store map: KwaZulu-Natal in our colours, a pink pin per collection store, a navy
 * dot where the shopper is (if they shared it), and the road route to the chosen store drawn in
 * pink, like a ride-hailing app. Frames whatever matters: the route, else the shopper and the
 * nearest stores, else every store. Mapbox loads only in the browser.
 */
export function ShopperStoreMap({
  pins,
  selected = null,
  onSelect,
  me = null,
  route = null,
  padding = NO_PADDING,
  scheme,
  className,
  onReady,
}: {
  pins: StorePin[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  me?: MapPoint | null;
  /** [lng, lat] pairs, as the route API returns them. */
  route?: [number, number][] | null;
  padding?: MapPadding;
  /** Force a colour scheme (the app says which it uses); otherwise the browser's. */
  scheme?: "light" | "dark";
  className?: string;
  onReady?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const meMarker = useRef<Marker | null>(null);
  const lib = useRef<typeof import("mapbox-gl/esm") | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onSelectRef = useRef(onSelect);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onSelectRef.current = onSelect;
    onReadyRef.current = onReady;
  });

  // Create the map once (and again if the colour scheme changes).
  useEffect(() => {
    if (!TOKEN || !box.current) return;
    let cancelled = false;
    const pinsNow = markers.current;
    void import("mapbox-gl/esm")
      .then((mapboxgl) => {
        if (cancelled || !box.current) return;
        lib.current = mapboxgl;
        const dark = scheme ? scheme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
        const palette = dark ? colors.dark : colors.light;
        const m = new mapboxgl.Map({
          container: box.current,
          accessToken: TOKEN,
          style: MAP_STYLE,
          bounds: KZN_BOUNDS,
          fitBoundsOptions: { padding: 24 },
          maxBounds: [
            [KZN_BOUNDS[0] - 4, KZN_BOUNDS[1] - 3],
            [KZN_BOUNDS[2] + 4, KZN_BOUNDS[3] + 3],
          ],
          attributionControl: true,
          dragRotate: false,
          pitchWithRotate: false,
        });
        m.touchZoomRotate.disableRotation();
        m.on("style.load", () => {
          for (const layer of m.getStyle()?.layers ?? []) {
            const change = mapPaint(layer, palette);
            if (!change) continue;
            try {
              if (change.hidden) m.setLayoutProperty(layer.id, "visibility", "none");
              for (const [key, value] of Object.entries(change.paint ?? {})) m.setPaintProperty(layer.id, key as never, value as never);
            } catch {
              // A layer that doesn't take this paint property is left as Mapbox drew it.
            }
          }
          // The route: a paper casing under a pink line, so it reads on any street colour.
          m.addSource(ROUTE, { type: "geojson", lineMetrics: true, data: { type: "FeatureCollection", features: [] } });
          m.addLayer({
            id: `${ROUTE}-casing`,
            type: "line",
            source: ROUTE,
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": palette.surface, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 5, 14, 10] },
          });
          m.addLayer({
            id: ROUTE,
            type: "line",
            source: ROUTE,
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              // The brighter pink on dark streets, where the brand pink sinks in.
              "line-color": dark ? palette.pinkBright : palette.brand,
              "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 14, 6],
              "line-trim-offset": [0, 0],
            },
          });
          setReady(true);
          onReadyRef.current?.();
        });
        m.on("error", (e) => {
          // Tiles that fail now and then are normal on a weak connection; a refused token or style isn't.
          const status = (e.error as { status?: number } | undefined)?.status;
          if (status === 401 || status === 403 || !m.isStyleLoaded()) setFailed(true);
        });
        map.current = m;
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      pinsNow.clear();
      meMarker.current = null;
      setReady(false);
    };
  }, [scheme]);

  // The store pins.
  useEffect(() => {
    const m = map.current;
    const mapboxgl = lib.current;
    if (!ready || !m || !mapboxgl) return;
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      let marker = markers.current.get(p.id);
      if (!marker) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "store-pin";
        el.innerHTML = '<span class="store-pin-head"></span><span class="store-pin-label"></span>';
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current?.(p.id);
        });
        marker = new mapboxgl.Marker({ element: el, anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m);
        // Mapbox marks markers as images; this one is a button.
        el.setAttribute("role", "button");
        markers.current.set(p.id, marker);
      }
      marker.setLngLat([p.lng, p.lat]);
      const el = marker.getElement();
      el.setAttribute("aria-label", p.label);
      el.setAttribute("aria-pressed", String(p.id === selected));
      (el.querySelector(".store-pin-label") as HTMLElement).textContent = p.label;
      el.classList.toggle("is-selected", p.id === selected);
    }
    for (const [id, marker] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
  }, [pins, selected, ready]);

  // Where the shopper is.
  useEffect(() => {
    const m = map.current;
    const mapboxgl = lib.current;
    if (!ready || !m || !mapboxgl) return;
    if (!me) {
      meMarker.current?.remove();
      meMarker.current = null;
      return;
    }
    if (!meMarker.current) {
      const el = document.createElement("div");
      el.className = "me-dot";
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", "You are here");
      meMarker.current = new mapboxgl.Marker({ element: el }).setLngLat([me.lng, me.lat]).addTo(m);
    } else {
      meMarker.current.setLngLat([me.lng, me.lat]);
    }
  }, [me, ready]);

  // The route, drawn in from the shopper to the store.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const source = m.getSource(ROUTE) as GeoJSONSource | undefined;
    source?.setData(
      route && route.length > 1
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route } }
        : { type: "FeatureCollection", features: [] },
    );
    if (!route || route.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // line-trim-offset hides [start, end] of the line: start with it all hidden, then reveal it
    // from the shopper’s end to the store over 0.9 s.
    const trim = (start: number) => {
      m.setPaintProperty(ROUTE, "line-trim-offset", [start, 1]);
      m.setPaintProperty(`${ROUTE}-casing`, "line-trim-offset", [start, 1]);
    };
    trim(0);
    let frame = 0;
    let started: number | null = null;
    const reveal = (now: number) => {
      started ??= now;
      const t = Math.min(1, (now - started) / 900);
      try {
        if (t < 1) trim(1 - (1 - t) ** 3);
        else {
          m.setPaintProperty(ROUTE, "line-trim-offset", [0, 0]);
          m.setPaintProperty(`${ROUTE}-casing`, "line-trim-offset", [0, 0]);
        }
      } catch {
        return; // The map was removed mid-animation.
      }
      if (t < 1) frame = requestAnimationFrame(reveal);
    };
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [route, ready]);

  // Frame what matters, keeping clear of whatever is laid over the map.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const chosen = pins.find((p) => p.id === selected);
    const points: [number, number][] =
      route && route.length > 1
        ? route
        : chosen
          ? [[chosen.lng, chosen.lat], ...(me ? [[me.lng, me.lat] as [number, number]] : [])]
          : me
            ? [[me.lng, me.lat], ...nearest(pins, me, 3).map((p) => [p.lng, p.lat] as [number, number])]
            : pins.map((p) => [p.lng, p.lat] as [number, number]);
    if (points.length === 0) {
      m.fitBounds(KZN_BOUNDS, { padding, duration: still ? 0 : 700 });
      return;
    }
    if (points.length === 1) {
      const [lng, lat] = points[0]!;
      m.easeTo({ center: [lng, lat], zoom: 14, padding, duration: still ? 0 : 700 });
      return;
    }
    m.fitBounds(bounds(points), { padding, maxZoom: 15, duration: still ? 0 : 800 });
  }, [pins, selected, me, route, padding, ready]);

  if (!TOKEN || failed) {
    return (
      <div className={cn("grid place-items-center bg-tint-sand p-8 text-center", className)}>
        <div className="max-w-xs">
          <p className="text-[15px] font-bold">The map didn&rsquo;t load</p>
          <p className="mt-1 text-[13px] text-muted">The stores are listed below, with their addresses and hours.</p>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-tint-sand", className)}>
      {/* Sized by height, not inset: Mapbox's own CSS makes this box position: relative, and it outranks Tailwind's layered utilities. */}
      <div ref={box} className="h-full w-full" />
      {!ready ? <div className="absolute inset-0 animate-pulse bg-tint-sand" aria-hidden="true" /> : null}
    </div>
  );
}

function nearest(pins: StorePin[], from: MapPoint, n: number): StorePin[] {
  const d = (p: MapPoint) => (p.lat - from.lat) ** 2 + ((p.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180)) ** 2;
  return [...pins].sort((a, b) => d(a) - d(b)).slice(0, n);
}

function bounds(points: [number, number][]): LngLatBoundsLike {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const [lng, lat] of points) {
    w = Math.min(w, lng);
    e = Math.max(e, lng);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return [
    [w, s],
    [e, n],
  ];
}

export { DURBAN };
