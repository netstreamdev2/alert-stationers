import { describe, expect, it } from "vitest";
import { bagSnapshotSchema } from "../../src/bag";

// Shape copied from a real bag_set_line response (supabase/tests/smoke_bag.sql).
const response = {
  cartId: "0f3a8d55-8a3b-4f7e-9a51-2a1c3a1f0b11",
  holdsExpireAt: "2026-12-01T09:45:12.483921+00:00",
  lines: [
    {
      variantId: "b4c71e4d-3427-436f-a183-d69e999d5271",
      sku: "AS-ART-0020",
      productSlug: "example-product",
      option: null,
      qty: 3,
      held: true,
    },
  ],
  notices: [
    { variantId: "b4c71e4d-3427-436f-a183-d69e999d5271", sku: "AS-ART-0020", requested: 999, qty: 3, reason: "low_stock" },
  ],
};

describe("bagSnapshotSchema", () => {
  it("parses a real database response, including Postgres timestamps", () => {
    const bag = bagSnapshotSchema.parse(response);
    expect(bag.lines[0]?.qty).toBe(3);
    expect(bag.notices[0]?.reason).toBe("low_stock");
  });

  it("parses an empty bag", () => {
    const bag = bagSnapshotSchema.parse({ cartId: null, holdsExpireAt: null, lines: [], notices: [] });
    expect(bag.lines).toEqual([]);
  });

  it("drops keys it doesn't know, so nothing extra reaches a client", () => {
    const bag = bagSnapshotSchema.parse({
      ...response,
      costPriceCents: 1234,
      lines: [{ ...response.lines[0], supplier: "secret" }],
    });
    expect(bag).not.toHaveProperty("costPriceCents");
    expect(bag.lines[0]).not.toHaveProperty("supplier");
  });

  it("rejects a reason the apps don't know how to explain", () => {
    const bad = { ...response, notices: [{ ...response.notices[0], reason: "whatever" }] };
    expect(() => bagSnapshotSchema.parse(bad)).toThrow();
  });
});
