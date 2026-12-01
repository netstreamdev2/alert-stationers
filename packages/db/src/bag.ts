/**
 * The bag as the database returns it (bag_get, bag_set_line, bag_refresh). Web and app parse
 * every response through this schema, which drops unknown keys. Prices are not here: the server
 * prices the bag with @alert/core after reading it.
 */
import { z } from "zod";

export const bagNoticeReasonSchema = z.enum([
  /** The change went through as asked. */
  "ok",
  /** Hit the product's (or the shop's) per-item limit. */
  "item_limit",
  /** Hit the total units a bag may hold. */
  "bag_limit",
  /** The bag already has the maximum number of different items. */
  "bag_full",
  /** Fewer left than asked for; the line holds what's left. */
  "low_stock",
  /** None left; the line was removed. */
  "out_of_stock",
  /** No longer sold; the line was removed. */
  "unavailable",
]);

export const bagNoticeSchema = z.object({
  variantId: z.uuid(),
  sku: z.string(),
  requested: z.number().int().nonnegative(),
  qty: z.number().int().nonnegative(),
  reason: bagNoticeReasonSchema,
});

export const bagLineSchema = z.object({
  variantId: z.uuid(),
  sku: z.string(),
  productSlug: z.string(),
  option: z.string().nullable(),
  qty: z.number().int().positive(),
  /** False once the bag's holds have expired, until the next bag_refresh re-checks it. */
  held: z.boolean(),
});

export const bagSnapshotSchema = z.object({
  cartId: z.uuid().nullable(),
  holdsExpireAt: z.iso.datetime({ offset: true }).nullable(),
  lines: z.array(bagLineSchema).max(200),
  notices: z.array(bagNoticeSchema).default([]),
});

export type BagNoticeReason = z.infer<typeof bagNoticeReasonSchema>;
export type BagNotice = z.infer<typeof bagNoticeSchema>;
export type DbBagLine = z.infer<typeof bagLineSchema>;
export type BagSnapshot = z.infer<typeof bagSnapshotSchema>;
