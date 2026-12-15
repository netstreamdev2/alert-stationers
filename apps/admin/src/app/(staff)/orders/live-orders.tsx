"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserDb } from "@/lib/supabase/browser";

/**
 * Refreshes the orders pages when any order is placed or changes, or someone starts picking one. Realtime applies Row Level
 * Security with the staff member's own session, so it only ever sends what they may see.
 */
export function LiveOrders() {
  const router = useRouter();
  useEffect(() => {
    const db = browserDb();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Bursts (a payment updates an order twice) become one refresh.
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };
    const channel = db
      .channel("staff-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      // Who is picking what.
      .on("postgres_changes", { event: "*", schema: "public", table: "order_claims" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [router]);
  return null;
}
