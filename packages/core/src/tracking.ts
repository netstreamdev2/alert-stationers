/**
 * What a shopper sees while the courier has their parcel: when it arrives, how far along it is and
 * what has happened so far. The same words and the same drawing on the web and in the app
 * (@alert/core/tracking, light enough for both). Pure: the caller passes the time in.
 */
import type { ShipmentStatus } from "./courier";
import { formatTimeSA } from "./time";

/** The parts of a shipment this needs (@alert/db/shipment has them all). */
export interface TrackedParcel {
  status: ShipmentStatus;
  problem: string | null;
  eta_from: string | null;
  eta_to: string | null;
  from_hub: string | null;
  to_hub: string | null;
  /** Newest first. */
  shipment_events: readonly { at: string; status: ShipmentStatus; description: string; location: string | null }[];
}

// ─── Days, in South African time ────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;
const SA_OFFSET_MS = 2 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Whole days since 1970 in SA time, so two times on the same SA day are equal. */
const saDay = (ms: number) => Math.floor((ms + SA_OFFSET_MS) / DAY_MS);
/** "Tue 22 Dec", or "Tue 22" without the month. */
function dayText(day: number, month = true): string {
  const d = new Date(day * DAY_MS);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}${month ? ` ${MONTHS[d.getUTCMonth()]}` : ""}`;
}
const monthOf = (day: number) => new Date(day * DAY_MS).getUTCMonth();

/** "Today", "Yesterday", "Tomorrow", else "Tue 22 Dec". */
export function relativeDaySA(iso: string, nowMs: number): string {
  const day = saDay(Date.parse(iso));
  const away = day - saDay(nowMs);
  return away === 0 ? "Today" : away === -1 ? "Yesterday" : away === 1 ? "Tomorrow" : dayText(day);
}

/**
 * The courier's delivery window in words: "Tue 22 – Wed 23 Dec", "Tomorrow", "Today". Days already
 * gone by drop off the front. `late` once the last day has passed.
 */
export function arrivalWindow(from: string | null, to: string | null, nowMs: number): { text: string; late: boolean } | null {
  if (!from || !to) return null;
  const first = saDay(Date.parse(from));
  const last = saDay(Date.parse(to));
  if (!Number.isFinite(first) || !Number.isFinite(last) || first > last) return null;
  const today = saDay(nowMs);
  if (today > last) return { text: dayText(last), late: true };
  const start = Math.max(first, today);
  const near = (day: number) => (day === today ? "Today" : day === today + 1 ? "Tomorrow" : null);
  if (start === last) return { text: near(last) ?? dayText(last), late: false };
  if (near(start)) return { text: `${near(start)} or ${near(last)?.toLowerCase() ?? dayText(last)}`, late: false };
  return { text: `${dayText(start, monthOf(start) !== monthOf(last))} – ${dayText(last)}`, late: false };
}

// ─── Places ─────────────────────────────────────────────────────────────────────────────────────

/** The courier names its hubs by airport code. One we don't know is shown as it comes. */
const HUBS: Record<string, string> = {
  BFN: "Bloemfontein",
  CPT: "Cape Town",
  DBN: "Durban",
  DUR: "Durban",
  ELS: "East London",
  GRJ: "George",
  JNB: "Johannesburg",
  KIM: "Kimberley",
  MQP: "Mbombela",
  NLP: "Mbombela",
  PLZ: "Gqeberha",
  PMB: "Pietermaritzburg",
  PTA: "Pretoria",
  PTG: "Polokwane",
  PZB: "Pietermaritzburg",
  RCB: "Richards Bay",
};
export const hubName = (code: string | null): string | null => (code ? (HUBS[code.trim().toUpperCase()] ?? code.trim()) : null);

// ─── How far along it is ────────────────────────────────────────────────────────────────────────

export const PARCEL_STAGES = ["Booked", "Collected", "On its way", "Out for delivery", "Delivered"] as const;
const STAGE: Record<ShipmentStatus, number> = {
  booking: 0,
  booked: 0,
  collected: 1,
  in_transit: 2,
  out_for_delivery: 3,
  delivered: 4,
  failed: 0,
  cancelled: 0,
};
/** Where each stage sits along the line, from 0 (the store) to 1 (the door). */
export const STAGE_STOPS = PARCEL_STAGES.map((_, i) => i / (PARCEL_STAGES.length - 1));
/** The pencil works a little ahead of the last stage reached: the parcel is heading for the next one. */
const AHEAD = 0.09;

export interface TrackingView {
  /** Index into PARCEL_STAGES. */
  stage: number;
  /** How much of the line is drawn, 0 to 1, and where it was drawn to at the stage before. */
  drawn: number;
  drawnBefore: number;
  /** The small line over the headline, and the headline: the answer to "when does it come?". */
  eyebrow: string;
  headline: string;
  /** A sentence under it, when there's more to say. */
  note: string | null;
  tone: "moving" | "held" | "done";
  from: string | null;
  days: { day: string; events: { at: string; time: string; text: string; place: string | null }[] }[];
}

export function trackingView(parcel: TrackedParcel, nowMs: number): TrackingView {
  const stage = STAGE[parcel.status];
  const at = (i: number) => (i >= PARCEL_STAGES.length - 1 ? 1 : STAGE_STOPS[i]! + AHEAD);
  const arrival = arrivalWindow(parcel.eta_from, parcel.eta_to, nowMs);
  const latest = parcel.shipment_events.find((e) => e.status === parcel.status);

  let words: Pick<TrackingView, "eyebrow" | "headline" | "note" | "tone">;
  if (parcel.status === "delivered") {
    words = {
      eyebrow: "Your parcel",
      headline: "Delivered",
      note: latest ? `${relativeDaySA(latest.at, nowMs)} at ${formatTimeSA(latest.at)}` : null,
      tone: "done",
    };
  } else if (parcel.problem) {
    words = {
      eyebrow: "There’s a hold-up",
      headline: "Held up with the courier",
      note: "The latest update below says what happened. The store can see it too.",
      tone: "held",
    };
  } else if (parcel.status === "out_for_delivery") {
    const today = !latest || saDay(Date.parse(latest.at)) === saDay(nowMs);
    words = {
      eyebrow: today ? "Arriving" : "Your parcel",
      headline: today ? "Today" : "Out for delivery",
      note: "It’s with the driver now. Keep your phone close.",
      tone: "moving",
    };
  } else if (arrival?.late) {
    words = {
      eyebrow: "Running late",
      headline: "Later than planned",
      note: `It was due by ${arrival.text}. We’ll show a new date as soon as the courier gives one.`,
      tone: "held",
    };
  } else if (arrival) {
    words = { eyebrow: "Arriving", headline: arrival.text, note: stage === 0 ? "Once the courier has collected it from the store." : null, tone: "moving" };
  } else {
    words = {
      eyebrow: "Your parcel",
      headline: stage === 0 ? "Waiting for the driver" : PARCEL_STAGES[stage]!,
      note: "We’ll show the delivery date as soon as the courier gives one.",
      tone: "moving",
    };
  }

  const days: TrackingView["days"] = [];
  for (const e of parcel.shipment_events) {
    const day = relativeDaySA(e.at, nowMs);
    const entry = { at: e.at, time: formatTimeSA(e.at), text: e.description, place: hubName(e.location) };
    const open = days.at(-1);
    if (open?.day === day) open.events.push(entry);
    else days.push({ day, events: [entry] });
  }
  return { stage, drawn: at(stage), drawnBefore: stage === 0 ? 0 : at(stage - 1), ...words, from: hubName(parcel.from_hub), days };
}

/** "just now", "4 min ago", "2 hours ago", "3 days ago". */
export function agoText(iso: string, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

// ─── The line ───────────────────────────────────────────────────────────────────────────────────

type Point = readonly [number, number];
/** A drawn line: where it starts, then curves (two handles and an end each). */
interface Line {
  width: number;
  height: number;
  start: Point;
  curves: readonly (readonly [Point, Point, Point])[];
}

/** The parcel's way home, with one loop of the pencil in the middle. Narrow for phones, wide for desks. */
const NARROW: Line = {
  width: 360,
  height: 174,
  start: [30, 132],
  curves: [
    [[60, 82], [100, 70], [130, 96]],
    [[164, 126], [202, 132], [202, 96]],
    [[202, 64], [162, 64], [162, 96]],
    [[162, 142], [238, 142], [266, 102]],
    [[282, 80], [296, 70], [314, 66]],
  ],
};
const WIDE: Line = {
  width: 1000,
  height: 260,
  start: [64, 202],
  curves: [
    [[154, 102], [272, 84], [360, 142]],
    [[430, 188], [520, 200], [520, 134]],
    [[520, 78], [440, 78], [440, 134]],
    [[440, 224], [660, 224], [758, 152]],
    [[818, 108], [864, 98], [912, 94]],
  ],
};

export interface RouteLine {
  width: number;
  height: number;
  /** SVG path data. */
  d: string;
  length: number;
  /** Evenly spaced points along it, for moving something at a steady speed. */
  xs: number[];
  ys: number[];
}

const SAMPLES = 120;
function measure(line: Line): RouteLine {
  const raw: Point[] = [line.start];
  let from = line.start;
  for (const [a, b, to] of line.curves) {
    for (let i = 1; i <= 60; i++) {
      const t = i / 60;
      const u = 1 - t;
      const mix = (k: 0 | 1) => u * u * u * from[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t * t * t * to[k];
      raw.push([mix(0), mix(1)]);
    }
    from = to;
  }
  const along = [0];
  for (let i = 1; i < raw.length; i++) along.push(along[i - 1]! + Math.hypot(raw[i]![0] - raw[i - 1]![0], raw[i]![1] - raw[i - 1]![1]));
  const length = along.at(-1)!;
  const xs: number[] = [];
  const ys: number[] = [];
  let k = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const want = (i / SAMPLES) * length;
    while (k < along.length - 2 && along[k + 1]! < want) k++;
    const part = (want - along[k]!) / (along[k + 1]! - along[k]! || 1);
    xs.push(Math.round((raw[k]![0] + (raw[k + 1]![0] - raw[k]![0]) * part) * 100) / 100);
    ys.push(Math.round((raw[k]![1] + (raw[k + 1]![1] - raw[k]![1]) * part) * 100) / 100);
  }
  const d = `M${line.start.join(" ")}${line.curves.map((c) => `C${c.map((p) => p.join(" ")).join(" ")}`).join("")}`;
  return { width: line.width, height: line.height, d, length: Math.round(length * 100) / 100, xs, ys };
}

export const ROUTE_NARROW: RouteLine = measure(NARROW);
export const ROUTE_WIDE: RouteLine = measure(WIDE);

/** The point `t` (0 to 1) of the way along a line. */
export function pointAlong(line: Pick<RouteLine, "xs" | "ys">, t: number): { x: number; y: number } {
  const last = line.xs.length - 1;
  const at = Math.min(1, Math.max(0, t)) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const part = at - i;
  return { x: line.xs[i]! + (line.xs[i + 1]! - line.xs[i]!) * part, y: line.ys[i]! + (line.ys[i + 1]! - line.ys[i]!) * part };
}
