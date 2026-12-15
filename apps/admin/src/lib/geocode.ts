import { DURBAN, KZN_BOUNDS } from "@alert/tokens/map";

/**
 * Address search for placing a store, through Mapbox's geocoder, kept to KwaZulu-Natal and nearest
 * Durban first. Results only move the map: staff confirm the pin and the address before saving.
 */

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
const BASE = "https://api.mapbox.com/search/geocode/v6";

export interface Place {
  id: string;
  /** "12 Smith Street" */
  name: string;
  /** "Berea, Durban, KwaZulu-Natal 4001" */
  detail: string;
  lat: number;
  lng: number;
  street: string | null;
  suburb: string | null;
  city: string | null;
  postalCode: string | null;
}

type Feature = {
  id?: string;
  properties?: {
    mapbox_id?: string;
    feature_type?: string;
    name?: string;
    place_formatted?: string;
    coordinates?: { latitude?: number; longitude?: number };
    context?: Record<string, { name?: string } | undefined>;
  };
};

function toPlace(f: Feature): Place | null {
  const p = f.properties;
  const lat = p?.coordinates?.latitude;
  const lng = p?.coordinates?.longitude;
  if (!p?.name || typeof lat !== "number" || typeof lng !== "number") return null;
  const c = p.context ?? {};
  const postal = c.postcode?.name ?? null;
  return {
    id: p.mapbox_id ?? f.id ?? `${lat},${lng}`,
    name: p.name,
    detail: p.place_formatted ?? "",
    lat,
    lng,
    street: c.address?.name ?? (p.feature_type === "street" ? p.name : null),
    suburb: c.neighborhood?.name ?? c.locality?.name ?? null,
    city: c.place?.name ?? null,
    postalCode: postal && /^\d{4}$/.test(postal) ? postal : null,
  };
}

async function get(url: string, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("search failed");
  const body = (await res.json()) as { features?: Feature[] };
  return (body.features ?? []).map(toPlace).filter((x): x is Place => x !== null);
}

export const canSearch = TOKEN !== "";

export function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({
    q: query,
    country: "za",
    bbox: KZN_BOUNDS.join(","),
    proximity: `${DURBAN.lng},${DURBAN.lat}`,
    types: "address,street,neighborhood,locality,place,postcode",
    autocomplete: "true",
    limit: "6",
    language: "en",
    access_token: TOKEN,
  });
  return get(`${BASE}/forward?${q}`, signal);
}

/** The address at a point, to offer after staff drag the pin. */
export async function placeAt(lat: number, lng: number, signal?: AbortSignal): Promise<Place | null> {
  const q = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    types: "address",
    limit: "1",
    language: "en",
    access_token: TOKEN,
  });
  return (await get(`${BASE}/reverse?${q}`, signal))[0] ?? null;
}
