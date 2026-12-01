/**
 * A catalogue: categories, products and school lists, from any source. The store and the API
 * build one from the database (shopper-safe fields only); the seed builds one for tests and
 * demos. Every lookup, bag rule and price total goes through an instance, so it's always clear
 * which data a page is showing.
 */
import { MAX_BAG_LINES, MAX_LINE_QTY, lineKey, type BagLine, type PricedBag, type PricedLine } from "../bag-types";
import { unitPriceCents } from "./pricing";
import { availableUnits } from "./product";
import { catalogueResponseSchema, type CatalogueResponse, type PublicCategory, type PublicProduct } from "./public-schema";
import type { CategorySlug, SchoolList } from "./schema";

export interface CatalogueData<P extends PublicProduct = PublicProduct> {
  categories: PublicCategory[];
  products: P[];
  schoolLists: SchoolList[];
}

/** P is the product shape: shopper-safe by default; the seed catalogue carries full products. */
export class Catalogue<P extends PublicProduct = PublicProduct> {
  readonly categories: PublicCategory[];
  readonly products: P[];
  readonly schoolLists: SchoolList[];
  private readonly bySlug: Map<string, P>;

  constructor(data: CatalogueData<P>) {
    this.categories = data.categories;
    this.products = data.products;
    this.schoolLists = data.schoolLists;
    this.bySlug = new Map(data.products.map((p) => [p.slug, p]));
  }

  getCategory(slug: CategorySlug): PublicCategory {
    const category = this.categories.find((c) => c.slug === slug);
    if (!category) throw new Error(`Unknown category: ${slug}`);
    return category;
  }

  isCategorySlug(value: string): value is CategorySlug {
    return this.categories.some((c) => c.slug === value);
  }

  getProduct(slug: string): P {
    const product = this.bySlug.get(slug);
    if (!product) throw new Error(`Unknown product: ${slug}`);
    return product;
  }

  /** Like getProduct, but undefined instead of throwing: for slugs from URLs and published content. */
  findProduct(slug: string): P | undefined {
    return this.bySlug.get(slug);
  }

  /** The products that exist, in order, skipping any slug that doesn't. */
  findProducts(slugs: readonly string[]): P[] {
    return slugs.map((s) => this.bySlug.get(s)).filter((p): p is P => p !== undefined);
  }

  productsInCategory(slug: CategorySlug): P[] {
    return this.products.filter((p) => p.category === slug);
  }

  /** A category's subcategories with their products, in the category's own order. Empty ones are skipped. */
  categoryShelves(slug: CategorySlug): { slug: string; name: string; products: P[] }[] {
    const inCategory = this.productsInCategory(slug);
    return this.getCategory(slug)
      .subcategories.map((sub) => ({ ...sub, products: inCategory.filter((p) => p.subcategory === sub.slug) }))
      .filter((shelf) => shelf.products.length > 0);
  }

  specials(): P[] {
    return this.products.filter((p) => p.special);
  }

  getSchoolList(slug: string): SchoolList {
    const list = this.findSchoolList(slug);
    if (!list) throw new Error(`Unknown school list: ${slug}`);
    return list;
  }

  findSchoolList(slug: string): SchoolList | undefined {
    return this.schoolLists.find((l) => l.slug === slug);
  }

  /** What the whole list costs today. Lines for products that no longer exist are left out. */
  schoolListTotalCents(list: SchoolList): number {
    return list.items.reduce((sum, item) => {
      const product = this.bySlug.get(item.product);
      return product ? sum + unitPriceCents(product, item.option, item.qty) * item.qty : sum;
    }, 0);
  }

  /** The database id of the SKU a shopper means: the option's variant, or the product's own. */
  variantId(slug: string, option?: string): string | undefined {
    const product = this.bySlug.get(slug);
    if (!product) return undefined;
    if (option) return product.options?.values.find((o) => o.key === option)?.variantId;
    return product.options ? undefined : product.variantId;
  }

