/**
 * The home page document ('page:home'): an ordered list of typed sections. The admin validates a
 * draft with this schema before saving it; the web store and app parse the published body with it
 * again and fall back to the defaults if it doesn't parse, so a bad body can never break the store.
 *
 * Text is plain strings, rendered as text (never HTML). Limits keep every field readable on a
 * small phone; they're shown to editors as live character counts.
 */
import { z } from "zod";
import { shapeIds, toneIds } from "./brand";

export const HOME_SCHEMA_VERSION = 1;
export const HOME_KEY = "page:home";

/** One line of plain text: trimmed, no line breaks, no angle brackets. */
export const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Required")
    .max(max, `At most ${max} characters`)
    .regex(/^[^\r\n<>]*$/, "Plain text only, on one line");

/** A link inside our own store: a path starting with one slash. Never another site. */
export const internalHref = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/(?![/\\])[A-Za-z0-9\-._~/?#=&%+]*$/, "Use a page in this store, starting with /");

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Pick a product from the list");
const sectionId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(3).max(40);

export const ctaSchema = z.object({ label: line(32), href: internalHref });
/** A heading with an optional serif-italic accent phrase after it. */
export const headingSchema = z.object({ text: line(60), accent: line(40).optional() });

/** An image from our media library, already re-encoded by the admin. */
export const imageRefSchema = z.object({
  path: z.string().regex(/^media\/[A-Za-z0-9/_.-]+\.(webp|avif)$/).refine((p) => !p.includes(".."), "Bad path"),
  alt: line(200),
  width: z.number().int().min(1).max(8000),
  height: z.number().int().min(1).max(8000),
  focalX: z.number().min(0).max(1).default(0.5),
  focalY: z.number().min(0).max(1).default(0.5),
});

const base = { id: sectionId, hidden: z.boolean().default(false) };

export const heroSectionSchema = z.object({
  ...base,
  type: z.literal("hero"),
  label: line(40),
  lines: z.array(line(24)).min(1).max(3),
  accent: line(24).optional(),
  body: line(220),
  primary: ctaSchema,
  secondary: ctaSchema.optional(),
  /** The school list shown on the hero's notebook card. */
  schoolList: slug,
  deal: z.object({ label: line(24), product: slug }),
  liveStock: z.object({ title: line(60), body: line(180) }),
});

export const aislesSectionSchema = z.object({
  ...base,
  type: z.literal("aisles"),
  eyebrow: line(24),
  title: line(48),
  link: ctaSchema,
});

export const productsSectionSchema = z.object({
  ...base,
  type: z.literal("products"),
  eyebrow: line(24),
  title: line(48),
  link: ctaSchema,
  products: z.array(slug).min(1).max(12),
});

export const schoolListsSectionSchema = z.object({
  ...base,
  type: z.literal("schoolLists"),
  label: line(24),
  heading: headingSchema,
  steps: z.array(z.object({ title: line(40), body: line(120) })).min(1).max(4),
});

export const appPromoSectionSchema = z.object({
  ...base,
  type: z.literal("appPromo"),
  label: line(40),
  heading: headingSchema,
  body: line(260),
  benefits: z.array(line(60)).max(5),
  primary: ctaSchema,
  note: line(80).optional(),
  schoolList: slug,
});

export const bannerLayouts = ["image-right", "image-left", "image-only", "text-only"] as const;

export const bannerSectionSchema = z
  .object({
    ...base,
    type: z.literal("banner"),
    tone: z.enum(toneIds),
    shape: z.enum(shapeIds),
    layout: z.enum(bannerLayouts),
    eyebrow: line(24).optional(),
    heading: headingSchema,
    body: line(200).optional(),
    cta: ctaSchema.optional(),
    image: imageRefSchema.optional(),
  })
  .refine((b) => b.layout === "text-only" || b.image !== undefined, {
    message: "Add an image, or switch the layout to text only",
    path: ["image"],
  })
  .refine((b) => b.layout !== "image-only" || b.cta !== undefined, {
    message: "An image-only banner needs a link, so it goes somewhere",
    path: ["cta"],
  });

export const textSectionSchema = z.object({
  ...base,
  type: z.literal("text"),
  tone: z.enum(toneIds),
  shape: z.enum(shapeIds),
  eyebrow: line(24).optional(),
  heading: headingSchema,
  paragraphs: z.array(line(600)).min(1).max(4),
  cta: ctaSchema.optional(),
});

export const homeSectionSchema = z.discriminatedUnion("type", [
  heroSectionSchema,
  aislesSectionSchema,
  productsSectionSchema,
  schoolListsSectionSchema,
  appPromoSectionSchema,
  bannerSectionSchema,
  textSectionSchema,
]);

export const homeDocumentSchema = z
  .object({ sections: z.array(homeSectionSchema).min(1).max(24) })
  .superRefine((doc, ctx) => {
    const seen = new Set<string>();
    doc.sections.forEach((section, index) => {
      if (seen.has(section.id)) {
        ctx.addIssue({ code: "custom", message: "Two sections share an id", path: ["sections", index, "id"] });
      }
      seen.add(section.id);
      if (section.type === "hero" && index !== 0) {
        ctx.addIssue({ code: "custom", message: "The hero can only be the first section", path: ["sections", index] });
      }
    });
  });

export type HomeSection = z.infer<typeof homeSectionSchema>;
export type HomeSectionType = HomeSection["type"];
export type HomeDocument = z.infer<typeof homeDocumentSchema>;
export type HeroSection = z.infer<typeof heroSectionSchema>;
export type AislesSection = z.infer<typeof aislesSectionSchema>;
export type ProductsSection = z.infer<typeof productsSectionSchema>;
export type SchoolListsSection = z.infer<typeof schoolListsSectionSchema>;
export type AppPromoSection = z.infer<typeof appPromoSectionSchema>;
export type BannerSection = z.infer<typeof bannerSectionSchema>;
export type TextSection = z.infer<typeof textSectionSchema>;
export type Cta = z.infer<typeof ctaSchema>;
export type Heading = z.infer<typeof headingSchema>;
export type ImageRef = z.infer<typeof imageRefSchema>;

/** What editors see in the "Add section" menu. The hero isn't addable: there's one, at the top. */
export const sectionCatalogue: Record<HomeSectionType, { label: string; hint: string; addable: boolean }> = {
  hero: { label: "Hero", hint: "The big opening card with the school-list promise.", addable: false },
  aisles: { label: "Aisles", hint: "The six aisle tiles.", addable: true },
  products: { label: "Product shelf", hint: "Up to 12 products you choose, with live prices and stock.", addable: true },
  schoolLists: { label: "School lists", hint: "The three steps and the school list cards.", addable: true },
  appPromo: { label: "App promo", hint: "The scanning demo on ink.", addable: true },
  banner: { label: "Banner", hint: "Your image and words, in a brand colour and shape.", addable: true },
  text: { label: "Text block", hint: "A heading and a few paragraphs.", addable: true },
};
