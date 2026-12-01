"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserDb } from "@/lib/supabase/browser";

/**
 * Refreshes the orders pages when any order is placed or changes. Realtime applies Row Level
 * Security with the staff member's own session, so it only ever sends what they may see.
 */
export function LiveOrders() {
  const router = useRouter();
  useEffect(() => {
    const db = browserDb();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = db
      .channel("staff-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        // Bursts (a payment updates an order twice) become one refresh.
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 400);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [router]);
  return null;
}
