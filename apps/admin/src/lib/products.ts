import { publicProductSchema } from "@alert/core/public";
import type { Database } from "@alert/db/types";
import {
  checked,
  int,
  Invalid,
  money,
  optionalInt,
  optionalMoney,
  optionalSaTime,
  optionalText,
  slugField,
  slugify,
  text,
} from "./admin";

/**
 * Reading the product and variant forms, and the store check: before a product goes on sale, it is
 * run through the same public schema the store and app parse the catalogue with, so a save can
 * never quietly hide a product from shoppers.
 */

type ProductRow = Database["public"]["Tables"]["products"]["Row"];
type VariantRow = Database["public"]["Tables"]["variants"]["Row"];
export type ProductUpdate = Database["public"]["Tables"]["products"]["Update"];
export type VariantUpdate = Database["public"]["Tables"]["variants"]["Update"];

export const TAGS = {
  "school-list": "On school lists",
  bestseller: "Bestseller",
  new: "New",
  gift: "Gift idea",
  eco: "Eco",
  "office-favourite": "Office favourite",
} as const;

export const STATUS_NAMES = { draft: "Draft (hidden)", active: "On sale", archived: "Archived (hidden)" } as const;

const IMAGE_PATH = /^\/[a-z0-9][a-z0-9/_.-]*\.(?:webp|png|jpg|svg)$/i;

function imagePath(value: string, label: string): string {
  if (!IMAGE_PATH.test(value) || value.includes("..")) throw new Invalid(`${label} must be a path on our site, like /seed/products/pen.webp.`);
  return value;
}

/** "Label: value" per line → specs. */
export function parseSpecs(raw: string): { label: string; value: string }[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 20) throw new Invalid("At most 20 details.");
  return lines.map((line) => {
    const at = line.indexOf(":");
    const label = at > 0 ? line.slice(0, at).trim() : "";
    const value = at > 0 ? line.slice(at + 1).trim() : "";
    if (!label || !value) throw new Invalid(`Write each detail as "Label: value". This line isn't: "${line.slice(0, 40)}"`);
    if (label.length > 60 || value.length > 120) throw new Invalid(`"${label.slice(0, 30)}" is too long (label 60, value 120 characters).`);
    return { label, value };
  });
}

export function specsText(specs: unknown): string {
  return Array.isArray(specs)
    ? specs
        .filter((s): s is { label: string; value: string } => typeof s === "object" && s !== null && "label" in s && "value" in s)
        .map((s) => `${s.label}: ${s.value}`)
        .join("\n")
    : "";
}

