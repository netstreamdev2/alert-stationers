"use server";

import { revalidatePath } from "next/cache";
import { dbMessage, guard, Invalid, text, uuid, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export type Contact = { email: string; name: string | null; phone: string | null };

/** One customer's contact details. The database writes every look to the audit log. */
export async function revealContact(userId: unknown): Promise<{ ok: true; contact: Contact } | { ok: false; error: string }> {
  await requireStaff([]);
  if (typeof userId !== "string") return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { data, error } = await db.rpc("admin_customer_contact", { p_user: uuid(userId) }).maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't load the contact details." };
  return { ok: true, contact: { email: data.email, name: data.full_name, phone: data.phone } };
}

/** Right of admission: a blocked account can still sign in and see its orders, but can't fill a bag or order. */
export async function blockCustomer(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    const staff = await requireStaff([]);
    const userId = uuid(form.get("user_id"));
    const reason = text(form, "reason", { label: "The reason", max: 300 });
    if (reason.length < 3) throw new Invalid("Say briefly why, for the record.");
    const db = await staffDb();
    const { error } = await db.from("account_blocks").insert({ user_id: userId, reason, blocked_by: staff.userId });
    if (error) return { ok: false, message: error.code === "23505" ? "This account is already blocked." : dbMessage(error) };
    revalidatePath("/customers", "layout");
    return { ok: true, message: "Blocked. Anything held in their bag is back on sale." };
  });
}

export async function unblockCustomer(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const userId = uuid(form.get("user_id"));
    const db = await staffDb();
    const { error } = await db.from("account_blocks").delete().eq("user_id", userId);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath("/customers", "layout");
    return { ok: true, message: "Unblocked. They can shop again." };
  });
}
