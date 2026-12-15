"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checked, dbMessage, guard, int, Invalid, slugField, text, uuid, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

const ROLES = ["stock_manager", "content_editor"] as const;

function listSlug(form: FormData): string {
  const value = String(form.get("list_slug") ?? "");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) throw new Invalid("Something went wrong. Reload the page and try again.");
  return value;
}

export async function createList(_: FormState, form: FormData): Promise<FormState> {
  const result = await guard(async () => {
    await requireStaff(ROLES);
    const slug = slugField(form, "slug", { label: "Web address" });
    const db = await staffDb();
    const { error } = await db.from("school_lists").insert({
      slug,
      school: text(form, "school", { label: "School", max: 120 }),
      grade: text(form, "grade", { label: "Grade", max: 40 }),
      active: false,
    });
    if (error) return { ok: false, message: error.code === "23505" ? "Another list already uses that web address." : dbMessage(error) };
    return { ok: true, message: slug };
  });
  if (result?.ok) redirect(`/school-lists/${result.message}`);
  return result;
}

export async function saveList(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(ROLES);
    const slug = listSlug(form);
    const db = await staffDb();
    const { data, error } = await db
      .from("school_lists")
      .update({
        school: text(form, "school", { label: "School", max: 120 }),
        grade: text(form, "grade", { label: "Grade", max: 40 }),
        position: int(form, "position", { label: "Order", min: 0, max: 999 }),
        active: checked(form, "active"),
      })
      .eq("slug", slug)
      .select("slug");
    if (error) return { ok: false, message: dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Your role can't change school lists." };
    revalidatePath(`/school-lists/${slug}`);
    revalidatePath("/school-lists");
    return { ok: true, message: "Saved. The store shows it within a minute." };
  });
}

/** Adds an item by its SKU or barcode, at the end of the list. */
export async function addItem(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(ROLES);
    const slug = listSlug(form);
    const code = text(form, "code", { label: "SKU or barcode", max: 40 }).toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(code)) throw new Invalid("Enter a SKU or barcode.");
    const qty = int(form, "qty", { label: "Quantity", min: 1, max: 99 });
    const db = await staffDb();
    const { data: variant } = await db.from("variants").select("id, active").or(`sku.eq.${code},barcode.eq.${code}`).maybeSingle();
    if (!variant) throw new Invalid(`No item has the SKU or barcode ${code}.`);
    const { data: last } = await db.from("school_list_items").select("position").eq("list_slug", slug).order("position", { ascending: false }).limit(1).maybeSingle();
    const { error } = await db.from("school_list_items").insert({ list_slug: slug, variant_id: variant.id, qty, position: (last?.position ?? -1) + 1 });
    if (error) return { ok: false, message: error.code === "23505" ? "That item is already on this list. Change its quantity instead." : dbMessage(error) };
    revalidatePath(`/school-lists/${slug}`);
    return { ok: true, message: variant.active ? "Added." : "Added, but that item isn't on sale, so shoppers won't see it." };
  });
}

export async function saveItem(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(ROLES);
    const slug = listSlug(form);
    const variantId = uuid(form.get("variant_id"));
    const db = await staffDb();
    const { error } =
      form.get("intent") === "delete"
        ? await db.from("school_list_items").delete().eq("list_slug", slug).eq("variant_id", variantId)
        : await db.from("school_list_items").update({ qty: int(form, "qty", { label: "Quantity", min: 1, max: 99 }) }).eq("list_slug", slug).eq("variant_id", variantId);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath(`/school-lists/${slug}`);
    return { ok: true, message: form.get("intent") === "delete" ? "Removed." : "Saved." };
  });
}
