"use server";

import { revalidatePath } from "next/cache";
import { dbMessage, guard, int, Invalid, optionalText, text, uuid, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

const KINDS = ["receive", "return", "adjust", "stocktake"] as const;

/**
 * Records a stock movement: the only way stock changes. A delivery or return adds; an adjustment
 * adds or takes away (breakage, loss); a count sets on-hand to what's on the shelf, recorded as the
 * difference. The log is append-only, so a mistake is fixed with another movement, never an edit.
 */
export async function recordMovement(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    const staff = await requireStaff(["stock_manager"]);
    const variantId = uuid(form.get("variant_id"));
    const locationId = uuid(form.get("location_id"));
    const kind = String(form.get("kind") ?? "") as (typeof KINDS)[number];
    if (!KINDS.includes(kind)) throw new Invalid("Choose what happened.");
    const reference = text(form, "reference", { label: "Reference", max: 120 });
    const note = optionalText(form, "note", { label: "Note", max: 500 });
    const db = await staffDb();

    let qty: number;
    if (kind === "stocktake") {
      const counted = int(form, "qty", { label: "The count", min: 0, max: 1_000_000 });
      const seen = String(form.get("seen") ?? "") === "" ? null : int(form, "seen", { label: "On hand", min: -1_000_000, max: 1_000_000 });
      const { data: level } = await db.from("stock_levels").select("on_hand").eq("variant_id", variantId).eq("location_id", locationId).maybeSingle();
      const now = level?.on_hand ?? 0;
      if (seen !== null && now !== seen) throw new Invalid(`Stock changed while you counted (now ${now}, probably a sale). Count again and re-enter it.`);
      qty = counted - now;
      if (qty === 0) return { ok: true, message: "The count matches. Nothing to change." };
    } else if (kind === "adjust") {
      qty = int(form, "qty", { label: "The change", min: -100_000, max: 100_000 });
      if (qty === 0) throw new Invalid("An adjustment can't be zero. Use + to add and - to take away.");
    } else {
      qty = int(form, "qty", { label: "How many", min: 1, max: 100_000 });
    }

    const { error } = await db.from("stock_movements").insert({ variant_id: variantId, location_id: locationId, kind, qty, reference, note, actor: staff.userId });
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath(`/stock/${variantId}`);
    revalidatePath("/stock");
    return { ok: true, message: `Recorded: ${qty > 0 ? "+" : ""}${qty}. The store's stock updates within a minute.` };
  });
}