/** Everything on the product form, as a database update. */
export function readProduct(form: FormData): ProductUpdate {
  const [category_slug, subcategory_slug] = String(form.get("aisle") ?? "").split("/");
  if (!category_slug || !subcategory_slug) throw new Invalid("Choose where it sits in the shop.");
  const status = String(form.get("status") ?? "draft");
  if (!(status in STATUS_NAMES)) throw new Invalid("Choose a status.");
  const option = String(form.get("option_kind") ?? "");
  if (option && option !== "colour" && option !== "pack") throw new Invalid("Choose an option type.");

  const price = money(form, "price", { label: "Price" });
  const special = optionalMoney(form, "special_price", { label: "Special price" });
  if (special !== null && special >= price) throw new Invalid("The special price must be lower than the price.");
  const specialStarts = optionalSaTime(form, "special_starts_at", { label: "Special starts" });
  const specialEnds = optionalSaTime(form, "special_ends_at", { label: "Special ends" });
  if (special === null && (specialStarts || specialEnds)) throw new Invalid("Give a special price, or clear the special's dates.");
  if (specialStarts && specialEnds && specialEnds <= specialStarts) throw new Invalid("The special must end after it starts.");
  const bulkQty = optionalInt(form, "bulk_min_qty", { label: "Bulk quantity", min: 2, max: 999 });
  const bulkPrice = optionalMoney(form, "bulk_price", { label: "Bulk price" });
  if ((bulkQty === null) !== (bulkPrice === null)) throw new Invalid("A bulk price needs both a quantity and a price.");
  if (bulkPrice !== null && bulkPrice >= price) throw new Invalid("The bulk price must be lower than the price.");

  const dims = ["dim_l", "dim_w", "dim_h"].map((n) => optionalInt(form, n, { label: "Size", min: 1, max: 5000 }));
  if (dims.some((d) => d !== null) && dims.some((d) => d === null)) throw new Invalid("Give all three sizes (length, width, height), or none.");

  const image = optionalText(form, "image", { label: "Main image", max: 300 });
  const gallery = String(form.get("gallery") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (gallery.length > 12) throw new Invalid("At most 12 extra images.");

  const tags = Object.keys(TAGS).filter((t) => checked(form, `tag_${t}`));

  return {
    name: text(form, "name", { label: "Name", max: 160 }),
    slug: slugField(form, "slug", { label: "Web address" }),
    brand: text(form, "brand", { label: "Brand", max: 80 }),
    category_slug,
    subcategory_slug,
    description: text(form, "description", { label: "Description", max: 2000 }),
    status: status as ProductRow["status"],
    option_kind: (option || null) as ProductRow["option_kind"],
    price_cents: price,
    special_price_cents: special,
    special_starts_at: special === null ? null : specialStarts,
    special_ends_at: special === null ? null : specialEnds,
    bulk_min_qty: bulkQty,
    bulk_price_cents: bulkPrice,
    max_per_bag: optionalInt(form, "max_per_bag", { label: "Most per bag", min: 1, max: 999 }),
    online_buffer: int(form, "online_buffer", { label: "Kept back for the store", min: 0, max: 9999 }),
    weight_grams: optionalInt(form, "weight_grams", { label: "Weight", min: 1, max: 100_000 }),
    dimensions_mm: dims[0] === null ? null : { l: dims[0], w: dims[1], h: dims[2] },
    image: image ? imagePath(image, "The main image") : null,
    gallery: gallery.map((g) => imagePath(g, "Each extra image")),
    specs: parseSpecs(String(form.get("specs") ?? "")),
    tags,
  };
}

/** The variant form, without its staff-only fields. */
export function readVariant(form: FormData): VariantUpdate {
  const sku = text(form, "sku", { label: "SKU", max: 40 }).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(sku)) throw new Invalid("A SKU is 3–40 capital letters, numbers and dashes.");
  const barcode = optionalText(form, "barcode", { label: "Barcode", max: 14 });
  if (barcode && !/^\d{8,14}$/.test(barcode)) throw new Invalid("A barcode is 8–14 digits.");
  const label = optionalText(form, "option_label", { label: "Option name", max: 60 });
  const swatch = optionalText(form, "swatch", { label: "Swatch", max: 7 });
  if (swatch && !/^#[0-9a-fA-F]{6}$/.test(swatch)) throw new Invalid("A swatch is a colour like #2B4C7E.");
  const image = optionalText(form, "image", { label: "Image", max: 300 });
  return {
    sku,
    barcode,
    option_label: label,
    option_key: label ? slugify(label).slice(0, 40) || null : null,
    swatch: label ? swatch : null,
    price_cents: optionalMoney(form, "price", { label: "Variant price" }),
    image: image ? imagePath(image, "The variant image") : null,
    position: int(form, "position", { label: "Order", min: 0, max: 999 }),
    active: checked(form, "active"),
  };
}

/** The staff-only half of a variant: cost, supplier, shelf and reordering. */
export function readVariantAdmin(form: FormData) {
  const supplier = optionalText(form, "supplier_slug", { label: "Supplier", max: 80 });
  return {
    cost_price_cents: optionalMoney(form, "cost", { label: "Cost price" }),
    supplier_slug: supplier,
    bin_location: optionalText(form, "bin_location", { label: "Shelf", max: 20 }),
    reorder_point: int(form, "reorder_point", { label: "Reorder point", min: 0, max: 100_000 }),
    reorder_qty: int(form, "reorder_qty", { label: "Reorder quantity", min: 0, max: 100_000 }),
  };
}

type CheckProduct = Pick<
  ProductRow,
  "slug" | "name" | "brand" | "category_slug" | "subcategory_slug" | "description" | "specs" | "price_cents" | "tags" | "option_kind" | "bulk_min_qty" | "bulk_price_cents" | "image" | "gallery" | "special_price_cents"
>;
type CheckVariant = Pick<VariantRow, "id" | "option_key" | "option_label" | "swatch" | "price_cents" | "image" | "position" | "active">;

/**
 * Would the store show this product? Builds the shape shoppers get and runs the shared schema.
 * Returns a sentence for staff, or null when it's fine.
 */
export function storeProblem(p: CheckProduct, variants: CheckVariant[]): string | null {
  const live = variants.filter((v) => v.active).sort((a, b) => a.position - b.position);
  if (live.length === 0) return "It needs at least one variant that's on sale.";
  if (!p.option_kind && live.length > 1) return "It has more than one variant on sale but no option type, so shoppers couldn't choose. Choose an option type (colour or pack).";
  if (p.option_kind && live.some((v) => !v.option_key)) return "Each variant on sale needs an option name (like \"Blue\" or \"Pack of 10\") when there's an option type.";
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
    ...(p.special_price_cents ? { special: { priceCents: p.special_price_cents } } : {}),
    ...(p.option_kind
      ? {
          options: {
            kind: p.option_kind,
            values: live.map((v) => ({
              key: v.option_key,
              label: v.option_label,
              stock: 0,
              ...(v.swatch ? { swatch: v.swatch } : {}),
              ...(v.price_cents ? { priceCents: v.price_cents } : {}),
              ...(v.image ? { image: v.image } : {}),
            })),
          },
        }
      : { stock: 0 }),
    ...(p.bulk_min_qty && p.bulk_price_cents ? { bulk: { minQty: p.bulk_min_qty, priceCents: p.bulk_price_cents } } : {}),
    ...(p.image ? { image: p.image } : {}),
    ...(p.gallery.length ? { gallery: p.gallery } : {}),
  });
  if (result.success) return null;
  const issue = result.error.issues[0]!;
  const where = issue.path.join(" ");
  if (where.startsWith("category")) return "That part of the shop isn't one the store shows.";
  if (where.startsWith("description")) return "It needs a description (up to 2,000 characters).";
  if (where.startsWith("options")) return "Too many options (the store shows up to 40), or an option name is too long.";
  return `The store can't show it yet: check ${where || "the fields"}.`;
}

/** Shown under prices: what the shop keeps after VAT and cost. Prices include 15% VAT; costs don't. */
export function margin(priceCents: number, costCents: number | null): { cents: number; percent: number } | null {
  if (!costCents) return null;
  const exVat = Math.round((priceCents * 100) / 115);
  return { cents: exVat - costCents, percent: Math.round(((exVat - costCents) / exVat) * 100) };
}
