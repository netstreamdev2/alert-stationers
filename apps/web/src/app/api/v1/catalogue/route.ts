import { getCatalogue } from "@/lib/catalogue";

/**
 * GET /api/v1/catalogue: the shopper-safe catalogue for the apps, from the database. Public data
 * only: it's read with the public key and sent through the shared public schema, which drops
 * every admin field. Read-only, so there's nothing to authenticate; the bag and orders get their
 * own authenticated endpoints.
 */
export async function GET() {
  const catalogue = await getCatalogue();
  return Response.json(catalogue.toResponse(), {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
