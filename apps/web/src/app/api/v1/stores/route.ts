import { getStores } from "@/lib/stores";

/**
 * GET /api/v1/stores: the stores a shopper can collect from, for the app. Public data only
 * (address, pin, phone, hours), read with the public key and sent through the shared schema.
 */
export async function GET() {
  const stores = await getStores();
  return Response.json(
    { stores },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff" } },
  );
}
