import { describe, expect, it } from "vitest";
import { BOXES, buildParcels, shippingKg } from "../src/courier";
import {
  deliveryAmountText,
  deliveryCharge,
  deliveryLineHint,
  deliveryLines,
  formatKg,
  freeDeliveryShortCents,
  freeDeliveryText,
  orderDeliveryParts,
  reachText,
  remoteNoteText,
  type DeliveryPricing,
} from "../src/delivery";
import { deliveryAnswerSchema, heavyBandsSchema, pricingFromSettings } from "../src/delivery-schema";

// The test values the database starts with.
const pricing: DeliveryPricing = {
  feeCents: 8_000,
  freeFromCents: 75_000,
  heavyBands: [
    { overKg: 15, cents: 10_000 },
    { overKg: 30, cents: 30_000 },
  ],
  remoteCents: 5_000,
};
const light = { shippingKg: 2, remote: false };

describe("deliveryCharge", () => {
  it("charges the standard fee under the free-delivery total", () => {
    expect(deliveryCharge(pricing, { ...light, subtotalCents: 74_999 })).toEqual({
      totalCents: 8_000,
      standardCents: 8_000,
      free: false,
      heavyCents: 0,
      heavyOverKg: null,
      remoteCents: 0,
    });
  });
  it("waives the standard fee from the free-delivery total", () => {
    const c = deliveryCharge(pricing, { ...light, subtotalCents: 75_000 });
    expect(c).toMatchObject({ totalCents: 0, standardCents: 0, free: true });
  });
  it("is never free without a free-delivery total, and always free from R0", () => {
    expect(deliveryCharge({ ...pricing, freeFromCents: null }, { ...light, subtotalCents: 10_000_000 }).standardCents).toBe(8_000);
    expect(deliveryCharge({ ...pricing, freeFromCents: 0 }, { ...light, subtotalCents: 0 }).free).toBe(true);
  });
  it("adds the heavy surcharge only past a band's weight, in tenths of a kilogram", () => {
    const at = (shippingKg: number) => deliveryCharge(pricing, { subtotalCents: 50_000, shippingKg, remote: false });
    expect(at(15).heavyCents).toBe(0);
    expect(at(15.1)).toMatchObject({ heavyCents: 10_000, heavyOverKg: 15, totalCents: 18_000 });
    expect(at(30).heavyCents).toBe(10_000);
    expect(at(30.1)).toMatchObject({ heavyCents: 30_000, heavyOverKg: 30 });
  });
  it("applies the highest band passed, not the sum, whatever order the bands come in", () => {
    const shuffled = { ...pricing, heavyBands: [...pricing.heavyBands].reverse() };
    expect(deliveryCharge(shuffled, { subtotalCents: 50_000, shippingKg: 45, remote: false }).heavyCents).toBe(30_000);
  });
  it("adds the outlying-area surcharge for a regional address", () => {
    expect(deliveryCharge(pricing, { ...light, subtotalCents: 50_000, remote: true })).toMatchObject({ totalCents: 13_000, remoteCents: 5_000 });
  });
  it("keeps surcharges when delivery is free", () => {
    expect(deliveryCharge(pricing, { subtotalCents: 90_000, shippingKg: 31, remote: true })).toEqual({
      totalCents: 35_000,
      standardCents: 0,
      free: true,
      heavyCents: 30_000,
      heavyOverKg: 30,
      remoteCents: 5_000,
    });
  });
  it("has no heavy surcharge without bands", () => {
    expect(deliveryCharge({ ...pricing, heavyBands: [] }, { subtotalCents: 0, shippingKg: 900, remote: false }).heavyCents).toBe(0);
  });
  it("refuses amounts that aren't whole cents and weights that aren't weights", () => {
    expect(() => deliveryCharge(pricing, { ...light, subtotalCents: 10.5 })).toThrow(TypeError);
    expect(() => deliveryCharge({ ...pricing, feeCents: 79.99 }, { ...light, subtotalCents: 0 })).toThrow(TypeError);
    expect(() => deliveryCharge(pricing, { subtotalCents: 0, shippingKg: Number.NaN, remote: false })).toThrow(TypeError);
    expect(() => deliveryCharge(pricing, { subtotalCents: 0, shippingKg: -1, remote: false })).toThrow(TypeError);
  });
});

