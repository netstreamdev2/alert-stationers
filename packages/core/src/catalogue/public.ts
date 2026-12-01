/**
 * The shopper-safe view of a product: everything a storefront or app screen needs,
 * nothing it mustn't see (cost price, supplier, reorder levels, bin location).
 * Use this whenever product data crosses into a client component.
 */
import type { PublicProduct } from "./public-schema";
import type { Product } from "./schema";

export type { PublicOption, PublicProduct } from "./public-schema";

export function toPublicProduct(p: Product): PublicProduct {
  return {
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    category: p.category,
    subcategory: p.subcategory,
    description: p.description,
    specs: p.specs,
    priceCents: p.priceCents,
    tags: p.tags,
    ...(p.special ? { special: { priceCents: p.special.priceCents, ...(p.special.endsAt ? { endsAt: p.special.endsAt } : {}) } } : {}),
    ...(p.stock !== undefined ? { stock: p.stock } : {}),
    ...(p.options
      ? {
          options: {
            kind: p.options.kind,
            values: p.options.values.map((o) => ({
              key: o.key,
              label: o.label,
              stock: o.stock,
              ...(o.swatch ? { swatch: o.swatch } : {}),
              ...(o.priceCents ? { priceCents: o.priceCents } : {}),
              ...(o.image ? { image: o.image } : {}),
            })),
          },
        }
      : {}),
    ...(p.bulk ? { bulk: p.bulk } : {}),
    ...(p.image ? { image: p.image } : {}),
    ...(p.gallery ? { gallery: p.gallery } : {}),
  };
}
