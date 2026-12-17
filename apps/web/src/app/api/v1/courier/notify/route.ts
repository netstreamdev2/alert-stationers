import { timingSafeEqual } from "node:crypto";
import { nudgeShipment } from "@/lib/courier/shipments";

/**
 * POST /api/v1/courier/notify?k=…: the courier's webhook. Only a nudge: we take a tracking number
 * from it and re-read that shipment from the courier's API, so a forged call can't change an order.
 * The secret in the URL just keeps strangers from making us call the courier; each shipment is
 * re-read at most once a minute. Always answers 204, so callers learn nothing.
 */
export async function POST(request: Request) {
  const secret = process.env.COURIER_WEBHOOK_SECRET;
  const given = new URL(request.url).searchParams.get("k") ?? "";
  if (!secret || secret.length < 16 || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return new Response(null, { status: 204 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const ref = [body?.short_tracking_reference, body?.tracking_reference].find((v): v is string => typeof v === "string" && /^[A-Za-z0-9-]{4,60}$/.test(v));
  if (ref) await nudgeShipment(ref).catch(() => undefined);
  return new Response(null, { status: 204 });
}
