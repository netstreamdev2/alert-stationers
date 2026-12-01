/**
 * Builds the public catalogue the apps fetch. The store passes its database catalogue; the
 * default seed catalogue is for tests only. The public schema drops every admin-only field.
 */
import type { Catalogue } from "./catalogue";
import type { CatalogueResponse, PublicProduct } from "./public-schema";
import { seedCatalogue } from "./seed";

export function buildCatalogueResponse(catalogue: Catalogue<PublicProduct> = seedCatalogue): CatalogueResponse {
  return catalogue.toResponse();
}
