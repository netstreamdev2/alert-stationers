/**
 * The signed-in shopper's alerts, read as them (Row Level Security returns only their own). New ones
 * arrive live: the list and the unread count update, and the app shows a banner.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { db, liveChannel } from "./supabase";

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
/** Only our own screens: an alert never leads out of the app. */
const SAFE_HREF = /^\/(orders\/AS-\d{6,9}|account\/credits)$/;

type Row = {
  id: number;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  needs_action: boolean;
  created_at: string;
  read_at: string | null;
};

function toAlert(n: Row): Alert | null {
  if (!KINDS.includes(n.kind)) return null;
  return {
    id: n.id,
    kind: n.kind as Alert["kind"],
    title: n.title,
    body: n.body,
    href: n.href && SAFE_HREF.test(n.href) ? n.href : null,
    needsAction: n.needs_action,
    at: n.created_at,
    read: n.read_at !== null,
  };
}

export function useAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ["alerts"],
    enabled,
    queryFn: async () => {
      const { data, error } = await db
        .from("notifications")
        .select("id, kind, title, body, href, needs_action, created_at, read_at")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error("We couldn't load your alerts.");
      return (data ?? []).map(toAlert).filter((a): a is Alert => a !== null);
    },
  });
}

export function useMarkAlertsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await db.rpc("notifications_mark_read", {});
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["alerts"] }),
  });
}

/**
 * Listens for new alerts while the app is open: refreshes what shows them, and hands the newest to
 * the banner. Orders and the wallet refresh too, since an alert means one of them just changed.
 */
export function useLiveAlerts(userId: string | null): { latest: Alert | null; dismiss: () => void } {
  const client = useQueryClient();
  const [latest, setLatest] = useState<Alert | null>(null);
  const seen = useRef(new Set<number>());
  useEffect(() => {
    if (!userId) return;
    const channel = liveChannel(`alerts-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        const alert = toAlert(payload.new as Row);
        void client.invalidateQueries({ queryKey: ["alerts"] });
        void client.invalidateQueries({ queryKey: ["orders"] });
        void client.invalidateQueries({ queryKey: ["order"] });
        void client.invalidateQueries({ queryKey: ["wallet"] });
        if (alert && !seen.current.has(alert.id)) {
          seen.current.add(alert.id);
          setLatest(alert);
        }
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [userId, client]);
  const dismiss = useCallback(() => setLatest(null), []);
  return { latest, dismiss };
}
