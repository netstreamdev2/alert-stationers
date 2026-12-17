"use server";

import type { HeavyBand } from "@alert/core/delivery";
import { heavyBandsSchema } from "@alert/core/delivery-schema";
import { formatRand } from "@alert/core/money";
import { revalidatePath } from "next/cache";
import { dbMessage, guard, int, Invalid, randToCents, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

/** A rand amount, R0 allowed, up to `maxCents` → cents. Blank is null when `optional`. */
function rand(form: FormData, name: string, label: string, maxCents: number, optional = false): number | null {
  const raw = String(form.get(name) ?? "").trim();
  if (!raw && optional) return null;
  const cents = randToCents(raw);
  if (cents === null) throw new Invalid(`${label} must be an amount in rand, like 80 or 80.00.`);
  if (cents > maxCents) throw new Invalid(`${label} can be at most ${formatRand(maxCents)}.`);
  return cents;
}

/** The large or heavy order bands: up to four rows of "over (kg)" and "add (rand)"; blank rows are dropped. */
function heavyBands(form: FormData): HeavyBand[] {
  const bands: HeavyBand[] = [];
  for (let i = 1; i <= 4; i++) {
    const kgRaw = String(form.get(`heavy_kg_${i}`) ?? "").trim().replace(",", ".");
    const randRaw = String(form.get(`heavy_rand_${i}`) ?? "").trim();
    if (!kgRaw && !randRaw) continue;
    if (!kgRaw || !randRaw) throw new Invalid(`Weight band ${i} needs both a weight and an amount.`);
    if (!/^\d{1,4}(\.\d)?$/.test(kgRaw) || Number(kgRaw) <= 0 || Number(kgRaw) > 1000) {
      throw new Invalid(`Weight band ${i}: the weight is in kg, more than 0 and at most 1000, to one decimal place (like 15 or 15.5).`);
    }
    const cents = randToCents(randRaw);
    if (cents === null || cents <= 0 || cents > 1_000_000) throw new Invalid(`Weight band ${i}: the surcharge must be an amount from R0.01 to R10 000.`);
    bands.push({ overKg: Number(kgRaw), cents });
  }
  const parsed = heavyBandsSchema.safeParse(bands);
  if (!parsed.success) throw new Invalid(`Weight bands: ${parsed.error.issues[0]?.message ?? "check them"}.`);
  return parsed.data;
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const guest = int(form, "max_bag_units_guest", { label: "Guest bag limit", min: 1, max: 2000 });
    const account = int(form, "max_bag_units_account", { label: "Account bag limit", min: 1, max: 5000 });
    if (guest > account) throw new Invalid("A guest's bag limit can't be more than a signed-in shopper's.");
    const from = form.get("courier_from");
    const courierFrom = typeof from === "string" && /^[0-9a-f-]{36}$/.test(from) ? from : null;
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
        courier_from_location_id: courierFrom,
        // Courier delivery: what shoppers pay (the database checks every value again).
        delivery_fee_cents: rand(form, "delivery_fee", "The delivery fee", 100_000)!,
        free_delivery_from_cents: rand(form, "free_delivery_from", "Free delivery from", 10_000_000, true),
        remote_surcharge_cents: rand(form, "remote_surcharge", "The outlying-area surcharge", 100_000)!,
        heavy_bands: heavyBands(form).map((b) => ({ overKg: b.overKg, cents: b.cents })),
      })
      .eq("id", true)
      .select("id");
    if (error) return { ok: false, message: dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Only owners can change settings." };
    revalidatePath("/settings");
    return { ok: true, message: "Saved. New limits apply to the next bag change; new delivery prices and minimum order show within a minute." };
  });
}
