"use client";

import { pointSchema } from "@alert/core/stores";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ShopperStoreMap, type MapPadding } from "@/components/stores/store-map";

/** What the app may tell the map. Anything else is ignored. */
const stateSchema = z.object({
  type: z.literal("state"),
  stores: z.array(pointSchema.extend({ id: z.string().uuid(), label: z.string().max(80) })).max(200),
  selected: z.string().uuid().nullable(),
  me: pointSchema.nullable(),
  route: z.array(z.tuple([z.number(), z.number()])).max(4000).nullable(),
  padding: z.object({ top: z.number(), bottom: z.number(), left: z.number(), right: z.number() }).partial().optional(),
  /** Pixels of the map's bottom edge the app covers: the map credits sit above them. */
  covered: z.number().min(0).max(200).optional(),
});
type MapState = z.infer<typeof stateSchema>;

interface NativeBridge {
  postMessage: (message: string) => void;
}

function tellApp(message: { type: "ready" } | { type: "select"; id: string }) {
  const bridge = (window as unknown as { ReactNativeWebView?: NativeBridge }).ReactNativeWebView;
  bridge?.postMessage(JSON.stringify(message));
}

const clamp = (n: number | undefined, fallback: number) => Math.min(600, Math.max(0, n ?? fallback));

/** The app names its colour scheme in the address (?scheme=dark), so the map starts in it. */
function schemeFromAddress(): "light" | "dark" | undefined {
  if (typeof window === "undefined") return undefined;
  const scheme = new URLSearchParams(window.location.search).get("scheme");
  return scheme === "dark" || scheme === "light" ? scheme : undefined;
}

export function EmbeddedStoreMap() {
  const [state, setState] = useState<MapState | null>(null);
  // Read once; only the map's setup uses it, so the server render (without it) matches.
  const [scheme] = useState(schemeFromAddress);

  useEffect(() => {
    const onMessage = (event: Event) => {
      const data = (event as MessageEvent).data;
      if (typeof data !== "string" || data.length > 400_000) return;
      let json: unknown;
      try {
        json = JSON.parse(data);
      } catch {
        return;
      }
      const parsed = stateSchema.safeParse(json);
      if (parsed.success) setState(parsed.data);
    };
    // The web view delivers messages on document (Android) or window (iOS).
    window.addEventListener("message", onMessage);
    document.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("message", onMessage);
    };
  }, []);

  // Say "ready" until the app answers: its listener may not be attached the first time, and a
  // dev-mode reload can reset it. Stops at the first state, or after half a minute.
  const [mapReady, setMapReady] = useState(false);
  const heard = state !== null;
  useEffect(() => {
    if (!mapReady || heard) return;
    tellApp({ type: "ready" });
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 30) clearInterval(timer);
      else tellApp({ type: "ready" });
    }, 1000);
    return () => clearInterval(timer);
  }, [mapReady, heard]);

  const p = state?.padding ?? {};
  const padding: MapPadding = { top: clamp(p.top, 24), bottom: clamp(p.bottom, 24), left: clamp(p.left, 24), right: clamp(p.right, 24) };

  const covered = state?.covered ?? 0;
  return (
    <>
      {covered > 0 ? (
        <style>{`.mapboxgl-ctrl-bottom-left,.mapboxgl-ctrl-bottom-right{bottom:${Math.round(covered)}px}`}</style>
      ) : null}
      <ShopperStoreMap
      className="h-full w-full"
      scheme={scheme}
      pins={state?.stores ?? []}
      selected={state?.selected ?? null}
      me={state?.me ?? null}
      route={state?.route ?? null}
      padding={padding}
      onSelect={(id) => tellApp({ type: "select", id })}
      onReady={() => setMapReady(true)}
      />
    </>
  );
}
