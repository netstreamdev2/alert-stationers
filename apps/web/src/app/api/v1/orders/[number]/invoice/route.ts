import { collectPassFor } from "@/lib/collect-pass";
import { invoicePdf } from "@/lib/order-pdf";
import { readOrder } from "@/lib/orders";
import { shopperFromRequest } from "@/lib/request-shopper";

/** GET /api/v1/orders/:number/invoice: the PDF invoice for one of the shopper's own paid orders. */
export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const shopper = await shopperFromRequest(request);
  if (!shopper) return new Response("Sign in first.", { status: 401 });
  const order = await readOrder(number, { db: shopper.db, userId: shopper.account.id });
  if (!order?.paidAt) return new Response("There’s no invoice for that order.", { status: 404 });
  const pdf = await invoicePdf(order, await collectPassFor(order, shopper.db));
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Alert-Stationers-${order.id}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
