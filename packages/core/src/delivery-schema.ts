/**
 * Delivery's shapes, with Zod (@alert/core/delivery-schema): the owner's settings as the database
 * keeps them, and the store API's delivery answer, which the server parses before sending and the
 * app parses again on arrival. No catalogue: light enough for the app.
 */
import { z } from "zod";
import { addressSchema } from "./address-schema";
import { ADDRESS_REACHES, type DeliveryPricing } from "./delivery";

const cents = z.number().int().nonnegative();
const isTenth = (kg: number) => Math.abs(kg * 10 - Math.round(kg * 10)) < 1e-9;

/**
 * Large or heavy order bands, as shop_settings.heavy_bands keeps them. The same rules as the
 * database's check (private.valid_heavy_bands): at most four, weights in tenths of a kilogram up to
 * 1000, amounts in whole cents up to R10 000, both strictly rising.
 */
export const heavyBandsSchema = z
  .array(
    z.strictObject({
      overKg: z.number().positive().max(1000).refine(isTenth, "Weights go to one decimal place"),
      cents: z.number().int().positive().max(1_000_000),
    }),
  )
  .max(4, "At most four weight bands")
  .refine((bands) => bands.every((b, i) => i === 0 || (b.overKg > bands[i - 1]!.overKg && b.cents > bands[i - 1]!.cents)), {
    message: "Each band needs a higher weight and a higher surcharge than the one before",
  });

/** The delivery columns of shop_settings. */
export const DELIVERY_SETTINGS_COLUMNS = "delivery_fee_cents, free_delivery_from_cents, heavy_bands, remote_surcharge_cents";

const settingsRowSchema = z.object({
  delivery_fee_cents: cents,
  free_delivery_from_cents: cents.nullable(),
  heavy_bands: heavyBandsSchema,
  remote_surcharge_cents: cents,
});

/** shop_settings' delivery columns → the pricing rule's input. Throws on a malformed row. */
export function pricingFromSettings(row: unknown): DeliveryPricing {
  const s = settingsRowSchema.parse(row);
  return {
    feeCents: s.delivery_fee_cents,
    freeFromCents: s.free_delivery_from_cents,
    heavyBands: s.heavy_bands,
    remoteCents: s.remote_surcharge_cents,
  };
}

// ─── POST /api/v1/delivery: the app's delivery answer ───────────────────────────────────────────

/** With an address (signed-in shoppers), the courier is asked about it; without, it's the bag's estimate. */
export const deliveryRequestSchema = z.object({ address: addressSchema.optional() });

export const deliveryChargeSchema = z.object({
  totalCents: cents,
  standardCents: cents,
  free: z.boolean(),
  heavyCents: cents,
  heavyOverKg: z.number().positive().nullable(),
  remoteCents: cents,
});

export const deliveryAnswerSchema = z.object({
  /** The goods total the delivery was priced on: the bag as the server holds it. */
  subtotalCents: cents,
  charge: deliveryChargeSchema,
  /** How much more the goods need for free delivery: null when it's never free, 0 when it is. */
  freeShortCents: cents.nullable(),
  /** The goods total delivery is free from; null: never. */
  freeFromCents: cents.nullable(),
  /** What an outlying address adds, to say so before the address is known. */
  remoteCents: cents,
  /** The courier's answer about the address, when one was given. Checkout sends the token back. */
  check: z.object({ reach: z.enum(ADDRESS_REACHES), token: z.string().min(20).max(1000) }).optional(),
});
export type DeliveryAnswer = z.infer<typeof deliveryAnswerSchema>;
