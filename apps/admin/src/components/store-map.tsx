"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { colors } from "@alert/tokens";
import { DURBAN, KZN_BOUNDS, MAP_STYLE, mapPaint } from "@alert/tokens/map";
// The ES-module build: the package main file is a UMD bundle that exports nothing when bundled as a module.
import type { Map as MapboxMap, Marker } from "mapbox-gl/esm";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/** Public by design (Mapbox "pk." tokens are meant for browsers); restricted to our sites in the Mapbox account. */
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
}

export interface Point {
  lat: number;
  lng: number;
}

/**
 * The store map: KwaZulu-Natal in our colours, a pink pin per store, and optionally one pin staff
 * drag to a store's front door (or place by clicking the map). Mapbox loads only in the browser.
 */
export function StoreMap({
  pins = [],
  selected = null,
  onSelect,
  pin = null,
  onPin,
  focus = null,
  className,
}: {
  pins?: MapPin[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** The pin being placed, or null for none yet (a click on the map then places it). */
  pin?: Point | null;
  /** Called when staff drag the pin or click the map to place it. Without it, there's no pin to place. */
  onPin?: (p: Point) => void;
  /** Fly here when it changes (a search result). */
  focus?: (Point & { zoom?: number }) | null;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const dragPin = useRef<Marker | null>(null);
  const lib = useRef<typeof import("mapbox-gl/esm") | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // The latest callbacks, so the map's own listeners (set up once) never call stale ones.
  const onPinRef = useRef(onPin);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onPinRef.current = onPin;
    onSelectRef.current = onSelect;
  });

  // Create the map once.
  useEffect(() => {
    if (!TOKEN || !box.current) return;
    let cancelled = false;
    const pinsNow = markers.current;
    void import("mapbox-gl/esm")
      .then((mapboxgl) => {
        if (cancelled || !box.current) return;
        lib.current = mapboxgl;
        const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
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
        m.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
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
          setReady(true);
        });
        m.on("error", (e) => {
          // Tiles that fail now and then are normal on a weak connection; a refused token or style isn't.
          const status = (e.error as { status?: number } | undefined)?.status;
          if (status === 401 || status === 403 || !m.isStyleLoaded()) setFailed(true);
        });
        m.on("click", (e) => {
          if (onPinRef.current && !dragPin.current) onPinRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        });
        map.current = m;
      })
      // A map that can't start says so, rather than leaving an empty box.
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      pinsNow.clear();
      dragPin.current = null;
    };
  }, []);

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

  // The pin being placed.
  useEffect(() => {
    const m = map.current;
    const mapboxgl = lib.current;
    if (!ready || !m || !mapboxgl) return;
    if (!pin) {
      dragPin.current?.remove();
      dragPin.current = null;
      return;
    }
    if (!dragPin.current) {
      const el = document.createElement("div");
      el.className = "store-pin is-editing";
      el.setAttribute("aria-label", "The store's pin. Drag it to the front door.");
      el.innerHTML = '<span class="store-pin-head"></span>';
      const marker = new mapboxgl.Marker({ element: el, anchor: "bottom", draggable: true }).setLngLat([pin.lng, pin.lat]).addTo(m);
      marker.on("dragstart", () => el.classList.add("is-dragging"));
      marker.on("dragend", () => {
        el.classList.remove("is-dragging");
        const at = marker.getLngLat();
        onPinRef.current?.({ lat: at.lat, lng: at.lng });
      });
      dragPin.current = marker;
    } else {
      dragPin.current.setLngLat([pin.lng, pin.lat]);
    }
  }, [pin, ready]);

  // Fly to a search result, or to the selected store.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !focus) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    m.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 16, duration: still ? 0 : 900, essential: false });
  }, [focus, ready]);

  if (!TOKEN || failed) {
    return (
      <div className={cn("grid place-items-center bg-tint-sand p-8 text-center", className)}>
        <div className="max-w-xs">
          <p className="text-[15px] font-bold">{TOKEN ? "The map didn't load" : "The map isn't set up yet"}</p>
          <p className="mt-1 text-[13px] text-muted">
            {TOKEN
              ? "Check the connection and reload. You can still type the address; the pin can be placed later."
              : "Add the Mapbox token to the admin's settings to see stores on the map. Everything else works without it."}
          </p>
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

export { DURBAN };