describe("free delivery nudge", () => {
  const feeOnly = { standardCents: 8_000, heavyCents: 0, remoteCents: 0 };
  it("says how far a bag is from free delivery", () => {
    expect(freeDeliveryShortCents(pricing, 50_000)).toBe(25_000);
    expect(freeDeliveryText(25_000, 75_000, feeOnly)).toEqual({
      title: "Add R250.00 more for free delivery",
      detail: "Delivery is free on goods of R750.00 or more.",
    });
  });
  it("never promises free delivery when a surcharge would still be charged", () => {
    expect(freeDeliveryText(17_800, 75_000, { ...feeOnly, heavyCents: 10_000 })).toEqual({
      title: "Add R178.00 more, save R80.00 on delivery",
      detail: "On goods of R750.00 or more, the R80.00 delivery fee is free. The large order charge still applies.",
    });
    expect(freeDeliveryText(17_800, 75_000, { ...feeOnly, remoteCents: 5_000 })?.detail).toMatch(/The outlying area charge still applies\.$/);
    expect(freeDeliveryText(17_800, 75_000, { ...feeOnly, heavyCents: 10_000, remoteCents: 5_000 })?.detail).toMatch(
      /The large order and outlying area charges still apply\.$/,
    );
    for (const extra of [{ heavyCents: 1 }, { remoteCents: 1 }]) {
      expect(JSON.stringify(freeDeliveryText(1, 75_000, { ...feeOnly, ...extra }))).not.toMatch(/free delivery/i);
    }
  });
  it("goes quiet once free, and when delivery is never free", () => {
    expect(freeDeliveryShortCents(pricing, 80_000)).toBe(0);
    expect(freeDeliveryText(0, 75_000, feeOnly)).toBeNull();
    expect(freeDeliveryShortCents({ freeFromCents: null }, 0)).toBeNull();
    expect(freeDeliveryText(null, null, feeOnly)).toBeNull();
    // A store that charges no standard fee has nothing to save.
    expect(freeDeliveryText(25_000, 75_000, { standardCents: 0, heavyCents: 10_000, remoteCents: 0 })).toBeNull();
  });
});

describe("the words", () => {
  it("splits a stored order's delivery into its parts", () => {
    expect(orderDeliveryParts({ deliveryCents: 23_000, heavyCents: 10_000, remoteCents: 5_000 })).toEqual({
      standardCents: 8_000,
      heavyCents: 10_000,
      remoteCents: 5_000,
    });
  });
  it("lists the standard line always and surcharges only when charged", () => {
    expect(deliveryLines({ standardCents: 0, heavyCents: 0, remoteCents: 0 })).toEqual([{ key: "standard", label: "Delivery", cents: 0 }]);
    expect(deliveryLines({ standardCents: 8_000, heavyCents: 10_000, remoteCents: 5_000 }).map((l) => l.label)).toEqual([
      "Delivery",
      "Large or heavy order",
      "Outlying area",
    ]);
  });
  it("shows a free fee as Free", () => {
    expect(deliveryAmountText(0)).toBe("Free");
    expect(deliveryAmountText(8_000)).toBe("R80.00");
  });
  it("explains each surcharge", () => {
    const [, heavy, remote] = deliveryLines({ standardCents: 8_000, heavyCents: 10_000, remoteCents: 5_000 });
    expect(deliveryLineHint(heavy!, 15)).toBe("Ships at over 15 kg, by weight or box size");
    expect(deliveryLineHint(remote!, null)).toBe("Your address is outside the courier’s main routes");
    expect(remoteNoteText(5_000)).toBe("Outlying areas add R50.00. We check your address before you pay.");
    expect(remoteNoteText(0)).toBeNull();
    expect(reachText("not-found", 5_000)).toMatch(/couldn.t find this address/);
    expect(reachText("regional", 5_000)).toBe("This address is outside the courier’s main routes, so delivery adds R50.00.");
    expect(reachText("regional", 0)).toBeNull();
    expect(reachText("standard", 5_000)).toBeNull();
    expect(reachText("unknown", 5_000)).toBeNull();
  });
  it("formats weights to one decimal place at most", () => {
    expect(formatKg(15)).toBe("15 kg");
    expect(formatKg(15.5)).toBe("15.5 kg");
    expect(formatKg(0.25)).toBe("0.3 kg");
  });
});

