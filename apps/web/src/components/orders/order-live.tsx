"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps an order page live: the server tells it the moment the order changes (an item goes missing,
 * a choice is made, money comes back, it moves on), and the page re-renders. The browser reconnects
 * by itself if the line drops; the slower timer refresh stays as a fallback.
 */
export function OrderLive({ number, active }: { number: string; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const source = new EventSource(`/api/v1/orders/${encodeURIComponent(number)}/live`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    source.onmessage = (e) => {
      if (e.data !== "changed") return;
      // Several changes often land together (a report touches the order more than once): refresh once.
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [number, active, router]);
  return null;
}
