import { fieldErrors } from "@alert/core";
import { deliveryRequestSchema } from "@alert/core/delivery-schema";
import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import { deliveryAnswer } from "@/lib/delivery-check";

/**
 * POST /api/v1/delivery: what delivery costs the app's bag. The shopper's access token comes as a
 * bearer token, a guest's too (the bag belongs to their session), and Supabase Auth verifies it.
 * Without an address it's the bag's estimate; with one (signed-in shoppers only) the courier is
 * asked about the address, and the answer comes sealed for checkout to send back with the order.
 * The answer is parsed through the shared schema on its way out.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return Response.json({ error: "There's no bag to price yet." }, { status: 401 });

  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const {
    data: { user },
  } = await db.auth.getUser(token);
  if (!user) return Response.json({ error: "There's no bag to price yet." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = deliveryRequestSchema.safeParse(body ?? {});
  if (!parsed.success) return Response.json({ error: "Please check the address.", fields: fieldErrors(parsed.error) }, { status: 422 });

  const signedIn = !user.is_anonymous && Boolean(user.email);
  const result = await deliveryAnswer(db, signedIn ? user.id : null, parsed.data.address);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.answer, { headers: { "Cache-Control": "no-store" } });
}