  /** Why a requested line can't go in the bag, or null if it can. */
  lineProblem(line: { slug: string; option?: string | undefined }): string | null {
    const product = this.bySlug.get(line.slug);
    if (!product) return "That product doesn't exist.";
    if (product.options && !line.option) return "Choose an option first.";
    if (!product.options && line.option) return "That product has no options.";
    if (line.option && !product.options?.values.some((o) => o.key === line.option)) return "That option doesn't exist.";
    if (availableUnits(product, line.option) <= 0) return "Sold out.";
    return null;
  }

  /**
   * Prices a bag against this catalogue. Lines for unknown or sold-out items are dropped and
   * quantities are clamped to stock, unless `held` says the database already holds them.
   * This is the only place totals come from.
   */
  priceBag(lines: readonly BagLine[], options: { held?: boolean } = {}): PricedBag {
    const priced: PricedLine[] = [];
    for (const line of lines) {
      const product = this.bySlug.get(line.slug);
      if (!product) continue;
      if (!options.held && this.lineProblem(line)) continue;
      const option = line.option ? product.options?.values.find((o) => o.key === line.option) : undefined;
      if (line.option && !option) continue;
      // A held line is the shopper's already: its units aren't in the public stock count, so the
      // most they can have is what they hold plus what's still free.
      const free = availableUnits(product, line.option);
      const maxQty = options.held ? Math.min(Math.max(line.qty + free, line.qty), MAX_LINE_QTY) : Math.min(free, MAX_LINE_QTY);
      const qty = Math.min(line.qty, maxQty);
      const unit = unitPriceCents(product, line.option, qty);
      const regular = unitPriceCents(product, line.option, 1);
      // A line for a specific option only shows that option's own photo, never another colour's.
      const image = option ? option.image : product.image;
      priced.push({
        key: lineKey(line.slug, line.option),
        slug: product.slug,
        ...(line.option ? { option: line.option } : {}),
        ...(option ? { optionLabel: option.label } : {}),
        name: product.name,
        brand: product.brand,
        category: product.category,
        ...(image ? { image } : {}),
        qty,
        maxQty,
        unitPriceCents: unit,
        regularUnitPriceCents: regular,
        lineTotalCents: unit * qty,
        bulkApplied: unit < regular && !product.special,
      });
    }
    return {
      lines: priced,
      count: priced.reduce((sum, l) => sum + l.qty, 0),
      subtotalCents: priced.reduce((sum, l) => sum + l.lineTotalCents, 0),
    };
  }

  /** Adds to a line (or creates it), clamped to stock and the per-line maximum. */
  addLine(lines: readonly BagLine[], add: BagLine): BagLine[] {
    const product = this.bySlug.get(add.slug);
    const max = product ? Math.min(availableUnits(product, add.option), MAX_LINE_QTY) : 0;
    const key = lineKey(add.slug, add.option);
    const existing = lines.find((l) => lineKey(l.slug, l.option) === key);
    if (existing) {
      return lines.map((l) => (l === existing ? { ...l, qty: Math.min(l.qty + add.qty, max) } : l));
    }
    return [...lines, { ...add, qty: Math.min(add.qty, max) }].slice(-MAX_BAG_LINES);
  }

  /** Sets a line's quantity (0 removes it), clamped to stock. */
  setLineQty(lines: readonly BagLine[], key: string, qty: number): BagLine[] {
    return lines.flatMap((l) => {
      if (lineKey(l.slug, l.option) !== key) return [l];
      if (qty <= 0) return [];
      const product = this.bySlug.get(l.slug);
      const max = product ? Math.min(availableUnits(product, l.option), MAX_LINE_QTY) : 0;
      return [{ ...l, qty: Math.min(qty, max) }];
    });
  }

  /** The public catalogue for the apps, parsed through the public schema on the way out. */
  toResponse(): CatalogueResponse {
    return catalogueResponseSchema.parse({ version: 1, categories: this.categories, products: this.products });
  }
}
