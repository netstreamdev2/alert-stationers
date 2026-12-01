/**
 * The public catalogue contract: what the storefront API sends to the apps.
 *
 * Both sides parse through these schemas. The server parses its own response before
 * sending it, and Zod drops every key that isn't listed here, so an admin-only field
 * (cost price, supplier, bin location, reorder levels) can't leak even if a mapper
 * forgets to remove it. The app parses again on arrival and refuses anything malformed.
 *
 * Light entry point (@alert/core/public): no seed data, safe for any client bundle.
 */
import { z } from "zod";
import { categorySlugSchema, productTagSchema } from "./schema";

const cents = z.number().int().positive();
const count = z.number().int().nonnegative();
/**
 * Image paths are root-relative paths on our own origin, never full URLs, so a
 * tampered record can't point the app at someone else's server.
 */
export const imagePathSchema = z.string().regex(/^\/[a-z0-9][a-z0-9/_.-]*\.(?:webp|png|jpg|svg)$/i, "root-relative image path");

/** A SKU's database id: what the bag functions take. Not secret. */
const variantId = z.uuid().optional();

export const publicOptionSchema = z.object({
  variantId,
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(80),
  stock: count,
  swatch: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  priceCents: cents.optional(),
  image: imagePathSchema.optional(),
});

export const publicProductSchema = z.object({
  /** For products without options: the product's single SKU. */
  variantId,
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  name: z.string().min(1).max(160),
  brand: z.string().min(1).max(80),
  category: categorySlugSchema,
  subcategory: z.string().min(1).max(80),
  description: z.string().min(1).max(2000),
  specs: z.array(z.object({ label: z.string().min(1).max(60), value: z.string().min(1).max(120) })).max(20),
  priceCents: cents,
  tags: z.array(productTagSchema),
  special: z.object({ priceCents: cents, endsAt: z.iso.datetime().optional() }).optional(),
  stock: count.optional(),
  options: z.object({ kind: z.enum(["colour", "pack"]), values: z.array(publicOptionSchema).min(1).max(40) }).optional(),
  bulk: z.object({ minQty: z.number().int().min(2), priceCents: cents }).optional(),
  image: imagePathSchema.optional(),
  gallery: z.array(imagePathSchema).max(12).optional(),
});

export const publicCategorySchema = z.object({
  slug: categorySlugSchema,
  name: z.string().min(1).max(80),
  blurb: z.string().min(1).max(400),
  subcategories: z.array(z.object({ slug: z.string().min(1).max(80), name: z.string().min(1).max(80) })),
});

export const catalogueResponseSchema = z.object({
  /** Bumped on breaking changes, so an old app can show "please update" instead of crashing. */
  version: z.literal(1),
  categories: z.array(publicCategorySchema).max(50),
  products: z.array(publicProductSchema).max(5000),
});

export type CatalogueResponse = z.infer<typeof catalogueResponseSchema>;
export type CategorySlug = z.infer<typeof categorySlugSchema>;
export type PublicCategory = z.infer<typeof publicCategorySchema>;
/** The shopper-safe view of a product. Defined by the schema, so the type and the check can never disagree. */
export type PublicProduct = z.infer<typeof publicProductSchema>;
export type PublicOption = z.infer<typeof publicOptionSchema>;

