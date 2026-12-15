"use server";

import { revalidatePath } from "next/cache";
import { dbMessage, guard, int, Invalid, optionalText, slugField, text, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

function fields(form: FormData) {
  const email = optionalText(form, "contact_email", { label: "Email", max: 254 });
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Invalid("That doesn't look like an email address.");
  return {
    name: text(form, "name", { label: "Name", max: 120 }),
    lead_time_days: int(form, "lead_time_days", { label: "Delivery time", min: 0, max: 365 }),
    contact_email: email,
  };
}

export async function saveSupplier(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(["stock_manager"]);
    const slug = slugField(form, "slug");
    const db = await staffDb();
    if (form.get("intent") === "delete") {
      const { error } = await db.from("suppliers").delete().eq("slug", slug);
      if (error) return { ok: false, message: error.code === "23503" ? "Items still name this supplier. Change them first." : dbMessage(error) };
    } else {
      const { error } = await db.from("suppliers").update(fields(form)).eq("slug", slug);
      if (error) return { ok: false, message: dbMessage(error) };
    }
    revalidatePath("/suppliers");
    return { ok: true, message: form.get("intent") === "delete" ? "Removed." : "Saved." };
  });
}

export async function addSupplier(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(["stock_manager"]);
    const db = await staffDb();
    const { error } = await db.from("suppliers").insert({ slug: slugField(form, "slug", { label: "Short name" }), ...fields(form) });
    if (error) return { ok: false, message: error.code === "23505" ? "Another supplier already uses that short name." : dbMessage(error) };
    revalidatePath("/suppliers");
    return { ok: true, message: "Added." };
  });
}
