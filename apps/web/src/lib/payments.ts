/**
 * The one payment interface. PayFast is the provider (decided 2026-12-13); an order is marked paid
 * only by recordPayment, called from a verified server-side notification, never from a shopper's
 * browser.
 *
 * PAYMENT_PROVIDER picks it:
 * - "payfast": PayFast, in the mode PAYFAST_MODE names. Its sandbox pays with a fake wallet anyone
 *   can use, so on Vercel production it also needs PAYFAST_SANDBOX_ON_PRODUCTION=until-launch, set
 *   only while the site takes no real orders. Launch removes it and switches to live.
 * - "mock": the test gateway page, for local development only. Refused on Vercel production, so
 *   it can never ship as a back door.
 */
import { type PayfastConfig, readPayfastConfig } from "@alert/payments/payfast";
import { serviceDb } from "./supabase-service";

export type ProviderId = "mock" | "payfast";

export function activeProvider(): ProviderId | null {
  const configured = process.env.PAYMENT_PROVIDER;
  if (configured === "mock") {
    if (process.env.VERCEL_ENV === "production") throw new Error("The mock payment gateway can't run in production");
    return "mock";
  }
  if (configured === "payfast") {
    payfastConfig();
    return "payfast";
  }
  return null;
}

/** True when no real money can move: the test gateway, or PayFast's sandbox. Checkout says so. */
export function paymentsAreTest(): boolean {
  const provider = activeProvider();
  return provider === "mock" || (provider === "payfast" && payfastConfig().mode === "sandbox");
}

/** PayFast's settings, checked. Throws if PayFast isn't fully and safely configured. */
export function payfastConfig(): PayfastConfig {
  const config = readPayfastConfig(process.env);
  if (
    config.mode === "sandbox" &&
    process.env.VERCEL_ENV === "production" &&
    process.env.PAYFAST_SANDBOX_ON_PRODUCTION !== "until-launch"
  ) {
    throw new Error("The PayFast sandbox can't run on production without PAYFAST_SANDBOX_ON_PRODUCTION=until-launch");
  }
  return config;
}

/**
 * Where PayFast posts its notifications: an absolute URL that reaches this server from the
 * internet. On Vercel it's this deployment; on a dev machine, the tunnel (see scripts/payfast-tunnel.mjs).
 */
export async function payfastNotifyUrl(): Promise<string | null> {
  if (process.env.NODE_ENV === "development") return tunnelNotifyUrl();
  const configured = process.env.PAYFAST_NOTIFY_URL;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "https:" || url.pathname !== "/api/v1/payments/payfast/notify") {
      throw new Error("PAYFAST_NOTIFY_URL must be https and end in /api/v1/payments/payfast/notify");
    }
    return url.toString();
  }
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL && process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : process.env.VERCEL_URL;
  if (!host) throw new Error("PAYFAST_NOTIFY_URL is not set");
  return `https://${host}/api/v1/payments/payfast/notify`;
}

/**
 * On a dev machine PayFast can only reach us through `pnpm payfast:tunnel`, whose address changes
 * and can die. A payment made with a dead address is never confirmed, so the tunnel is asked for its
 * live one each time, and null means don't send anyone to pay. Compiled out of production builds.
 */
async function tunnelNotifyUrl(): Promise<string | null> {
  try {
    const answer = await fetch("http://127.0.0.1:3100/address", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
    const address = answer.ok ? (await answer.text()).trim() : "";
    return /^https:\/\/[a-z0-9-]+\.trycloudflare\.com\/api\/v1\/payments\/payfast\/notify$/.test(address) ? address : null;
  } catch {
    return null;
  }
}

export type PaymentRecord =
  | { status: string; replayed?: boolean; mismatch?: boolean; shortfall?: boolean; refund_due?: boolean }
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

/**
 * Keeps every provider notification, accepted or not, so each payment can be traced. Never
 * throws: a logging failure must not lose a payment that was already recorded.
 */
export async function logPaymentNotification(entry: {
  provider: "payfast";
  sourceIp: string | null;
  verdict: "recorded" | "rejected" | "failed";
  reason?: string;
  orderRef?: string;
  providerRef?: string;
  fields: Record<string, string>;
}): Promise<void> {
  try {
    await insertNotification(entry);
  } catch (error) {
    console.error("payment notification not logged:", (error as Error).message, entry.verdict, entry.reason ?? "");
  }
}

async function insertNotification(entry: Parameters<typeof logPaymentNotification>[0]): Promise<void> {
  const { error } = await serviceDb()
    .from("payment_notifications")
    .insert({
      provider: entry.provider,
      source_ip: entry.sourceIp && /^[0-9a-f:.]{2,45}$/i.test(entry.sourceIp) ? entry.sourceIp : null,
      verdict: entry.verdict,
      reason: entry.reason?.slice(0, 200) ?? null,
      order_ref: entry.orderRef?.slice(0, 100) ?? null,
      provider_ref: entry.providerRef?.slice(0, 120) ?? null,
      fields: entry.fields,
    });
  if (error) console.error("payment notification not logged:", error.code, entry.verdict, entry.reason ?? "");
}
