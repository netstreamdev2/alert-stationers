"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { publicDb } from "@/lib/supabase";

/**
 * Keeps a CMS-driven page live: when staff publish a new version, the page re-renders in place.
 * Realtime can arrive a moment before the store has dropped its cached copy, so it refreshes and
 * checks again with backoff until the new version is on screen. Also re-checks when the tab comes
 * back to the foreground, in case an event was missed while it slept.
 */
export function ContentLive({ docKey, version }: { docKey: string; version: number }) {
  const router = useRouter();
  const shown = useRef(version);

  useEffect(() => {
    shown.current = version;
  }, [version]);

  useEffect(() => {
    const db = publicDb();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target = 0;
    let attempt = 0;

    const refreshUntilShown = () => {
      clearTimeout(timer);
      if (shown.current >= target || attempt > 5) return;
      router.refresh();
      timer = setTimeout(refreshUntilShown, 600 * 2 ** attempt++);
    };
    const expect = (published: unknown) => {
      if (typeof published === "number" && published > shown.current && published > target) {
        target = published;
        attempt = 0;
        refreshUntilShown();
      }
    };

    const channel = db
      .channel(`content-${docKey}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "content_documents", filter: `key=eq.${docKey}` },
        (payload) => expect((payload.new as { published_version?: unknown }).published_version),
      )
      .subscribe();

    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await db.from("content_documents").select("published_version").eq("key", docKey).maybeSingle();
      expect(data?.published_version);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void db.removeChannel(channel);
    };
  }, [docKey, router]);

  return null;
}
