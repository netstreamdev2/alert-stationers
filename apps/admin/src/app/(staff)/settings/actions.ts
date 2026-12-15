"use server";

import { revalidatePath } from "next/cache";
import { dbMessage, guard, int, Invalid, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const guest = int(form, "max_bag_units_guest", { label: "Guest bag limit", min: 1, max: 2000 });
    const account = int(form, "max_bag_units_account", { label: "Account bag limit", min: 1, max: 5000 });
    if (guest > account) throw new Invalid("A guest's bag limit can't be more than a signed-in shopper's.");
    const db = await staffDb();
    const { data, error } = await db
      .from("shop_settings")
      .update({
        bag_hold_minutes: int(form, "bag_hold_minutes", { label: "Hold time", min: 5, max: 120 }),
        default_max_per_item: int(form, "default_max_per_item", { label: "Most of one item", min: 1, max: 999 }),
        max_bag_units_guest: guest,
        max_bag_units_account: account,
        max_bag_lines: int(form, "max_bag_lines", { label: "Different items", min: 1, max: 200 }),
        bag_ops_per_minute: int(form, "bag_ops_per_minute", { label: "Bag changes a minute", min: 10, max: 600 }),
        // Whole rand in the form, cents in the database.
        min_order_cents: int(form, "min_order_rand", { label: "Minimum order", min: 0, max: 10000 }) * 100,
      })
      .eq("id", true)
      .select("id");
    if (error) return { ok: false, message: dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Only owners can change settings." };
    revalidatePath("/settings");
    return { ok: true, message: "Saved. New limits apply to the next bag change; a new minimum order within a minute." };
  });
}
