import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import { routeToStore } from "@/lib/store-route";

/**
 * POST /api/v1/stores/route: directions by road from the shopper to a store, for the app. Body
 * { storeId, from: { lat, lng } }; the location travels in the body, is used for this request
 * only, and is never stored or logged. Signed-in shoppers only (bearer token), within a budget.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return Response.json({ error: "Sign in to see directions." }, { status: 401 });

  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const body: unknown = await request.json().catch(() => null);
  const result = await routeToStore(db, body);
  const headers = { "Cache-Control": "no-store" };
  return result.ok
    ? Response.json(result.route, { headers })
    : Response.json({ error: result.error }, { status: result.status, headers });
}
