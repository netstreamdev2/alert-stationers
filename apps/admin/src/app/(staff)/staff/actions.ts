"use server";

import { revalidatePath } from "next/cache";
import { dbMessage, guard, int, Invalid, ROLE_NAMES, text, uuid, type FormState, type StaffRole } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

function role(form: FormData): StaffRole {
  const value = String(form.get("role") ?? "");
  if (!(value in ROLE_NAMES)) throw new Invalid("Choose a role.");
  return value as StaffRole;
}

/** Adds a person who already has an account (made by signing in on the store once) as staff. */
export async function addStaff(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const email = text(form, "email", { label: "Email", max: 254 }).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Invalid("That doesn't look like an email address.");
    const name = text(form, "display_name", { label: "Name", max: 60 });
    const db = await staffDb();
    const { error } = await db.rpc("admin_add_staff", { p_email: email, p_display_name: name, p_role: role(form) });
    if (error?.code === "PT404") {
      return { ok: false, message: "No account uses that email yet. Ask them to sign in on the store once with it, then add them again." };
    }
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath("/staff");
    return { ok: true, message: `${name} can now sign in to the admin. They'll set up an authenticator app the first time.` };
  });
}

/** Takes someone off a shared handheld: their PIN stops working and their sign-in there ends. */
export async function removeFromHandheld(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const id = int(form, "id", { label: "Handheld", min: 1, max: Number.MAX_SAFE_INTEGER });
    const db = await staffDb();
    const { error } = await db.rpc("handheld_remove", { p_id: id });
    if (error) return { ok: false, message: error.code === "PT404" ? "They're already off that handheld." : dbMessage(error) };
    revalidatePath("/staff");
    return { ok: true, message: "Taken off." };
  });
}

/** Changes someone's name, role or whether they can sign in. Never your own role or access: that's how owners lock themselves out. */
export async function updateStaff(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    const me = await requireStaff([]);
    const userId = uuid(form.get("user_id"));
    const name = text(form, "display_name", { label: "Name", max: 60 });
    const db = await staffDb();
    if (userId === me.userId) {
      const { error } = await db.from("staff").update({ display_name: name }).eq("user_id", userId);
      if (error) return { ok: false, message: dbMessage(error) };
      revalidatePath("/staff");
      return { ok: true, message: "Saved. (You can't change your own role or access.)" };
    }
    const active = form.get("active") === "on";
    const { error } = await db.from("staff").update({ display_name: name, role: role(form), active }).eq("user_id", userId);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath("/staff");
    return { ok: true, message: active ? "Saved." : "Saved. They can no longer sign in to the admin." };
  });
}
