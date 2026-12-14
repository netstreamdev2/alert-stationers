import { headers } from "next/headers";

/**
 * This store's own origin, for addresses the shopper's browser comes back to (PayFast's return and
 * cancel URLs). On Vercel production it's the production domain, never a request header. Elsewhere
 * it's the request's host, checked for shape: it only shapes a link back to this same request's page.
 */
export async function storeOrigin(): Promise<string> {
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const host = (await headers()).get("host") ?? "";
  if (!/^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(host)) throw new Error("Unexpected Host header");
  return `${process.env.VERCEL === "1" ? "https" : "http"}://${host}`;
}