describe("shippingKg", () => {
  const [small, medium, large] = BOXES;
  it("is the weight when the boxes are heavy for their size", () => {
    expect(shippingKg([{ ...small, weightKg: 4 }])).toBe(4);
  });
  it("is the size (cm³ ÷ 5000) when the boxes are light for their size", () => {
    // 60 × 40 × 40 ÷ 5000 = 19.2
    expect(shippingKg([{ ...large, weightKg: 5 }])).toBe(19.2);
  });
  it("compares the totals over the whole shipment, not box by box", () => {
    // Weight 1 + 9 = 10 kg; size 1.8 + 6 = 7.8 kg.
    expect(shippingKg([{ ...small, weightKg: 1 }, { ...medium, weightKg: 9 }])).toBe(10);
    // Weight 0.5 + 8 = 8.5 kg; size 19.2 + 1.8 = 21 kg.
    expect(shippingKg([{ ...large, weightKg: 0.5 }, { ...small, weightKg: 8 }])).toBe(21);
  });
  it("rounds up to the next 0.1 kg", () => {
    expect(shippingKg([{ lengthCm: 10, widthCm: 10, heightCm: 10, weightKg: 0.81 }])).toBe(0.9);
    expect(shippingKg([{ lengthCm: 31, widthCm: 20, heightCm: 15, weightKg: 0.1 }])).toBe(1.9);
  });
  it("is nothing for nothing", () => {
    expect(shippingKg([])).toBe(0);
  });
  it("works on what the parcel rule packs", () => {
    const parcels = buildParcels([{ qty: 2, name: "Colour Pencils, 24", weightGrams: 250, dimensionsMm: { l: 180, w: 130, h: 25 } }]);
    // One small box: 0.8 kg on the scale, 1.8 kg by size.
    expect(shippingKg(parcels)).toBe(1.8);
  });
});

describe("heavyBandsSchema", () => {
  it("takes the database's default", () => {
    expect(heavyBandsSchema.parse(pricing.heavyBands)).toEqual(pricing.heavyBands);
    expect(heavyBandsSchema.parse([])).toEqual([]);
  });
  it("refuses what the database would", () => {
    const bad: unknown[] = [
      [{ overKg: 15, cents: 10_000 }, { overKg: 15, cents: 20_000 }],
      [{ overKg: 15, cents: 10_000 }, { overKg: 20, cents: 10_000 }],
      [{ overKg: 15.25, cents: 10_000 }],
      [{ overKg: 15, cents: 100.5 }],
      [{ overKg: 15, cents: 10_000, label: "x" }],
      [{ overKg: 0, cents: 10_000 }],
      [{ overKg: 1001, cents: 10_000 }],
      [{ overKg: 15, cents: 1_000_001 }],
      Array.from({ length: 5 }, (_, i) => ({ overKg: 10 * (i + 1), cents: 1000 * (i + 1) })),
    ];
    for (const bands of bad) expect(heavyBandsSchema.safeParse(bands).success, JSON.stringify(bands)).toBe(false);
  });
});

describe("pricingFromSettings", () => {
  it("reads shop_settings' delivery columns", () => {
    expect(
      pricingFromSettings({
        delivery_fee_cents: 8_000,
        free_delivery_from_cents: null,
        heavy_bands: [{ overKg: 15, cents: 10_000 }],
        remote_surcharge_cents: 5_000,
      }),
    ).toEqual({ feeCents: 8_000, freeFromCents: null, heavyBands: [{ overKg: 15, cents: 10_000 }], remoteCents: 5_000 });
  });
  it("refuses a malformed row", () => {
    expect(() => pricingFromSettings({ delivery_fee_cents: 8_000 })).toThrow();
  });
});

describe("deliveryAnswerSchema", () => {
  it("drops what the app has no business seeing", () => {
    const answer = deliveryAnswerSchema.parse({
      subtotalCents: 50_000,
      charge: { totalCents: 8_000, standardCents: 8_000, free: false, heavyCents: 0, heavyOverKg: null, remoteCents: 0, quoteCents: 14_900 },
      freeShortCents: 25_000,
      freeFromCents: 75_000,
      remoteCents: 5_000,
      shippingKg: 2,
      quoteCents: 14_900,
    });
    expect(answer).not.toHaveProperty("quoteCents");
    expect(answer).not.toHaveProperty("shippingKg");
    expect(answer.charge).not.toHaveProperty("quoteCents");
  });
});
