import { askForWatcher } from "@/lib/courier/shipments";
import { readOrder } from "@/lib/orders";
import { shopperFromRequest } from "@/lib/request-shopper";

/**
 * POST /api/v1/orders/:number/tracking: the shopper (web or app) is looking at their parcel, so ask
 * the courier where it is. However many ask, the courier is called at most once every two minutes
 * per parcel. The answer isn't in the reply: it's saved, and reaches every open page through Realtime.
 */
export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  const shopper = await shopperFromRequest(request);
  if (!shopper) return Response.json({ error: "Sign in first." }, { status: 401, headers });
  const order = await readOrder(number, { db: shopper.db, userId: shopper.account.id });
  if (!order || order.method !== "courier") return Response.json({ error: "We can’t find that parcel." }, { status: 404, headers });
  return Response.json({ result: await askForWatcher(order.dbId) }, { headers });
}
