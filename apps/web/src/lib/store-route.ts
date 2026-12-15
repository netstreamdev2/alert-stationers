import { storeRouteRequestSchema, type StoreRoute } from "@alert/core/stores";
import type { ShopperDb } from "./shopper";
import { getStores } from "./stores";

export type StoreRouteResult = { ok: true; route: StoreRoute } | { ok: false; status: number; error: string };

/**
 * Directions by road from the shopper to a store: distance, driving time and the line to draw.
 * Asked of the map provider from here, never from the device, so the provider sees our server
 * rather than the shopper, and every request counts against the shopper's budget first
 * (store_route_quota, as the shopper: guests are refused). The location is used for this one
 * request and never stored or logged.
 */
export async function routeToStore(db: ShopperDb, input: unknown): Promise<StoreRouteResult> {
  const parsed = storeRouteRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 422, error: "We couldn’t read that location." };
  const { storeId, from } = parsed.data;

  const store = (await getStores()).find((s) => s.id === storeId);
  if (!store) return { ok: false, status: 404, error: "That store isn’t taking collections." };

  const quota = await db.rpc("store_route_quota");
  if (quota.error) {
    if (quota.error.code === "PT429") return { ok: false, status: 429, error: "Too many requests. Try again in a minute." };
    if (quota.error.code === "PT403") return { ok: false, status: 401, error: "Sign in to see directions." };
    return { ok: false, status: 503, error: "Directions aren’t available right now." };
  }

  const token = process.env.MAPBOX_SERVER_TOKEN ?? process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) return { ok: false, status: 503, error: "Directions aren’t available right now." };
  const path = `${from.lng.toFixed(5)},${from.lat.toFixed(5)};${store.lng},${store.lat}`;
  const url = new URL(`https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${path}`);
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("overview", "full");
  url.searchParams.set("access_token", token);

  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!response?.ok) {
    // The status only: the URL holds the shopper's location and the token.
    console.error("store route: directions failed", response?.status ?? "network");
    return { ok: false, status: 503, error: "Directions aren’t available right now." };
  }
  const body = (await response.json().catch(() => null)) as {
    routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
  } | null;
  const best = body?.routes?.[0];
  if (!best) return { ok: false, status: 404, error: "We couldn’t find a route by road." };

  return {
    ok: true,
    route: {
      km: Math.round(best.distance / 100) / 10,
      minutes: Math.max(1, Math.round(best.duration / 60)),
      // Five decimals is about a metre: plenty for a line on a phone map, and a lighter answer.
      line: best.geometry.coordinates.slice(0, 4000).map(([lng, lat]) => [Number(lng.toFixed(5)), Number(lat.toFixed(5))]),
    },
  };
}
