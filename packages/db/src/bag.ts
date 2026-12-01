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

/**
 * What the shopper should hear when the database gave them a different quantity than they asked
 * for. One wording for web and app. `before` is how many they had before this change.
 * `ok: false` means nothing was added, so the change failed from the shopper's point of view.
 */
export function describeNotice(notice: BagNotice, before: number): { ok: boolean; text: string } {
  const added = notice.qty - before;
  switch (notice.reason) {
    case "ok":
      return { ok: true, text: "" };
    case "low_stock":
      return added > 0
        ? { ok: true, text: `Only ${notice.qty} left, so that's how many are in your bag.` }
        : { ok: false, text: `You already have the last ${notice.qty}.` };
    case "out_of_stock":
      return { ok: false, text: "Sold out, sorry: someone got there first." };
    case "item_limit":
      return added > 0
        ? { ok: true, text: `You can have up to ${notice.qty} of these per order.` }
        : { ok: false, text: `${notice.qty} is the most you can have of this per order.` };
    case "bag_limit":
      return { ok: added > 0, text: "Your bag is full. Check out, or take something out to add more." };
    case "bag_full":
      return { ok: false, text: "Your bag has as many different items as it can hold." };
    case "unavailable":
      return { ok: false, text: "That item is no longer sold." };
  }
}

/** A line that changed while its hold had lapsed, said plainly. */
export function describeRefreshNotice(notice: BagNotice, name: string): string {
  return notice.qty === 0
    ? `${name} sold out while you were away, so we took it out.`
    : `Only ${notice.qty} of ${name} left, so we've updated your bag.`;
}
