"use server";

import { revalidatePath } from "next/cache";
import { checked, dbMessage, guard, int, Invalid, slugField, text, type FormState } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

function slugOf(form: FormData, name: string): string {
  const value = String(form.get(name) ?? "");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) throw new Invalid("Something went wrong. Reload the page and try again.");
  return value;
}

export async function saveAisle(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const slug = slugOf(form, "slug");
    const db = await staffDb();
    const { data, error } = await db
      .from("categories")
      .update({
        name: text(form, "name", { label: "Name", max: 60 }),
        blurb: text(form, "blurb", { label: "The line under the name", max: 300 }),
        position: int(form, "position", { label: "Order", min: 0, max: 999 }),
        active: checked(form, "active"),
      })
      .eq("slug", slug)
      .select("slug");
    if (error) return { ok: false, message: dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Only owners can change aisles." };
    revalidatePath("/categories");
    return { ok: true, message: "Saved. The store shows it within a minute." };
  });
}

export async function saveShelf(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const category = slugOf(form, "category_slug");
    const slug = slugOf(form, "slug");
    const db = await staffDb();
    if (form.get("intent") === "delete") {
      const { error } = await db.from("subcategories").delete().eq("category_slug", category).eq("slug", slug);
      if (error) return { ok: false, message: error.code === "23503" ? "Products still sit on this shelf. Move them first." : dbMessage(error) };
      revalidatePath("/categories");
      return { ok: true, message: "Removed." };
    }
    const { error } = await db
      .from("subcategories")
      .update({ name: text(form, "name", { label: "Name", max: 60 }), position: int(form, "position", { label: "Order", min: 0, max: 999 }) })
      .eq("category_slug", category)
      .eq("slug", slug);
    if (error) return { ok: false, message: dbMessage(error) };
    revalidatePath("/categories");
    return { ok: true, message: "Saved." };
  });
}

export async function addShelf(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff([]);
    const category = slugOf(form, "category_slug");
    const db = await staffDb();
    const { error } = await db.from("subcategories").insert({
      category_slug: category,
      slug: slugField(form, "slug", { label: "Web address" }),
      name: text(form, "name", { label: "Name", max: 60 }),
      position: int(form, "position", { label: "Order", min: 0, max: 999 }),
    });
    if (error) return { ok: false, message: error.code === "23505" ? "This aisle already has a shelf with that web address." : dbMessage(error) };
    revalidatePath("/categories");
    return { ok: true, message: "Added." };
  });
}
