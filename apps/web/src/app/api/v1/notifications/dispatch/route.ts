import { timingSafeEqual } from "node:crypto";
import { dispatchNotifications } from "@/lib/notify-dispatch";

/**
 * Sends queued notices. Called by the scheduler (in production, the database's cron every minute)
 * with the shared NOTIFY_DISPATCH_SECRET. Anyone else gets a 404, as if it weren't here.
 */
export async function POST(request: Request) {
  const secret = process.env.NOTIFY_DISPATCH_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || secret.length < 32 || !safeEqual(given, secret)) return new Response("Not found", { status: 404 });
  try {
    return Response.json(await dispatchNotifications(100));
  } catch {
    return Response.json({ error: "Dispatch failed" }, { status: 500 });
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
