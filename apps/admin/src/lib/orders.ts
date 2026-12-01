import type { Database } from "@alert/db/types";

export type DbOrderStatus = Database["public"]["Enums"]["order_status"];

/** What each status means to staff. */
export const STAFF_STATUS: Record<DbOrderStatus, { label: string; tone: "action" | "waiting" | "done" | "closed" }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "waiting" },
  paid: { label: "Paid · to pack", tone: "action" },
  packing: { label: "Packing", tone: "action" },
  packed: { label: "Packed", tone: "action" },
  shipped: { label: "With the courier", tone: "action" },
  out_for_delivery: { label: "Out for delivery", tone: "action" },
  ready: { label: "Ready for collection", tone: "action" },
  delivered: { label: "Delivered", tone: "done" },
  collected: { label: "Collected", tone: "done" },
  completed: { label: "Completed", tone: "done" },
  cancelled: { label: "Cancelled", tone: "closed" },
  expired: { label: "Payment window closed", tone: "closed" },
};

/** The button for the next step, matching private.order_next_status in the database. */
export function nextStep(fulfilment: string, status: DbOrderStatus): { to: DbOrderStatus; action: string } | null {
  if (fulfilment === "courier") {
    if (status === "paid") return { to: "packed", action: "Mark packed" };
    if (status === "packed") return { to: "shipped", action: "Hand to courier" };
    if (status === "shipped") return { to: "out_for_delivery", action: "Out for delivery" };
    if (status === "out_for_delivery") return { to: "delivered", action: "Mark delivered" };
    return null;
  }
  if (status === "paid") return { to: "packed", action: "Mark packed" };
  if (status === "packed") return { to: "ready", action: "Ready for collection" };
  if (status === "ready") return { to: "collected", action: "Mark collected" };
  return null;
}

/** The list's filters: what needs doing first. */
export const FILTERS = {
  todo: { label: "To do", statuses: ["paid", "packed", "shipped", "out_for_delivery", "ready"] },
  unpaid: { label: "Awaiting payment", statuses: ["awaiting_payment"] },
  done: { label: "Done", statuses: ["delivered", "collected", "completed"] },
  closed: { label: "Closed", statuses: ["cancelled", "expired"] },
  all: { label: "All", statuses: [] },
} as const satisfies Record<string, { label: string; statuses: readonly DbOrderStatus[] }>;
export type FilterKey = keyof typeof FILTERS;

export const toneClass = {
  action: "text-pink",
  waiting: "text-warning",
  done: "text-success",
  closed: "text-muted",
} as const;
