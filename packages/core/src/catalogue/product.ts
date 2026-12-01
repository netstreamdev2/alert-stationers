/**
 * Rules about one product, with no catalogue attached. They take the shopper-safe product shape,
 * which a full seed Product also satisfies, so the same rule serves the store, the app and the
 * demo admin.
 */
import type { PublicOption, PublicProduct } from "./public-schema";
import type { SchoolList, StockState } from "./schema";

/** At or below this many units, a product shows as low stock. */
export const LOW_STOCK_THRESHOLD = 5;

export function totalStock(product: PublicProduct): number {
  if (product.options) return product.options.values.reduce((sum, o) => sum + o.stock, 0);
  return product.stock ?? 0;
}

export function stockState(product: PublicProduct): StockState {
  const units = totalStock(product);
  if (units <= 0) return "out";
  if (units <= LOW_STOCK_THRESHOLD) return "low";
  return "in";
}

export function getOption(product: PublicProduct, key: string): PublicOption {
  const option = product.options?.values.find((o) => o.key === key);
  if (!option) throw new Error(`Unknown option "${key}" for ${product.slug}`);
  return option;
}

/** Units a shopper can buy: the option's stock, or the product's. */
export function availableUnits(product: PublicProduct, optionKey?: string): number {
  return optionKey ? getOption(product, optionKey).stock : totalStock(product);
}

/** Lowest and highest unit price across options (equal when there's a single price). */
export function priceRangeCents(product: PublicProduct): { min: number; max: number } {
  if (product.special) return { min: product.special.priceCents, max: product.special.priceCents };
  const prices = product.options?.values.map((o) => o.priceCents ?? product.priceCents) ?? [product.priceCents];
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export function schoolListUnitCount(list: SchoolList): number {
  return list.items.reduce((sum, item) => sum + item.qty, 0);
}
