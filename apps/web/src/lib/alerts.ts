/**
 * The signed-in shopper's alerts: every notice about their orders and wallet, newest first. Read as
 * the shopper, so Row Level Security returns only their own. The database writes them.
 */
import { shopperDb } from "./shopper";

export interface Alert {
  id: number;
  kind: "order" | "shortfall" | "refund" | "wallet";
  title: string;
  body: string;
  href: string | null;
  needsAction: boolean;
  at: string;
  read: boolean;
}

const KINDS: readonly string[] = ["order", "shortfall", "refund", "wallet"];
/** Only our own pages: an alert never leads off the site. */
const SAFE_HREF = /^\/[A-Za-z0-9/_-]*$/;

export async function readAlerts(limit = 50): Promise<Alert[]> {
  const db = await shopperDb();
  const { data, error } = await db
    .from("notifications")
    .select("id, kind, title, body, href, needs_action, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Couldn't read your alerts");
  return (data ?? [])
    .filter((n) => KINDS.includes(n.kind))
    .map((n) => ({
      id: n.id,
      kind: n.kind as Alert["kind"],
      title: n.title,
      body: n.body,
      href: n.href && SAFE_HREF.test(n.href) ? n.href : null,
      needsAction: n.needs_action,
      at: n.created_at,
      read: n.read_at !== null,
    }));
}

/** Unread alerts, for the account menu. Nothing when it can't be read. */
export async function readUnreadAlerts(): Promise<{ count: number; latest: Alert | null }> {
  const db = await shopperDb();
  const [{ count }, latest] = await Promise.all([
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    readAlerts(1).catch(() => []),
  ]);
  return { count: count ?? 0, latest: latest[0] ?? null };
}
