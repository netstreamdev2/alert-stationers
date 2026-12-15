"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbMessage, guard, Invalid, money, slugField, slugify, text, uuid, type FormState } from "@/lib/admin";
import { readProduct, readVariant, readVariantAdmin, storeProblem } from "@/lib/products";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

const SAVED_LIVE = "Saved. The store shows the change within a minute.";

/** A new product starts as a hidden draft with one variant; the editor fills in the rest. */
export async function createProduct(_: FormState, form: FormData): Promise<FormState> {
  const id = await guard(async () => {
    await requireStaff(["stock_manager"]);
    const name = text(form, "name", { label: "Name", max: 160 });
    if (!String(form.get("slug") ?? "").trim()) form.set("slug", slugify(name));
    const slug = slugField(form, "slug", { label: "Web address" });
    const [category_slug, subcategory_slug] = String(form.get("aisle") ?? "").split("/");
    if (!category_slug || !subcategory_slug) throw new Invalid("Choose where it sits in the shop.");
    const sku = text(form, "sku", { label: "SKU", max: 40 }).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(sku)) throw new Invalid("A SKU is 3–40 capital letters, numbers and dashes.");
    const db = await staffDb();
    const { data: product, error } = await db
      .from("products")
      .insert({
        name,
        slug,
        brand: text(form, "brand", { label: "Brand", max: 80 }),
        category_slug,
        subcategory_slug,
        price_cents: money(form, "price", { label: "Price" }),
        description: "",
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !product) return { ok: false, message: error?.code === "23505" ? "Another product already uses that web address." : dbMessage(error) };
    const { data: variant, error: vError } = await db.from("variants").insert({ product_id: product.id, sku, position: 0 }).select("id").single();
    if (vError || !variant) {
      await db.from("products").delete().eq("id", product.id);
      return { ok: false, message: vError?.code === "23505" ? "Another item already uses that SKU." : dbMessage(vError) };
    }
    await db.from("variant_admin").insert({ variant_id: variant.id });
    revalidatePath("/products");
    return { ok: true, message: product.id };
  });
  if (id?.ok) redirect(`/products/${id.message}?created=1`);
  return id;
}

export async function saveProduct(_: FormState, form: FormData): Promise<FormState> {
  return guard(async () => {
    await requireStaff(["stock_manager"]);
    const id = uuid(form.get("id"));
    const update = readProduct(form);
    const db = await staffDb();
    const { data: variants } = await db.from("variants").select("id, option_key, option_label, swatch, price_cents, image, position, active").eq("product_id", id);
    const problem = storeProblem(update as Parameters<typeof storeProblem>[0], variants ?? []);
    if (problem && update.status === "active") return { ok: false, message: `Not saved: ${problem}` };
    const { data, error } = await db.from("products").update(update).eq("id", id).select("id");
    if (error) return { ok: false, message: error.code === "23505" ? "Another product already uses that web address." : dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Your role can't change products." };
    revalidatePath(`/products/${id}`);
    revalidatePath("/products");
    if (problem) return { ok: true, message: `Saved, still hidden. Before it can go on sale: ${problem}` };
    return { ok: true, message: update.status === "active" ? SAVED_LIVE : "Saved. It's hidden from shoppers." };
  });
}

/** A variant and its staff-only half. A change that would hide a product on sale is refused. */
async function writeVariant(form: FormData, variantId: string | null): Promise<FormState> {
  await requireStaff(["stock_manager"]);
  const productId = uuid(form.get("product_id"));
  const variant = readVariant(form);
  const admin = readVariantAdmin(form);
  const db = await staffDb();
  const [{ data: product }, { data: variants }] = await Promise.all([
    db.from("products").select("*").eq("id", productId).maybeSingle(),
    db.from("variants").select("id, option_key, option_label, swatch, price_cents, image, position, active").eq("product_id", productId),
  ]);
  if (!product) throw new Invalid("That product no longer exists.");
  const next = variantId
    ? (variants ?? []).map((v) => (v.id === variantId ? { ...v, ...variant } : v))
    : [...(variants ?? []), { id: "new", option_key: null, option_label: null, swatch: null, price_cents: null, image: null, ...variant, position: variant.position ?? 0, active: variant.active ?? true }];
  if (product.status === "active") {
    const problem = storeProblem(product, next as Parameters<typeof storeProblem>[1]);
    if (problem) return { ok: false, message: `Not saved: the product is on sale, and ${problem.charAt(0).toLowerCase()}${problem.slice(1)}` };
  }
  let id = variantId;
  if (variantId) {
    const { data, error } = await db.from("variants").update(variant).eq("id", variantId).eq("product_id", productId).select("id");
    if (error) return { ok: false, message: error.code === "23505" ? "Another item already uses that SKU, barcode or option name." : dbMessage(error) };
    if (!data?.length) return { ok: false, message: "Your role can't change products." };
  } else {
    const { data, error } = await db
      .from("variants")
      .insert({ ...variant, sku: variant.sku!, product_id: productId })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.code === "23505" ? "Another item already uses that SKU, barcode or option name." : dbMessage(error) };
    id = data.id;
  }
  const { error: aError } = await db.from("variant_admin").upsert({ variant_id: id!, ...admin });
  if (aError) return { ok: false, message: aError.code === "23503" ? "That supplier doesn't exist." : dbMessage(aError) };
  revalidatePath(`/products/${productId}`);
  return { ok: true, message: variantId ? "Saved." : "Added." };
}

export async function saveVariant(_: FormState, form: FormData): Promise<FormState> {
  return guard(() => writeVariant(form, uuid(form.get("variant_id"))));
}

export async function addVariant(_: FormState, form: FormData): Promise<FormState> {
  return guard(() => writeVariant(form, null));
}
