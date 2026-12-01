/**
 * Builds the public catalogue the apps fetch from the storefront API. Server-only:
 * it reads the full catalogue, then sends it through the public schema, which drops
 * every admin-only field.
 */
import { catalogueResponseSchema, type CatalogueResponse } from "./public-schema";
import { toPublicProduct } from "./public";
import { categories, products } from "./seed";

export function buildCatalogueResponse(): CatalogueResponse {
  return catalogueResponseSchema.parse({
    version: 1,
    categories,
    products: products.map(toPublicProduct),
  });
}
