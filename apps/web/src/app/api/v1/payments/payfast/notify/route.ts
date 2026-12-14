import { verifyItn } from "@alert/payments/payfast";
import { activeProvider, logPaymentNotification, payfastConfig, recordPayment } from "@/lib/payments";
import { clientIp } from "@/lib/request-ip";

/**
 * POST /api/v1/payments/payfast/notify: PayFast's Instant Transaction Notification (ITN), the
 * only thing that can mark an order paid. The shopper's redirect back to the store is UX only.
 *
 * verifyItn checks the signature, merchant, source address, references and amount, then asks
 * PayFast's own server to confirm the data. Only then does order_record_payment record it, once
 * per PayFast transaction, checking the amount against the order. Every notification is logged.
 *
 * Answers: 200 once handled (PayFast stops sending). 400 for a notification we refuse. 503 when
 * our side failed (PayFast retries: immediately, after 10 minutes, then less and less often).
 */
const MAX_BODY = 8192;

export async function POST(request: Request): Promise<Response> {
  let config;
  try {
    if (activeProvider() !== "payfast") return new Response(null, { status: 404 });
    config = payfastConfig();
  } catch (error) {
    console.error("PayFast is misconfigured:", (error as Error).message);
    return new Response(null, { status: 503 });
  }

  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return new Response(null, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 });

  const sourceIp = clientIp(request.headers);
  const result = await verifyItn(raw, sourceIp, config);
  const refs = { orderRef: result.fields.m_payment_id, providerRef: result.fields.pf_payment_id };

  if (!result.ok) {
    await logPaymentNotification({ provider: "payfast", sourceIp, verdict: "rejected", reason: result.reason, ...refs, fields: result.fields });
    return new Response(null, { status: result.retry ? 503 : 400 });
  }

  const { payment } = result;
  const recorded = await recordPayment({
    orderId: payment.orderId,
    provider: "payfast",
    providerRef: payment.pfPaymentId,
    amountCents: payment.amountCents,
    outcome: payment.complete ? "paid" : "failed",
  });
  if ("error" in recorded) {
    await logPaymentNotification({ provider: "payfast", sourceIp, verdict: "failed", reason: recorded.error, ...refs, fields: result.fields });
    return new Response(null, { status: 503 });
  }

  const outcome = !payment.complete
    ? `not complete: ${payment.status}`
    : recorded.replayed
      ? "replayed"
      : recorded.mismatch
        ? "amount mismatch"
        : recorded.refund_due
          ? "refund due"
          : recorded.shortfall
            ? "paid, with a shortfall"
            : "paid";
  await logPaymentNotification({ provider: "payfast", sourceIp, verdict: "recorded", reason: outcome, ...refs, fields: result.fields });
  return new Response(null, { status: 200 });
}
