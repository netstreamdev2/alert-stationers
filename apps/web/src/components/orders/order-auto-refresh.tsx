"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keeps an open order page current while the order is still moving. The shopper's session is in an
 * httpOnly cookie (out of reach of page scripts), so instead of a live socket the page re-renders on
 * the server every 20 seconds (every few seconds while a payment is being confirmed), and straight away when the tab comes back into view.
 */
export function OrderAutoRefresh({ active, every = 20_000 }: { active: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), every);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, every, router]);
  return null;
}
