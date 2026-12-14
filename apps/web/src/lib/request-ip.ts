/**
 * The caller's IP address, from a header only our own infrastructure can set. Anything else in a
 * request (X-Forwarded-For from the open internet, Referer) can be forged, so it's never used.
 * - On Vercel, the edge sets x-real-ip to the address that connected to it.
 * - On a dev machine behind the PayFast tunnel, cloudflared sets cf-connecting-ip, and
 *   TRUST_TUNNEL_IP_HEADER=1 says to read it. Refused on Vercel.
 * Null when there's no trustworthy source, so address checks fail closed.
 */
export function clientIp(headers: Headers): string | null {
  if (process.env.VERCEL === "1") return headers.get("x-real-ip")?.trim() || null;
  if (process.env.TRUST_TUNNEL_IP_HEADER === "1") return headers.get("cf-connecting-ip")?.trim() || null;
  return null;
}
