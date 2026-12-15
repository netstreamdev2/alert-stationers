/**
 * Collection stores in the app: the list (public), where the shopper is (only while the store
 * picker is open, only with their permission, never stored or sent anywhere but the route
 * request), the road route to a store, and the store chosen for this checkout.
 */
import { pointSchema, storeRouteSchema, type Point, type Store, type StoreRoute } from "@alert/core/stores";
import { useQuery } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Linking } from "react-native";
import { API_ORIGIN, fetchStores } from "./api";
import { db } from "./supabase";

export type { Store, StoreRoute };

export function useStores() {
  return useQuery({
    queryKey: ["stores"],
    queryFn: ({ signal }) => fetchStores(signal),
    select: (data) => data.stores,
    staleTime: 60_000,
  });
}

// ─── Where the shopper is ────────────────────────────────────────────────────────────────────

export type LocationState =
  | { status: "checking" }
  | { status: "found"; point: Point }
  | { status: "denied"; canAsk: boolean }
  | { status: "unavailable" };

/**
 * The shopper's position, asked for once when the picker opens. Rounded to about 10 m: enough
 * to find the nearest store and the way there, and no more precise than that needs.
 */
export function useMyLocation() {
  const [state, setState] = useState<LocationState>({ status: "checking" });

  const locate = useCallback(async () => {
    const quick = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
    if (quick) setState({ status: "found", point: rounded(quick.coords) });
    const fresh = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
    if (fresh) setState({ status: "found", point: rounded(fresh.coords) });
    else if (!quick) setState({ status: "unavailable" });
  }, []);

  const ask = useCallback(async () => {
    const current = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (current?.granted) return locate();
    if (current && !current.canAskAgain) {
      // Android and iOS only let an app ask so many times; after that it's the shopper's call in Settings.
      await Linking.openSettings();
      return;
    }
    setState({ status: "checking" });
    const answer = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (answer?.granted) await locate();
    else setState({ status: "denied", canAsk: answer?.canAskAgain ?? false });
  }, [locate]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const current = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!live) return;
      if (current?.granted) await locate();
      else if (current?.canAskAgain !== false) await ask();
      else setState({ status: "denied", canAsk: false });
    })();
    return () => {
      live = false;
    };
  }, [ask, locate]);

  return { state, ask };
}

function rounded(c: { latitude: number; longitude: number }): Point {
  return { lat: Math.round(c.latitude * 1e4) / 1e4, lng: Math.round(c.longitude * 1e4) / 1e4 };
}

/** Whether directions can be asked for from here (the route service covers South Africa). */
export function canRouteFrom(point: Point | null): point is Point {
  return point !== null && pointSchema.safeParse(point).success;
}

// ─── The way there ───────────────────────────────────────────────────────────────────────────

export class RouteError extends Error {}

async function fetchRoute(storeId: string, from: Point, signal?: AbortSignal): Promise<StoreRoute> {
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new RouteError("Sign in to see directions.");
  const response = await fetch(`${API_ORIGIN}/api/v1/stores/route`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    // In the body, never the address: the location is the shopper's.
    body: JSON.stringify({ storeId, from }),
    signal,
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === "object" && body && "error" in body && typeof body.error === "string" ? body.error : null;
    throw new RouteError(message ?? "Directions aren’t available right now.");
  }
  const parsed = storeRouteSchema.safeParse(body);
  if (!parsed.success) throw new RouteError("Directions aren’t available right now.");
  return parsed.data;
}

/** The road route from the shopper to a store; nothing until both are known. */
export function useStoreRoute(storeId: string | null, from: Point | null) {
  const routable = canRouteFrom(from);
  return useQuery({
    queryKey: ["store-route", storeId, from?.lat, from?.lng],
    queryFn: ({ signal }) => fetchRoute(storeId!, from!, signal),
    enabled: storeId !== null && routable,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: (count, error) => !(error instanceof RouteError) && count < 1,
  });
}

// ─── The store chosen for this checkout ──────────────────────────────────────────────────────

let chosen: string | null = null;
const listeners = new Set<() => void>();

/** The store the shopper picked to collect from, kept while the app is open. */
export function useChosenStore(): [string | null, (id: string | null) => void] {
  const id = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen,
  );
  return [id, chooseStore];
}

export function chooseStore(id: string | null) {
  chosen = id;
  for (const listener of listeners) listener();
}
