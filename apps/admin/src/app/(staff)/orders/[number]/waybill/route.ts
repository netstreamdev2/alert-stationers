import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** GET /orders/[number]/waybill?s=<shipment id>: the waybill PDF, fetched from the store as this staff member. */
export async function GET(request: Request) {
  await requireStaff(["order_handler"]);
  const id = new URL(request.url).searchParams.get("s") ?? "";
  if (!UUID.test(id)) return new Response("Unknown shipment", { status: 404 });
  const db = await staffDb();
  const {
    data: { session },
  } = await db.auth.getSession();
  if (!session) return new Response("Sign in again", { status: 401 });
  const response = await fetch(`${process.env.WEB_ORIGIN}/api/v1/staff/shipments/${id}/label`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  }).catch(() => null);
  if (!response?.ok || response.headers.get("content-type") !== "application/pdf") {
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    return new Response(body?.error ?? "The waybill couldn't be fetched. Try again.", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(response.body, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="waybill-${id.slice(0, 8)}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
