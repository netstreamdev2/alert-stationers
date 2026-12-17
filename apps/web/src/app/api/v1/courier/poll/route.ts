import { timingSafeEqual } from "node:crypto";
import { refreshDueShipments } from "@/lib/courier/shipments";

/**
 * GET /api/v1/courier/poll: the scheduled tracking check (Vercel Cron sends
 * "Authorization: Bearer $CRON_SECRET"). Catches anything a courier webhook missed.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || secret.length < 16 || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return new Response(null, { status: 401 });
  }
  const result = await refreshDueShipments();
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
