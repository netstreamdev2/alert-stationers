/**
 * Collection stores, shared by the admin, the website and the app (@alert/core/stores). Pure
 * functions and one Zod schema; no catalogue, so client components can import it.
 *
 * Hours are South African wall-clock times. Africa/Johannesburg is UTC+2 all year (no daylight
 * saving), so "now" in a store is UTC plus two hours.
 */
import { z } from "zod";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hoursSchema = z.array(z.object({ weekday: z.number().int().min(0).max(6), opens: time, closes: time })).max(7);

/** A store as shoppers see it (the public API shape: unknown keys are dropped). */
export const storeSchema = z.object({
  id: z.string().uuid(),
  code: z.string().max(16),
  name: z.string().min(1).max(80),
  street: z.string().max(120),
  suburb: z.string().max(80).nullable(),
  city: z.string().max(80),
  province: z.string().max(40),
  postalCode: z
    .string()
    .regex(/^\d{4}$/)
    .nullable(),
  lat: z.number().min(-35).max(-22),
  lng: z.number().min(16).max(33),
  phone: z.string().regex(/^\+27\d{9}$/),
  collectNote: z.string().max(400).nullable(),
  readyHours: z.number().int().min(1).max(168),
  holdDays: z.number().int().min(1).max(60),
  /** When the store is open. */
  hours: hoursSchema,
  /** When orders can be collected: the opening hours unless the store sets its own. */
  collectHours: hoursSchema,
});
export type Store = z.infer<typeof storeSchema>;
export type DayHours = Store["hours"][number];

/** The columns to select for a store, with its hours embedded. */
export const STORE_SELECT =
  "id, code, name, street, suburb, city, province, postal_code, lat, lng, phone, collect_note, ready_hours, hold_days, collect_same_hours, location_hours(kind, weekday, opens, closes)";

export interface StoreRow {
  id: string;
  code: string;
  name: string;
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
  location_hours: { kind: string; weekday: number; opens: string; closes: string }[] | null;
}

/** A database row as a shopper-facing store, or null if it isn't complete enough to collect from. */
export function readStore(row: StoreRow): Store | null {
  const hours = (kind: string) =>
    (row.location_hours ?? [])
      .filter((h) => h.kind === kind)
      .map((h) => ({ weekday: h.weekday, opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5) }))
      .sort((a, b) => a.weekday - b.weekday);
  const open = hours("open");
  const parsed = storeSchema.safeParse({
    id: row.id,
    code: row.code,
    name: row.name,
    street: row.street,
    suburb: row.suburb,
    city: row.city,
    province: row.province,
    postalCode: row.postal_code,
    lat: row.lat,
    lng: row.lng,
    phone: row.phone,
    collectNote: row.collect_note,
    readyHours: row.ready_hours,
    holdDays: row.hold_days,
    hours: open,
    collectHours: row.collect_same_hours ? open : hours("collect"),
  });
  return parsed.success ? parsed.data : null;
}

// ─── Distance ────────────────────────────────────────────────────────────────────────────────

export interface Point {
  lat: number;
  lng: number;
}

