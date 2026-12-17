/**
 * Courier deliveries: the parcel rule and the words shoppers and staff see. Light enough for the
 * app and client components (@alert/core/courier). The courier itself is only ever called by the
 * store's server.
 */

export const SHIPMENT_STATUSES = [
  "booking",
  "booked",
  "collected",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "failed",
  "cancelled",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const SHIPMENT_LABELS: Record<ShipmentStatus, string> = {
  booking: "Booking the courier",
  booked: "Courier booked",
  collected: "Collected by the courier",
  in_transit: "On its way",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  failed: "Courier problem",
  cancelled: "Courier cancelled",
};

/** The courier's name, shown with the tracking number. */
export const COURIER_NAME = "The Courier Guy";

/** The Courier Guy's public tracking page: no account needed (checked 2026-12-17). */
export const COURIER_TRACKING_PAGE = "https://portal.thecourierguy.co.za/track";

/**
 * The courier's own tracking page for one parcel, the way their Track form opens it (?ref=), or
 * null when it isn't a tracking number they issue: only letters and digits, so nothing else can
 * ride along in the link.
 */
export function courierTrackingUrl(ref: string | null | undefined): string | null {
  const value = ref?.trim().toUpperCase() ?? "";
  if (!/^[A-Z0-9]{4,20}$/.test(value)) return null;
  return `${COURIER_TRACKING_PAGE}?ref=${encodeURIComponent(value)}`;
}

/** One line of a packed order, as the parcel rule needs it. */
export interface ParcelLine {
  qty: number;
  name: string;
  weightGrams: number | null;
  dimensionsMm: { l?: number; w?: number; h?: number } | null;
}

export interface Parcel {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg: number;
  description: string;
  itemCount: number;
  /** True when a product had no weight or size and a stand-in was used. */
  estimated: boolean;
}

/**
 * Standard boxes, smallest first. PLACEHOLDERS until the client says which boxes they pack into
 * (C6); only these numbers change when they do.
 */
export const BOXES = [
  { lengthCm: 30, widthCm: 20, heightCm: 15 },
  { lengthCm: 40, widthCm: 30, heightCm: 25 },
  { lengthCm: 60, widthCm: 40, heightCm: 40 },
] as const;
/** The standard boxes as packers choose them. */
export const PACKING_BOXES = [
  { key: "S", label: "Small box", ...BOXES[0] },
  { key: "M", label: "Medium box", ...BOXES[1] },
  { key: "L", label: "Large box", ...BOXES[2] },
] as const;
/** Most a single parcel may weigh before the goods go into another box. */
export const MAX_PARCEL_KG = 25;
/**
 * Packing each box adds (the box, tape, filler). The database's weight learning takes the same 300 g
 * off each weighed box (private.learn_weights); change both together.
 */
export const PACKING_GRAMS = 300;
/**
 * The courier charges by the weight or by the size, whichever is more: length × width × height in
 * cm ÷ 5000 for The Courier Guy's local services (their sandbox, 2026-12-16). Their economy road
 * services divide by 4000, so the same box can cost more on a long route: what's charged to the
 * shopper is priced on this one rule; what the courier really charged is kept beside it.
 */
export const VOLUMETRIC_DIVISOR = 5000;
/** Stand-ins for a product with no weight or size yet. */
const FALLBACK_GRAMS = 500;
const FALLBACK_MM = { l: 100, w: 100, h: 100 };
/** Goods never fill a box exactly. */
const FILL = 0.8;

const boxVolume = (b: (typeof BOXES)[number]) => b.lengthCm * b.widthCm * b.heightCm;

/** A box as the courier measures it: whole centimetres, and its weight on the scale. */
export interface MeasuredBox {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg: number;
}

/**
 * The weight a set of boxes ships at: their total weight or their total size (÷ VOLUMETRIC_DIVISOR),
 * whichever is more, rounded up to the next 0.1 kg. The courier compares the two over the whole
 * shipment, not box by box (their sandbox's charged_weight). Worked in whole grams and tenths of a
 * kilogram, so the same boxes always give the same answer.
 */
export function shippingKg(boxes: readonly MeasuredBox[]): number {
  let grams = 0;
  let cm3 = 0;
  for (const b of boxes) {
    grams += Math.round(b.weightKg * 1000);
    cm3 += b.lengthCm * b.widthCm * b.heightCm;
  }
  // Tenths of a kilogram: 100 g each; by size, cm³ ÷ divisor is kg, so cm³ × 10 ÷ divisor is tenths.
  const tenths = Math.max(Math.ceil(grams / 100), Math.ceil((cm3 * 10) / VOLUMETRIC_DIVISOR));
  return tenths / 10;
}

// ─── Weighing packed boxes ─────────────────────────────────────────────────────────────────────
// Staff record each packed box (the admin, and the Alert Picker handheld). The limits are the
// database's own (order_set_parcels), so a slip shows on the screen before it's refused there.

/** The most boxes one order goes in. */
export const MAX_BOXES = 20;
/** A box's sides, in whole centimetres. */
export const BOX_SIDE_CM = { min: 1, max: 300 } as const;
/** A packed box's weight on the scale, in grams. */
export const BOX_GRAMS = { min: 10, max: 70_000 } as const;

/** A packed box as staff recorded it: its sides, and its weight on the scale with the packing. */
export interface RecordedBox {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightGrams: number;
}

export type PackingBoxKey = (typeof PACKING_BOXES)[number]["key"];

/** A box being filled in: a standard size or its own sides, and the scale's reading, as typed. */
export interface BoxDraft {
  size: PackingBoxKey | "other";
  l: string;
  w: string;
  h: string;
  kg: string;
}

/** Another box, before anyone has said what it is. */
export const BLANK_BOX: BoxDraft = { size: "M", l: "", w: "", h: "", kg: "" };

/** The standard box with exactly these sides, if it is one. */
export function packingBoxOf(b: { lengthCm: number; widthCm: number; heightCm: number }) {
  return PACKING_BOXES.find((p) => p.lengthCm === b.lengthCm && p.widthCm === b.widthCm && p.heightCm === b.heightCm);
}

/**
 * What the scale says, typed in kilograms ("2.35", "2,35", "0.8", ".5", "2.", "2.35 kg"), in whole grams.
 * Read as digits, never through a float. Null when it isn't a weight in kilograms: "2350" (grams
 * typed in the kg field) is refused, not taken as 2.35 tonnes.
 */
export function kgToGrams(input: string): number | null {
  const m = /^(\d{0,2})(?:[.,](\d{0,3}))?\s*(?:kg)?$/i.exec(input.trim());
  if (!m || (m[1] === "" && !m[2])) return null;
  return Number(m[1] || "0") * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
}

/** 2350 g → "2.35": kilograms, the way a scale shows them, without trailing zeros. */
export function gramsToKg(grams: number): string {
  const whole = Math.floor(grams / 1000);
  const rest = grams % 1000;
  return rest ? `${whole}.${String(rest).padStart(3, "0").replace(/0+$/, "")}` : String(whole);
}

/** "Medium box, 40 × 30 × 25 cm", or "Box, 52 × 31 × 18 cm" for one of its own size. */
export function describeBox(b: { lengthCm: number; widthCm: number; heightCm: number }): string {
  return `${packingBoxOf(b)?.label ?? "Box"}, ${b.lengthCm} × ${b.widthCm} × ${b.heightCm} cm`;
}

/**
 * A box as filled in, checked against the database's limits. When it isn't right, the sentence to
 * show instead. `which` names it in that sentence: "the box", or "box 2" when there are several.
 */
export function boxFromDraft(d: BoxDraft, which: string): RecordedBox | string {
  const preset = PACKING_BOXES.find((b) => b.key === d.size);
  const sides = preset
    ? [preset.lengthCm, preset.widthCm, preset.heightCm]
    : [d.l, d.w, d.h].map((v) => (/^\d{1,3}$/.test(v.trim()) ? Number(v.trim()) : Number.NaN));
  if (sides.some((v) => !Number.isInteger(v) || v < BOX_SIDE_CM.min || v > BOX_SIDE_CM.max)) {
    return `Give ${which}’s length, width and height in whole cm, from ${BOX_SIDE_CM.min} to ${BOX_SIDE_CM.max}.`;
  }
  const grams = kgToGrams(d.kg);
  if (grams === null || grams < BOX_GRAMS.min || grams > BOX_GRAMS.max) {
    return `Weigh ${which} and type its weight in kg, like 2.35 (up to ${BOX_GRAMS.max / 1000} kg).`;
  }
  return { lengthCm: sides[0]!, widthCm: sides[1]!, heightCm: sides[2]!, weightGrams: grams };
}

/** Every box filled in, or the first thing wrong. One box is "the box"; several are numbered. */
export function boxesFromDrafts(drafts: readonly BoxDraft[]): RecordedBox[] | string {
  if (drafts.length === 0 || drafts.length > MAX_BOXES) return `Record 1 to ${MAX_BOXES} boxes.`;
  const boxes: RecordedBox[] = [];
  for (const [i, d] of drafts.entries()) {
    const box = boxFromDraft(d, drafts.length === 1 ? "the box" : `box ${i + 1}`);
    if (typeof box === "string") return box;
    boxes.push(box);
  }
  return boxes;
}

/** A recorded box, back in the form to change it. */
export function draftFromBox(b: RecordedBox): BoxDraft {
  return {
    size: packingBoxOf(b)?.key ?? "other",
    l: String(b.lengthCm),
    w: String(b.widthCm),
    h: String(b.heightCm),
    kg: gramsToKg(b.weightGrams),
  };
}

/** The weight recorded boxes ship at (shippingKg). */
export function recordedShippingKg(boxes: readonly RecordedBox[]): number {
  return shippingKg(boxes.map((b) => ({ ...b, weightKg: b.weightGrams / 1000 })));
}

/** What recorded boxes weigh on the scale together, in grams. */
export const recordedGrams = (boxes: readonly RecordedBox[]): number => boxes.reduce((sum, b) => sum + b.weightGrams, 0);

/**
 * Where weighing starts: the boxes the parcel rule (buildParcels) would choose for the goods, each
 * with its weight still to come from the scale. A packer who used another box just picks it.
 */
export function suggestedBoxes(lines: readonly ParcelLine[]): BoxDraft[] {
  const parcels = buildParcels(lines).slice(0, MAX_BOXES);
  if (parcels.length === 0) return [BLANK_BOX];
  return parcels.map((p): BoxDraft => {
    const preset = packingBoxOf(p);
    return preset
      ? { ...BLANK_BOX, size: preset.key }
      : { size: "other", l: String(p.lengthCm), w: String(p.widthCm), h: String(p.heightCm), kg: "" };
  });
}

/**
 * The parcels a packed order goes in: goods by volume and weight into the smallest standard box
 * that holds them, more boxes when one won't do. Each unit is placed whole.
 */
export function buildParcels(lines: readonly ParcelLine[]): Parcel[] {
  const units: { grams: number; cm3: number; longestCm: number; name: string; estimated: boolean }[] = [];
  for (const line of lines) {
    const d = line.dimensionsMm;
    const sized = d?.l !== undefined && d.w !== undefined && d.h !== undefined;
    const mm = sized ? { l: d.l!, w: d.w!, h: d.h! } : FALLBACK_MM;
    const estimated = line.weightGrams === null || !sized;
    for (let i = 0; i < line.qty; i++) {
      units.push({
        grams: line.weightGrams ?? FALLBACK_GRAMS,
        cm3: (mm.l * mm.w * mm.h) / 1000,
        longestCm: Math.max(mm.l, mm.w, mm.h) / 10,
        name: line.name,
        estimated,
      });
    }
  }
  if (units.length === 0) return [];

  const largest = BOXES[BOXES.length - 1]!;
  const fits = (b: (typeof BOXES)[number], grams: number, cm3: number, longest: number) =>
    cm3 <= boxVolume(b) * FILL && longest <= b.lengthCm && (grams + PACKING_GRAMS) / 1000 <= MAX_PARCEL_KG;

  // Biggest first, so the large items set the boxes and small ones fill in.
  units.sort((a, b) => b.cm3 - a.cm3);
  const loads: (typeof units)[] = [];
  for (const unit of units) {
    const load = loads.find((l) => {
      const grams = l.reduce((s, u) => s + u.grams, 0) + unit.grams;
      const cm3 = l.reduce((s, u) => s + u.cm3, 0) + unit.cm3;
      return fits(largest, grams, cm3, Math.max(unit.longestCm, ...l.map((u) => u.longestCm)));
    });
    if (load) load.push(unit);
    else loads.push([unit]);
  }

  return loads.map((load) => {
    const grams = load.reduce((s, u) => s + u.grams, 0);
    const cm3 = load.reduce((s, u) => s + u.cm3, 0);
    const longest = Math.max(...load.map((u) => u.longestCm));
    // An item longer than every box still ships; the parcel takes its length.
    const box = BOXES.find((b) => fits(b, grams, cm3, longest)) ?? largest;
    const names = [...new Set(load.map((u) => u.name))];
    return {
      lengthCm: Math.max(box.lengthCm, Math.ceil(longest)),
      widthCm: box.widthCm,
      heightCm: box.heightCm,
      weightKg: Math.round(grams + PACKING_GRAMS) / 1000,
      description: names.length === 1 ? names[0]! : `Stationery (${load.length} items)`,
      itemCount: load.length,
      estimated: load.some((u) => u.estimated),
    };
  });
}
