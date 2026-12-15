import { collectPassFor } from "@/lib/collect-pass";
import { collectPassPdf } from "@/lib/order-pdf";
import { readOrder } from "@/lib/orders";
import { shopperFromRequest } from "@/lib/request-shopper";

/** GET /api/v1/orders/:number/collect-pass: the collection pass as a PDF, while the order can be collected. */
export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const shopper = await shopperFromRequest(request);
  if (!shopper) return new Response("Sign in first.", { status: 401 });
  const order = await readOrder(number, { db: shopper.db, userId: shopper.account.id });
  const pass = order ? await collectPassFor(order, shopper.db) : null;
  if (!order || !pass) return new Response("There’s nothing to collect on that order.", { status: 404 });
  const pdf = await collectPassPdf(order, pass);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Collection-pass-${order.id}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
