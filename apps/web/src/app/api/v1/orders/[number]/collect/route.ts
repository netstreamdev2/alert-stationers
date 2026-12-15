import { collectPassFor } from "@/lib/collect-pass";
import { readOrder } from "@/lib/orders";
import { shopperFromRequest } from "@/lib/request-shopper";

/**
 * GET /api/v1/orders/:number/collect: the collection code for one of the shopper's own orders,
 * for the app. Only while the order can be collected (paid, not yet collected or cancelled).
 */
export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const shopper = await shopperFromRequest(request);
  if (!shopper) return Response.json({ error: "Sign in first." }, { status: 401, headers });
  const order = await readOrder(number, { db: shopper.db, userId: shopper.account.id });
  if (!order) return Response.json({ error: "We couldn’t find that order." }, { status: 404, headers });
  const pass = await collectPassFor(order, shopper.db);
  if (!pass) return Response.json({ error: "There’s nothing to collect on this order." }, { status: 404, headers });
  return Response.json({ number: order.id, code: pass.code }, { headers });
}
