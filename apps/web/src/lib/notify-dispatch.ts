/**
 * SERVER ONLY. Sends the notices the database has queued: an email for every one, a push
 * notification for every phone the customer turned them on for. The database decides what is said
 * and to whom (supabase/migrations/…_notifications.sql); this only delivers.
 *
 * Email goes through Resend (RESEND_API_KEY, NOTIFY_EMAIL_FROM), push through Expo's push service
 * (EXPO_ACCESS_TOKEN optional). A channel that isn't set up is marked skipped, never retried later:
 * a stale "your order is packed" days after the fact helps nobody.
 */
import { colors } from "@alert/tokens";
import { serviceDb } from "./supabase-service";

type Claimed = {
  delivery_id: number;
  channel: string;
  email: string;
  push_tokens: string[];
  title: string;
  body: string;
  href: string;
  needs_action: boolean;
};

type Outcome = { outcome: "sent" | "failed" | "skipped"; error?: string };

export interface DispatchResult {
  sent: number;
  failed: number;
  skipped: number;
}

/** Where links in an email lead: the store's own address, never one taken from a request. */
function storeOrigin(): string {
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const configured = process.env.STORE_ORIGIN;
  return configured && /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(configured) ? configured : "http://localhost:3000";
}

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** A plain, on-brand email: the notice, one button to the order, nothing else. */
function emailHtml(n: Claimed, link: string | null): string {
  const c = colors.light;
  const button = link
    ? `<p style="margin:28px 0 0"><a href="${escape(link)}" style="display:inline-block;background:${c.ink};color:${c.paper};text-decoration:none;font-weight:700;padding:14px 24px;border-radius:999px">${n.needs_action ? "Choose now" : "See your order"}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:${c.paper};font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${c.ink}">
<div style="max-width:520px;margin:0 auto;padding:36px 24px">
<p style="margin:0;font-size:13px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:${c.pink}">Alert Stationers</p>
<h1 style="margin:14px 0 0;font-size:24px;line-height:1.25">${escape(n.title)}</h1>
<p style="margin:12px 0 0;font-size:16px;line-height:1.55;color:${c.inkSoft}">${escape(n.body)}</p>
${button}
<p style="margin:36px 0 0;padding-top:16px;border-top:1px solid ${c.line};font-size:12px;color:${c.muted}">You're getting this because of an order on your Alert Stationers account.</p>
</div></body></html>`;
}

async function sendEmail(n: Claimed): Promise<Outcome> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_EMAIL_FROM;
  if (!key || !from) return { outcome: "skipped", error: "Email sending isn't set up" };
  if (!n.email) return { outcome: "skipped", error: "No email address" };
  const link = n.href ? `${storeOrigin()}${n.href}` : null;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [n.email],
      subject: n.title,
      html: emailHtml(n, link),
      text: `${n.title}\n\n${n.body}${link ? `\n\n${link}` : ""}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return { outcome: "sent" };
  // The body says why (bad address, unverified domain); it never holds a secret.
  return { outcome: "failed", error: `Resend ${res.status}: ${(await res.text()).slice(0, 300)}` };
}

async function sendPush(n: Claimed): Promise<Outcome> {
  if (n.push_tokens.length === 0) return { outcome: "skipped", error: "No phone registered" };
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers,
    body: JSON.stringify(
      n.push_tokens.map((to) => ({ to, title: n.title, body: n.body, sound: "default", data: { href: n.href }, channelId: "orders" })),
    ),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { outcome: "failed", error: `Expo ${res.status}` };
  const { data } = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
  const tickets = data ?? [];
  // Phones that no longer take notifications (app removed, turned off) are forgotten.
  const db = serviceDb();
  await Promise.all(
    tickets.map((t, i) =>
      t.status === "error" && t.details?.error === "DeviceNotRegistered" && n.push_tokens[i]
        ? db.rpc("push_token_forget", { p_token: n.push_tokens[i] })
        : null,
    ),
  );
  return tickets.some((t) => t.status === "ok") ? { outcome: "sent" } : { outcome: "failed", error: "No phone accepted it" };
}

/** Sends up to `limit` queued notices. Safe to run from several places at once: each is claimed once. */
export async function dispatchNotifications(limit = 50): Promise<DispatchResult> {
  const db = serviceDb();
  const { data, error } = await db.rpc("notification_claim", { p_limit: limit });
  if (error) throw new Error(`Couldn't read the notification queue: ${error.message}`);
  const result: DispatchResult = { sent: 0, failed: 0, skipped: 0 };
  for (const n of (data ?? []) as Claimed[]) {
    let done: Outcome;
    try {
      done =
        n.channel === "email"
          ? await sendEmail(n)
          : n.channel === "push"
            ? await sendPush(n)
            : { outcome: "skipped", error: "Unknown channel" };
    } catch (e) {
      done = { outcome: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "Send failed" };
    }
    result[done.outcome] += 1;
    await db.rpc("notification_settle", {
      p_delivery: n.delivery_id,
      p_outcome: done.outcome,
      ...(done.error ? { p_error: done.error } : {}),
    });
  }
  return result;
}
