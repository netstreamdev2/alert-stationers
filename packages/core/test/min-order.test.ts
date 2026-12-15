import { describe, expect, it } from "vitest";
import { orderMinimum, orderMinimumText } from "../src/catalogue/pricing";

describe("orderMinimum", () => {
  it("says how far a bag is from the minimum", () => {
    expect(orderMinimum(38_000, 50_000)).toEqual({ met: false, shortCents: 12_000, minCents: 50_000 });
    expect(orderMinimum(49_999, 50_000).shortCents).toBe(1);
  });
  it("is met at the minimum and above it", () => {
    expect(orderMinimum(50_000, 50_000)).toEqual({ met: true, shortCents: 0, minCents: 50_000 });
    expect(orderMinimum(80_000, 50_000).met).toBe(true);
  });
  it("treats 0 as no minimum", () => {
    expect(orderMinimum(0, 0).met).toBe(true);
  });
  it("words it the same everywhere", () => {
    expect(orderMinimumText(orderMinimum(38_000, 50_000))).toEqual({
      title: "Add R120.00 more to check out",
      detail: "Orders start at R500.00 in goods, before delivery.",
    });
  });
});
