/**
 * Signed, short-lived links to an order's payment page, for the app: it opens the payment page in
 * a browser that has no website session, the same way a provider's hosted page is reached. The link
 * names one order and expires in 30 minutes; it lets the holder pay that order and nothing else.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  const value = process.env.ORDER_LINK_SECRET;
  if (!value || value.length < 32) throw new Error("ORDER_LINK_SECRET is missing or too short");
  return value;
}

const mac = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function signPayLink(orderNumber: string, ttlSeconds = 30 * 60): string {
  const body = `${orderNumber}.${Math.floor(Date.now() / 1000) + ttlSeconds}`;
  return `${Buffer.from(body).toString("base64url")}.${mac(body)}`;
}

/** True if the token is authentic, unexpired and for this order. */
export function verifyPayLink(token: string, orderNumber: string): boolean {
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig || token.length > 300) return false;
  const body = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = Buffer.from(mac(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  const [number, exp] = body.split(".");
  return number === orderNumber && Number(exp) > Math.floor(Date.now() / 1000);
}