/** Straight-line distance in kilometres (haversine). The route by road is longer: see the route API. */
export function distanceKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "850 m", "4.2 km", "38 km". */
export function formatKm(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${(Math.round(km * 10) / 10).toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** "6 min", "1 h 05 min". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Stores nearest first, each with its straight-line distance. */
export function byDistance<T extends Point>(stores: T[], from: Point): (T & { km: number })[] {
  return stores.map((s) => ({ ...s, km: distanceKm(from, s) })).sort((a, b) => a.km - b.km);
}

// ─── Phone numbers ───────────────────────────────────────────────────────────────────────────

/** "031 000 0000" or "+27 31 000 0000" → "+27310000000"; null if it isn't a South African number. */
export function parsePhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  const local = /^0\d{9}$/.test(digits)
    ? digits.slice(1)
    : /^\+27\d{9}$/.test(digits)
      ? digits.slice(3)
      : /^27\d{9}$/.test(digits)
        ? digits.slice(2)
        : null;
  return local ? `+27${local}` : null;
}

/** "+27310000000" → "031 000 0000". */
export function formatPhone(e164: string): string {
  const local = `0${e164.slice(3)}`;
  return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

// ─── Hours ───────────────────────────────────────────────────────────────────────────────────

const SA_OFFSET_MS = 2 * 60 * 60 * 1000;

/** The store's weekday (Monday = 0) and minutes since midnight, in South African time. */
export function saClock(nowMs: number): { weekday: number; minutes: number } {
  const d = new Date(nowMs + SA_OFFSET_MS);
  return { weekday: (d.getUTCDay() + 6) % 7, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** "08:00–17:00", or "Closed". */
export function dayText(hours: DayHours[], weekday: number): string {
  const h = hours.find((x) => x.weekday === weekday);
  return h ? `${h.opens}–${h.closes}` : "Closed";
}

/** Seven rows, Monday first: "Monday", "Mon", "08:00–17:00" or "Closed". */
export function weekHours(hours: DayHours[]): { day: string; short: string; weekday: number; text: string }[] {
  return WEEKDAYS.map((day, weekday) => ({ day, short: WEEKDAYS_SHORT[weekday]!, weekday, text: dayText(hours, weekday) }));
}

export interface OpenState {
  open: boolean;
  /** "Open until 17:00", "Closes in 25 min", "Opens at 08:00", "Opens tomorrow at 08:00", "Opens Mon at 08:00". */
  text: string;
}

/** Whether the store (or its collection desk) is open now, and what happens next. */
export function openState(hours: DayHours[], nowMs: number): OpenState {
  if (hours.length === 0) return { open: false, text: "Hours not set" };
  const { weekday, minutes } = saClock(nowMs);
  const today = hours.find((h) => h.weekday === weekday);
  if (today && minutes >= toMinutes(today.opens) && minutes < toMinutes(today.closes)) {
    const left = toMinutes(today.closes) - minutes;
    return { open: true, text: left <= 45 ? `Closes in ${left} min` : `Open until ${today.closes}` };
  }
  if (today && minutes < toMinutes(today.opens)) return { open: false, text: `Opens at ${today.opens}` };
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (weekday + ahead) % 7;
    const next = hours.find((h) => h.weekday === day);
    if (next)
      return { open: false, text: ahead === 1 ? `Opens tomorrow at ${next.opens}` : `Opens ${WEEKDAYS_SHORT[day]} at ${next.opens}` };
  }
  return { open: false, text: "Closed" };
}

/** "Usually ready within 4 hours", "… within 2 days". */
export function readyText(readyHours: number): string {
  if (readyHours < 24) return `Usually ready within ${readyHours} hour${readyHours === 1 ? "" : "s"}`;
  const days = Math.round(readyHours / 24);
  return `Usually ready within ${days} day${days === 1 ? "" : "s"}`;
}

/** "We keep it for 7 days". */
export function holdText(holdDays: number): string {
  return `We keep it for ${holdDays} day${holdDays === 1 ? "" : "s"}`;
}

/** "1 Test Road, Testville, Durban, 4001". */
export function addressLine(s: Pick<Store, "street" | "suburb" | "city" | "postalCode">): string {
  return [s.street, s.suburb, s.city, s.postalCode].filter(Boolean).join(", ");
}

// ─── Directions ──────────────────────────────────────────────────────────────────────────────

/** Where the shopper is, roughly South Africa (the stores are all in KwaZulu-Natal). */
export const pointSchema = z.object({ lat: z.number().min(-35.5).max(-21.5), lng: z.number().min(15.5).max(33.5) });

/** POST /api/v1/stores/route: which store, from where. Sent in the body, never in a URL. */
export const storeRouteRequestSchema = z.object({ storeId: z.string().uuid(), from: pointSchema });

/** Directions by road: kilometres, driving minutes, and the line as [lng, lat] pairs. */
export const storeRouteSchema = z.object({
  km: z.number().nonnegative(),
  minutes: z.number().int().positive(),
  line: z.array(z.tuple([z.number(), z.number()])).max(4000),
});
export type StoreRoute = z.infer<typeof storeRouteSchema>;

/** GET /api/v1/stores. */
export const storesResponseSchema = z.object({ stores: z.array(storeSchema) });

// ─── Collecting an order ─────────────────────────────────────────────────────────────────────

/** "48210937" → "4821 0937": easier to read out at the counter. */
export function formatCollectCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/** What the QR on a collection pass holds: the order and its code, for the store's scanner. */
export function collectQrText(orderNumber: string, code: string): string {
  return `ASCOLLECT:${orderNumber}:${code}`;
}

/** GET /api/v1/orders/:number/collect: the pass for a paid collection order. */
export const collectPassSchema = z.object({
  number: z.string().regex(/^AS-\d{6,9}$/),
  code: z.string().regex(/^\d{8}$/),
});
export type CollectPass = z.infer<typeof collectPassSchema>;
