import { staffDb } from "./supabase/server";

/** A store as staff edit it: everything, including half-filled ones that shoppers don't see yet. */
export interface AdminStore {
  id: string;
  code: string;
  name: string;
  active: boolean;
  collects: boolean;
  street: string | null;
  suburb: string | null;
  city: string | null;
  province: string;
  postalCode: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  collectNote: string | null;
  readyHours: number | null;
  holdDays: number | null;
  collectSameHours: boolean;
  hours: { kind: "open" | "collect"; weekday: number; opens: string; closes: string }[];
  updatedAt: string;
}

const SELECT =
  "id, code, name, active, collects, street, suburb, city, province, postal_code, lat, lng, phone, collect_note, ready_hours, hold_days, collect_same_hours, updated_at, location_hours(kind, weekday, opens, closes)";

type Row = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  collects: boolean;
  street: string | null;
  suburb: string | null;
  city: string | null;
  province: string;
  postal_code: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  collect_note: string | null;
  ready_hours: number | null;
  hold_days: number | null;
  collect_same_hours: boolean;
  updated_at: string;
  location_hours: { kind: string; weekday: number; opens: string; closes: string }[] | null;
};

function toStore(r: Row): AdminStore {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    active: r.active,
    collects: r.collects,
    street: r.street,
    suburb: r.suburb,
    city: r.city,
    province: r.province,
    postalCode: r.postal_code,
    lat: r.lat,
    lng: r.lng,
    phone: r.phone,
    collectNote: r.collect_note,
    readyHours: r.ready_hours,
    holdDays: r.hold_days,
    collectSameHours: r.collect_same_hours,
    hours: (r.location_hours ?? [])
      .flatMap((h) =>
        h.kind === "open" || h.kind === "collect"
          ? [{ kind: h.kind as "open" | "collect", weekday: h.weekday, opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) }]
          : [],
      )
      .sort((a, b) => a.weekday - b.weekday),
    updatedAt: r.updated_at,
  };
}

/** Every store (not the online warehouse), named in order. */
export async function listStores(): Promise<AdminStore[]> {
  const db = await staffDb();
  const { data, error } = await db.from("locations").select(SELECT).eq("kind", "store").eq("fulfils_online", false).order("name");
  if (error) throw new Error("Couldn't load the stores.");
  return (data as unknown as Row[]).map(toStore);
}

export async function getStore(code: string): Promise<AdminStore | null> {
  if (!/^[A-Z0-9-]{2,16}$/.test(code)) return null;
  const db = await staffDb();
  const { data } = await db.from("locations").select(SELECT).eq("code", code).eq("kind", "store").maybeSingle();
  return data ? toStore(data as unknown as Row) : null;
}
