"use client";

import { useEffect } from "react";
import { markAlertsRead } from "@/app/actions/alerts";

/** Once the alerts have been on screen a moment, they count as read. The "New" marks stay until the next visit. */
export function MarkAlertsRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (unread === 0) return;
    const timer = setTimeout(() => void markAlertsRead(), 1500);
    return () => clearTimeout(timer);
  }, [unread]);
  return null;
}
