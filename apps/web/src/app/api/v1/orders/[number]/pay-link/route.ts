import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import { signPayLink } from "@/lib/order-links";
import { readOrder } from "@/lib/orders";

/**
 * POST /api/v1/orders/:number/pay-link: a fresh payment link for the app, for an order that's still
 * waiting for payment (after a decline, or if the shopper closed the payment page). Only for the
 * shopper's own order: it's read with their token, so Row Level Security decides.
 */
export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const token = request.headers.get("authorization")?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return Response.json({ error: "Sign in first." }, { status: 401 });

  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const {
    data: { user },
  } = await db.auth.getUser(token);
  if (!user || user.is_anonymous) return Response.json({ error: "Sign in first." }, { status: 401 });

  const order = await readOrder(number, { db, userId: user.id });
  if (!order) return Response.json({ error: "We couldn't find that order." }, { status: 404 });
  if (order.paidAt) return Response.json({ error: "This order is already paid." }, { status: 409 });
  if (order.cancelledAt) return Response.json({ error: "This order's payment window has closed." }, { status: 409 });

  const origin = new URL(request.url).origin;
  return Response.json(
    { payUrl: `${origin}/checkout/pay/${order.id}?t=${encodeURIComponent(signPayLink(order.id))}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}
