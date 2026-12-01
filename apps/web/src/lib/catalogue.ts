import { Catalogue, type CatalogueData, type SchoolList } from "@alert/core";
import { publicCategorySchema, publicProductSchema, type PublicCategory, type PublicProduct } from "@alert/core/public";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { publicDb } from "./supabase";

export const CATALOGUE_TAG = "catalogue";

/**
 * The live catalogue, read from the database with the public key: only what Row Level Security
 * lets a shopper see, and only the columns a shopper may see (no costs, suppliers or bins).
 * Every product goes through the public schema; anything malformed is dropped and logged rather
 * than rendered.
 *
 * Stock shown on listings can be up to a minute old. That's for display only: the bag holds
 * stock in the database, which is the answer that counts.
 */
async function loadCatalogueData(): Promise<CatalogueData> {
  "use cache";
  cacheTag(CATALOGUE_TAG);
  cacheLife("minutes");

  const db = publicDb();
  const [categories, products, availability, lists] = await Promise.all([
    db.from("categories").select("slug, name, blurb, position, subcategories(slug, name, position)").order("position"),
    db
      .from("products")
      .select(
        "slug, name, brand, category_slug, subcategory_slug, description, specs, price_cents, special_price_cents, special_starts_at, special_ends_at, bulk_min_qty, bulk_price_cents, option_kind, tags, image, gallery, position, variants(id, option_key, option_label, swatch, price_cents, image, position, active)",
      )
      .order("position")
      .order("slug"),
    db.rpc("get_availability", {}),
    db
      .from("school_lists")
      .select("slug, school, grade, position, school_list_items(position, qty, variants(option_key, products(slug)))")
      .order("position"),
  ]);
  const failed = [categories, products, availability, lists].find((r) => r.error);
  if (failed?.error) throw new Error(`Catalogue unavailable: ${failed.error.message}`);

  const stock = new Map((availability.data ?? []).map((row) => [row.variant_id, row.available]));
  // Read once per cache fill; a special that starts later shows within a minute of starting.
  const now = Date.now();

  const parsedCategories: PublicCategory[] = (categories.data ?? []).flatMap((c) => {
    const result = publicCategorySchema.safeParse({
      slug: c.slug,
      name: c.name,
      blurb: c.blurb,
      subcategories: [...c.subcategories].sort((a, b) => a.position - b.position).map((s) => ({ slug: s.slug, name: s.name })),
    });
    if (!result.success) console.error(`Category ${c.slug} doesn't match the public schema; hidden.`);
    return result.success ? [result.data] : [];
  });

  const parsedProducts: PublicProduct[] = (products.data ?? []).flatMap((p) => {
    const variants = p.variants.filter((v) => v.active).sort((a, b) => a.position - b.position);
    const specialLive =
      p.special_price_cents !== null &&
      (p.special_starts_at === null || Date.parse(p.special_starts_at) <= now) &&
      (p.special_ends_at === null || Date.parse(p.special_ends_at) > now);
    const single = p.option_kind ? undefined : variants[0];
    const result = publicProductSchema.safeParse({
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      category: p.category_slug,
      subcategory: p.subcategory_slug,
      description: p.description,
      specs: p.specs,
      priceCents: p.price_cents,
      tags: p.tags,
      ...(specialLive
        ? { special: { priceCents: p.special_price_cents, ...(p.special_ends_at ? { endsAt: new Date(p.special_ends_at).toISOString() } : {}) } }
        : {}),
      ...(single ? { variantId: single.id, stock: stock.get(single.id) ?? 0 } : {}),
      ...(p.option_kind
        ? {
            options: {
              kind: p.option_kind,
              values: variants.map((v) => ({
                variantId: v.id,
                key: v.option_key,
                label: v.option_label,
                stock: stock.get(v.id) ?? 0,
                ...(v.swatch ? { swatch: v.swatch } : {}),
                ...(v.price_cents ? { priceCents: v.price_cents } : {}),
                ...(v.image ? { image: v.image } : {}),
              })),
            },
          }
        : {}),
      ...(p.bulk_min_qty && p.bulk_price_cents ? { bulk: { minQty: p.bulk_min_qty, priceCents: p.bulk_price_cents } } : {}),
      ...(p.image ? { image: p.image } : {}),
      ...(p.gallery.length ? { gallery: p.gallery } : {}),
    });
    if (!result.success) console.error(`Product ${p.slug} doesn't match the public schema; hidden.`, result.error.issues[0]);
    return result.success ? [result.data] : [];
  });

  const schoolLists: SchoolList[] = (lists.data ?? []).map((l) => ({
    slug: l.slug,
    school: l.school,
    grade: l.grade,
    items: [...l.school_list_items]
      .sort((a, b) => a.position - b.position)
      .flatMap((item) =>
        item.variants?.products
          ? [{ product: item.variants.products.slug, ...(item.variants.option_key ? { option: item.variants.option_key } : {}), qty: item.qty }]
          : [],
      ),
  }));

  return { categories: parsedCategories, products: parsedProducts, schoolLists };
}

/** The catalogue for this request (one load per render, however many components ask). */
export const getCatalogue = cache(async (): Promise<Catalogue> => new Catalogue(await loadCatalogueData()));
