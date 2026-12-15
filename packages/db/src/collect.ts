/**
 * Collecting an order at the counter (collect_lookup). The admin and the picking apps parse every
 * answer through these schemas, which drop unknown keys.
 */
import { z } from "zod";

export const collectOrderSchema = z.object({
  id: z.uuid(),
  number: z.string().regex(/^AS-\d{6,9}$/),
  status: z.string(),
  /** The name on the order, for staff to check with the person at the counter. */
  name: z.string(),
  store: z.object({ name: z.string(), code: z.string() }).nullable(),
  /** What's in the box. */
  items: z.array(z.object({ name: z.string(), option: z.string().nullable(), qty: z.number().int() })),
  collectedAt: z.string().nullable(),
  collectedBy: z.string().nullable(),
});
export type CollectOrder = z.infer<typeof collectOrderSchema>;

export const collectLookupSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), order: collectOrderSchema }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(["wrong", "unreadable", "ambiguous", "locked"]),
    /** Wrong codes left before a 10-minute wait. */
    left: z.number().int().optional(),
  }),
]);
export type CollectLookup = z.infer<typeof collectLookupSchema>;

/** Why a code found nothing, in words for the person at the counter. */
export function collectProblem(answer: Extract<CollectLookup, { ok: false }>): string {
  switch (answer.reason) {
    case "wrong":
      return answer.left
        ? `That code isn't right. Check it with the customer: ${answer.left} more ${answer.left === 1 ? "try" : "tries"}, then a 10-minute wait.`
        : "That code isn't right, and that was the last try for 10 minutes.";
    case "unreadable":
      return "That isn't a collection code. It's 8 digits, or the QR on their order page.";
    case "ambiguous":
      return "Two orders share those digits. Scan the QR on their order page instead.";
    case "locked":
      return "Too many wrong codes. Wait 10 minutes, then try again.";
  }
}

/** Whether the box can go over the counter now. The database checks it again on hand-over. */
export function canHandOver(order: CollectOrder): boolean {
  return order.status === "packed" || order.status === "ready";
}
