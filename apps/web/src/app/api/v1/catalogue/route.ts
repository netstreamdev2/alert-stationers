import { buildCatalogueResponse } from "@alert/core";

/**
 * GET /api/v1/catalogue: the shopper-safe catalogue for the apps. Public data only:
 * the payload goes through the shared public schema, which drops every admin field.
 * Read-only, so there's nothing to authenticate; writes (bag, orders) get their own
 * authenticated endpoints.
 */
export function GET() {
  return Response.json(buildCatalogueResponse(), {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
