import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import { placeOrder } from "@/lib/checkout";
import { signPayLink } from "@/lib/order-links";

/**
 * POST /api/v1/checkout: the app's checkout. The shopper's own access token comes as a bearer
 * token; Supabase Auth verifies it, guests are refused, and the order is placed as that shopper by
 * the same code the website uses. The answer includes a short-lived payment link for that order,
 * unless the wallet paid for all of it.
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return Response.json({ error: "Sign in to check out." }, { status: 401 });

  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const {
    data: { user },
  } = await db.auth.getUser(token);
  if (!user || user.is_anonymous || !user.email) return Response.json({ error: "Sign in to check out." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const details = typeof body === "object" && body && "details" in body ? body.details : null;
  const placed = await placeOrder(db, { id: user.id, email: user.email, createdAt: user.created_at }, details, "app");
  if (!placed.ok) {
    // delivery: the charge as it is now, when it isn't what the app showed.
    return Response.json({ error: placed.error, fields: placed.fields ?? {}, ...(placed.delivery ? { delivery: placed.delivery } : {}) }, { status: 422 });
  }

  // Paid in full from the wallet: nothing to pay, so no payment page.
  if (placed.paid) return Response.json({ number: placed.number, paid: true }, { headers: { "Cache-Control": "no-store" } });
  const origin = new URL(request.url).origin;
  return Response.json(
    {
      number: placed.number,
      paid: false,
      payUrl: `${origin}/checkout/pay/${placed.number}?t=${encodeURIComponent(signPayLink(placed.number))}`,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
