/**
 * The bag's shapes and limits, with no catalogue attached. A stored bag holds only what the
 * shopper chose (product, option, quantity); prices, stock limits and totals are always worked
 * out on the server from a catalogue (Catalogue.priceBag).
 */
import { z } from "zod";
import type { CategorySlug } from "./catalogue/schema";

export const MAX_LINE_QTY = 99;
export const MAX_BAG_LINES = 60;

export const bagLineSchema = z.object({
  slug: z.string().min(1).max(80),
  option: z.string().min(1).max(40).optional(),
  qty: z.number().int().min(1).max(MAX_LINE_QTY),
});
export const bagSchema = z.array(bagLineSchema).max(MAX_BAG_LINES);
export type BagLine = z.infer<typeof bagLineSchema>;

export function lineKey(slug: string, option?: string): string {
  return option ? `${slug}--${option}` : slug;
}

export interface PricedLine {
  key: string;
  slug: string;
  option?: string;
  optionLabel?: string;
  name: string;
  brand: string;
  category: CategorySlug;
  image?: string;
  qty: number;
  /** Most the shopper can have of this line right now. */
  maxQty: number;
  unitPriceCents: number;
  /** What the unit would cost without a bulk tier, to show the saving. */
  regularUnitPriceCents: number;
  lineTotalCents: number;
  bulkApplied: boolean;
}

export interface PricedBag {
  lines: PricedLine[];
  /** Total units across all lines. */
  count: number;
  subtotalCents: number;
}
