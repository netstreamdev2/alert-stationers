/**
 * Short-lived signed tokens between the admin and the web store (server to server only).
 * - 'preview': lets the store render one exact draft revision inside the admin's preview frame.
 * - 'revalidate': tells the store a document was published, so it drops its cached copy.
 * HMAC-SHA256 with CMS_SHARED_SECRET, which both servers hold and no client ever sees.
 * Node-only: never import this from client components or the Expo app.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const payloadSchema = z.object({
  purpose: z.enum(["preview", "revalidate"]),
  key: z.string().regex(/^(page|copy):[a-z0-9-]+$/),
  revision: z.number().int().nonnegative(),
  exp: z.number().int(),
});
export type SignedPayload = z.infer<typeof payloadSchema>;

function secret(): string {
  const value = process.env.CMS_SHARED_SECRET;
  if (!value || value.length < 32) throw new Error("CMS_SHARED_SECRET is missing or too short");
  return value;
}

const mac = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function signToken(payload: Omit<SignedPayload, "exp">, ttlSeconds: number): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }),
  ).toString("base64url");
  return `${body}.${mac(body)}`;
}

/** The payload if the token is authentic, unexpired and for this purpose; otherwise null. */
export function verifyToken(token: string, purpose: SignedPayload["purpose"]): SignedPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || token.length > 2000) return null;
  const expected = Buffer.from(mac(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const result = payloadSchema.safeParse(parsed);
  if (!result.success || result.data.purpose !== purpose) return null;
  if (result.data.exp < Math.floor(Date.now() / 1000)) return null;
  return result.data;
}
