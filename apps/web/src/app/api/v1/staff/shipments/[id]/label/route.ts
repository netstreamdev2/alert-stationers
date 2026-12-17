import { z } from "zod";
import { CourierError } from "@/lib/courier";
import { shipmentLabel } from "@/lib/courier/shipments";
import { staffFromRequest } from "@/lib/staff-request";

/** GET /api/v1/staff/shipments/[id]/label: the waybill PDF, for staff only. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await staffFromRequest(request, ["order_handler"]);
  if (!staff) return Response.json({ error: "Sign in as an order handler for waybills." }, { status: 403 });
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return Response.json({ error: "Unknown shipment." }, { status: 404 });
  try {
    const pdf = await shipmentLabel(staff, id.data);
    if (!pdf) return Response.json({ error: "No waybill for this shipment yet." }, { status: 404 });
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="waybill-${id.data.slice(0, 8)}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return Response.json({ error: e instanceof CourierError ? e.message : "The waybill couldn't be made." }, { status: 502 });
  }
}
