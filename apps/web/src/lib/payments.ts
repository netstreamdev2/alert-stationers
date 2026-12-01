/**
 * The one payment interface. Providers (PayFast, Yoco, later Payflex) plug in here; whichever is
 * configured, an order is marked paid only by recordPayment, called from a verified server-side
 * notification, never from a shopper's browser.
 *
 * Until a real provider is connected, PAYMENT_PROVIDER=mock enables a test gateway page. It is
 * refused on Vercel production, so it can never ship as a back door.
 */
import { serviceDb } from "./supabase-service";

export type ProviderId = "mock" | "payfast" | "yoco" | "payflex";

export function activeProvider(): ProviderId | null {
  const configured = process.env.PAYMENT_PROVIDER;
  if (configured === "mock") {
    if (process.env.VERCEL_ENV === "production") throw new Error("The mock payment gateway can't run in production");
    return "mock";
  }
  return null;
}

export type PaymentRecord =
  | { status: string; replayed?: boolean; mismatch?: boolean; shortfall?: boolean }
  | { error: string };

/**
 * Record one provider notification against an order: exactly once per provider transaction, with
 * the amount checked against the order total. Only call after verifying the notification itself
 * (signature, source, merchant).
 */
export async function recordPayment(input: {
  orderId: string;
  provider: ProviderId;
  providerRef: string;
  amountCents: number;
  outcome: "paid" | "failed";
}): Promise<PaymentRecord> {
  const { data, error } = await serviceDb().rpc("order_record_payment", {
    p_order: input.orderId,
    p_provider: input.provider,
    p_provider_ref: input.providerRef,
    p_amount_cents: input.amountCents,
    p_outcome: input.outcome,
  });
  if (error) return { error: error.message };
  return data as PaymentRecord;
}
