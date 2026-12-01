"use server";

import { revalidatePath } from "next/cache";
import type { DbOrderStatus } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export type StaffActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Move an order to its next step. The database checks the role, MFA and that the step is valid. */
export async function advanceOrder(orderId: unknown, expected: unknown, note: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof expected !== "string") return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_advance", {
    p_order: orderId,
    p_expected: expected as DbOrderStatus,
    p_note: typeof note === "string" ? note.slice(0, 300) : undefined,
  });
  if (error) {
    return {
      ok: false,
      error: error.code === "PT409" ? "Someone else just updated this order. It's been reloaded." : "Couldn't update the order. Try again.",
    };
  }
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/** Cancel an order that was never paid, giving its stock back. */
export async function cancelUnpaidOrder(orderId: unknown, reason: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { ok: false, error: "Something went wrong." };
  if (typeof reason !== "string" || reason.trim().length < 3) return { ok: false, error: "Say why it's being cancelled." };
  const db = await staffDb();
  const { error } = await db.rpc("order_cancel_unpaid", { p_order: orderId, p_reason: reason.slice(0, 300) });
  if (error) return { ok: false, error: error.code === "PT409" ? "This order is no longer unpaid." : "Couldn't cancel the order." };
  revalidatePath("/orders", "layout");
  return { ok: true };
}
