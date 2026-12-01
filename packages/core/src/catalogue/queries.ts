/**
 * Catalogue lookups. The product rules (stock state, price range…) work on any product. The
 * lookups below run against the SEED catalogue: tests, the demo admin and the /app prototype
 * use them. The store and API use a database Catalogue instead (apps/web/src/lib/catalogue.ts).
 */
import type { CategorySlug, SchoolList } from "./schema";
import { seedCatalogue } from "./seed";

export {
  LOW_STOCK_THRESHOLD,
  availableUnits,
  getOption,
  priceRangeCents,
  schoolListUnitCount,
  stockState,
  totalStock,
} from "./product";
export { unitPriceCents, type Priceable } from "./pricing";
export { Catalogue, type CatalogueData } from "./catalogue";

export const getCategory = (slug: CategorySlug) => seedCatalogue.getCategory(slug);
export const isCategorySlug = (value: string): value is CategorySlug => seedCatalogue.isCategorySlug(value);
export const getProduct = (slug: string) => seedCatalogue.getProduct(slug);
export const findProduct = (slug: string) => seedCatalogue.findProduct(slug);
export const findProducts = (slugs: readonly string[]) => seedCatalogue.findProducts(slugs);
export const getProducts = (slugs: readonly string[]) => slugs.map((s) => seedCatalogue.getProduct(s));
export const productsInCategory = (slug: CategorySlug) => seedCatalogue.productsInCategory(slug);
export const categoryShelves = (slug: CategorySlug) => seedCatalogue.categoryShelves(slug);
export const getSchoolList = (slug: string) => seedCatalogue.getSchoolList(slug);
export const findSchoolList = (slug: string) => seedCatalogue.findSchoolList(slug);
export const schoolListTotalCents = (list: SchoolList) => seedCatalogue.schoolListTotalCents(list);
export const specials = () => seedCatalogue.specials();
