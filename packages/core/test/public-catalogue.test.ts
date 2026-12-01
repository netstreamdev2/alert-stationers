import { describe, expect, it } from "vitest";
import { buildCatalogueResponse } from "../src/catalogue/api";
import { catalogueResponseSchema, publicProductSchema } from "../src/catalogue/public-schema";
import { products } from "../src/catalogue/seed";

/** Fields that exist on the admin product (or its options) and must never reach a shopper. */
const ADMIN_ONLY = ["costPriceCents", "supplier", "binLocation", "reorderPoint", "reorderQty", "sku", "barcode", "weightGrams", "dimensionsMm", "imageNotes", "demo"];

function keysDeep(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keysDeep(item, found);
  else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      found.add(key);
      keysDeep(inner, found);
    }
  }
  return found;
}

describe("public catalogue API payload", () => {
  const payload = buildCatalogueResponse();

  it("carries every category and product", () => {
    expect(payload.version).toBe(1);
    expect(payload.categories).toHaveLength(6);
    expect(payload.products).toHaveLength(products.length);
  });

  it("contains no admin-only field anywhere, at any depth", () => {
    const keys = keysDeep(JSON.parse(JSON.stringify(payload)));
    expect(ADMIN_ONLY.filter((key) => keys.has(key))).toEqual([]);
  });

  it("strips admin fields even when a full admin product is passed straight in", () => {
    const leaked = publicProductSchema.parse(products[0]);
    const keys = keysDeep(leaked);
    expect(ADMIN_ONLY.filter((key) => keys.has(key))).toEqual([]);
  });

  it("round-trips through the schema the app uses to check it", () => {
    expect(catalogueResponseSchema.parse(JSON.parse(JSON.stringify(payload)))).toEqual(payload);
  });

  it("refuses image URLs that point off our own origin", () => {
    const product = { ...payload.products[0], image: "https://evil.example/x.webp" };
    expect(publicProductSchema.safeParse(product).success).toBe(false);
    expect(publicProductSchema.safeParse({ ...product, image: "//evil.example/x.webp" }).success).toBe(false);
  });
});
