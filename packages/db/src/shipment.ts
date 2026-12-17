/**
 * Courier shipments: the shapes of shipment_begin's answer (what the server needs to book), and of
 * a shipment as staff and shoppers read it. Unknown keys are dropped.
 */
import { z } from "zod";

const SHIPMENT_STATUSES = ["booking", "booked", "collected", "in_transit", "out_for_delivery", "delivered", "failed", "cancelled"] as const;
export const shipmentStatusSchema = z.enum(SHIPMENT_STATUSES);

const text = (max: number) => z.string().max(max);

export const shipmentBeginSchema = z.object({
  shipmentId: z.string().uuid(),
  order: z.object({
    id: z.string().uuid(),
    number: text(20),
    contact: z.object({ name: text(120), phone: text(30), email: text(254).optional() }),
    address: z.object({
      street: text(200),
      suburb: text(120).optional().default(""),
      city: text(120),
      province: text(60),
      postalCode: text(10),
    }),
    subtotalCents: z.number().int().nonnegative(),
  }),
  from: z.object({
    name: text(80),
    street: text(120).nullable(),
    suburb: text(80).nullable(),
    city: text(80).nullable(),
    province: text(40),
    postalCode: text(4).nullable(),
    phone: text(30).nullable(),
  }),
  lines: z.array(
    z.object({
      qty: z.number().int().positive(),
      name: text(200),
      weightGrams: z.number().int().positive().nullable(),
      dimensionsMm: z.object({ l: z.number().positive(), w: z.number().positive(), h: z.number().positive() }).partial().nullable(),
    }),
  ),
  /** The boxes as packed: each one's size and its weight on the scale (order_set_parcels). */
  parcels: z
    .array(
      z.object({
        lengthCm: z.number().int().min(1).max(300),
        widthCm: z.number().int().min(1).max(300),
        heightCm: z.number().int().min(1).max(300),
        weightGrams: z.number().int().min(10).max(70_000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});
export type ShipmentBegin = z.infer<typeof shipmentBeginSchema>;

export const SHIPMENT_SELECT =
  "id, status, provider, tracking_ref, service, problem, parcels, eta_from, eta_to, from_hub, to_hub, created_at, checked_at, shipment_events(at, status, description, location)";

export const shipmentSchema = z.object({
  id: z.string().uuid(),
  status: shipmentStatusSchema,
  provider: z.enum(["mock", "shiplogic"]).nullable(),
  tracking_ref: z.string().nullable(),
  service: z.string().nullable(),
  problem: z.string().nullable(),
  /** Only how many boxes it is: their sizes and weights are for staff. */
  parcels: z.array(z.unknown()).transform((boxes) => boxes.length),
  eta_from: z.string().nullable(),
  eta_to: z.string().nullable(),
  from_hub: z.string().nullable(),
  to_hub: z.string().nullable(),
  created_at: z.string(),
  checked_at: z.string().nullable(),
  shipment_events: z.array(
    z.object({ at: z.string(), status: shipmentStatusSchema, description: z.string(), location: z.string().nullable() }),
  ),
});
export type Shipment = z.infer<typeof shipmentSchema>;

/** The shipment worth showing: the live one, else the latest (a failed booking shows its problem). */
export function currentShipment(rows: unknown): Shipment | null {
  const parsed = z.array(shipmentSchema).safeParse(rows);
  if (!parsed.success) return null;
  const sorted = [...parsed.data].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const live = sorted.find((s) => s.status !== "failed" && s.status !== "cancelled");
  const pick = live ?? sorted[0] ?? null;
  return pick ? { ...pick, shipment_events: [...pick.shipment_events].sort((a, b) => b.at.localeCompare(a.at)) } : null;
}
