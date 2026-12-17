import { z } from "zod";
import { refreshShipment } from "@/lib/courier/shipments";
import { staffFromRequest } from "@/lib/staff-request";

/** POST /api/v1/staff/shipments/[id]/refresh: ask the courier where the parcel is, now. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await staffFromRequest(request, ["order_handler"]);
  if (!staff) return Response.json({ error: "Sign in as an order handler to check couriers." }, { status: 403 });
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return Response.json({ error: "Unknown shipment." }, { status: 404 });
  // Read as the staff member: they must be able to see it.
  const { data: s } = await staff.from("shipments").select("id, provider, provider_ref, tracking_ref").eq("id", id.data).maybeSingle();
  if (!s) return Response.json({ error: "Unknown shipment." }, { status: 404 });
  const result = await refreshShipment(s);
  return Response.json(result, { status: result.ok ? 200 : 502, headers: { "Cache-Control": "no-store" } });
}
