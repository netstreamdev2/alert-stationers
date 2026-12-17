import { z } from "zod";
import { bookShipment } from "@/lib/courier/shipments";
import { staffFromRequest } from "@/lib/staff-request";

/**
 * POST /api/v1/staff/shipments { orderId }: book a packed order with the courier. For the admin
 * and the handheld app, with the staff member's own token; the database checks their role again.
 */
export async function POST(request: Request) {
  const staff = await staffFromRequest(request, ["order_handler"]);
  if (!staff) return Response.json({ error: "Sign in as an order handler (with your authenticator) to book couriers." }, { status: 403 });
  const body = z.object({ orderId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Which order?" }, { status: 400 });
  const result = await bookShipment(staff, body.data.orderId);
  return Response.json(result, { status: result.ok ? 200 : 422, headers: { "Cache-Control": "no-store" } });
}
