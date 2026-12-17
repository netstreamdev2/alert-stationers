import { describe, expect, it } from "vitest";
import {
  BLANK_BOX,
  BOX_GRAMS,
  BOXES,
  boxesFromDrafts,
  boxFromDraft,
  buildParcels,
  describeBox,
  draftFromBox,
  gramsToKg,
  kgToGrams,
  MAX_BOXES,
  MAX_PARCEL_KG,
  recordedGrams,
  recordedShippingKg,
  suggestedBoxes,
  courierTrackingUrl,
} from "../src/courier";

const pencils = { qty: 2, name: "Colour Pencils, 24", weightGrams: 250, dimensionsMm: { l: 180, w: 130, h: 25 } };

describe("buildParcels", () => {
  it("packs a small order into the smallest box", () => {
    expect(buildParcels([pencils])).toEqual([
      { ...BOXES[0], weightKg: 0.8, description: "Colour Pencils, 24", itemCount: 2, estimated: false },
    ]);
  });
  it("moves up a box size as the goods grow", () => {
    const [parcel] = buildParcels([{ ...pencils, qty: 16 }]);
    expect(parcel?.lengthCm).toBe(BOXES[1].lengthCm);
    expect(parcel?.itemCount).toBe(16);
  });
  it("starts another box past the weight limit", () => {
    const heavy = { qty: 6, name: "Copy paper, box", weightGrams: 5_000, dimensionsMm: { l: 300, w: 210, h: 60 } };
    const parcels = buildParcels([heavy]);
    expect(parcels.length).toBe(2);
    expect(parcels.every((p) => p.weightKg <= MAX_PARCEL_KG)).toBe(true);
    expect(parcels.reduce((s, p) => s + p.itemCount, 0)).toBe(6);
  });
  it("uses stand-ins for a product with no weight or size, and says so", () => {
    const [parcel] = buildParcels([{ qty: 1, name: "Mystery", weightGrams: null, dimensionsMm: null }]);
    expect(parcel?.estimated).toBe(true);
    expect(parcel?.weightKg).toBe(0.8);
  });
  it("names mixed parcels plainly", () => {
    const [parcel] = buildParcels([pencils, { ...pencils, name: "Eraser", qty: 1 }]);
    expect(parcel?.description).toBe("Stationery (3 items)");
  });
  it("ships an item longer than every box in a parcel of its own length", () => {
    const [parcel] = buildParcels([{ qty: 1, name: "Ruler, 1 m", weightGrams: 200, dimensionsMm: { l: 1000, w: 40, h: 5 } }]);
    expect(parcel?.lengthCm).toBe(100);
  });
  it("has nothing to send for nothing", () => {
    expect(buildParcels([])).toEqual([]);
  });
});

describe("courierTrackingUrl", () => {
  it("opens The Courier Guy's own tracking page for the parcel", () => {
    expect(courierTrackingUrl("WZQKFV")).toBe("https://portal.thecourierguy.co.za/track?ref=WZQKFV");
    expect(courierTrackingUrl(" wzqkfv ")).toBe("https://portal.thecourierguy.co.za/track?ref=WZQKFV");
  });
  it("gives no link for anything that isn't a tracking number they issue", () => {
    for (const ref of [null, undefined, "", "ABC", "MOCK-D1", "WZQ KFV", "A&b=1", "X".repeat(21), "<script>"]) {
      expect(courierTrackingUrl(ref), String(ref)).toBeNull();
    }
  });
});

describe("weighing packed boxes", () => {
  it("reads the scale in kilograms as whole grams, never through a float", () => {
    expect(kgToGrams("2.35")).toBe(2350);
    expect(kgToGrams("2,35")).toBe(2350);
    expect(kgToGrams(" 0.8 ")).toBe(800);
    expect(kgToGrams(".5")).toBe(500);
    expect(kgToGrams("2.")).toBe(2000);
    expect(kgToGrams("2.305")).toBe(2305);
    expect(kgToGrams("2.35 kg")).toBe(2350);
    expect(kgToGrams("12KG")).toBe(12000);
    // 0.29 kg is 290 g exactly (0.29 × 1000 in floating point is 289.99999999999994).
    expect(kgToGrams("0.29")).toBe(290);
  });
  it("refuses what isn't kilograms: grams in the kg field, extra decimals, nothing", () => {
    for (const typed of ["2350", "1.2345", "", " ", ".", "kg", "-1", "2.3.5", "two", "1e3"]) {
      expect(kgToGrams(typed), typed).toBeNull();
    }
  });
  it("shows grams as a scale would, without trailing zeros", () => {
    expect(gramsToKg(2350)).toBe("2.35");
    expect(gramsToKg(2305)).toBe("2.305");
    expect(gramsToKg(2050)).toBe("2.05");
    expect(gramsToKg(70_000)).toBe("70");
    expect(gramsToKg(10)).toBe("0.01");
    for (const g of [10, 999, 1000, 2350, 69_999]) expect(kgToGrams(gramsToKg(g))).toBe(g);
  });
  it("takes a standard box's sides from its size, and its weight from the scale", () => {
    expect(boxFromDraft({ ...BLANK_BOX, size: "S", kg: "1.4" }, "the box")).toEqual({ ...BOXES[0], weightGrams: 1400 });
    expect(boxFromDraft({ size: "other", l: "52", w: " 31", h: "18 ", kg: "3" }, "the box")).toEqual({
      lengthCm: 52,
      widthCm: 31,
      heightCm: 18,
      weightGrams: 3000,
    });
  });
  it("holds a box to the database's limits, and says which box is wrong", () => {
    const other = { size: "other", l: "40", w: "30", h: "20", kg: "2" } as const;
    expect(boxFromDraft({ ...other, h: "0" }, "box 2")).toBe("Give box 2’s length, width and height in whole cm, from 1 to 300.");
    expect(boxFromDraft({ ...other, l: "301" }, "the box")).toMatch(/^Give the box’s length/);
    expect(boxFromDraft({ ...other, w: "30.5" }, "the box")).toMatch(/whole cm/);
    expect(boxFromDraft({ ...other, w: "" }, "the box")).toMatch(/whole cm/);
    expect(boxFromDraft({ ...other, kg: "" }, "the box")).toBe("Weigh the box and type its weight in kg, like 2.35 (up to 70 kg).");
    expect(boxFromDraft({ ...other, kg: "0.009" }, "the box")).toMatch(/^Weigh the box/);
    expect(boxFromDraft({ ...other, kg: "70.001" }, "the box")).toMatch(/up to 70 kg/);
    expect(boxFromDraft({ ...other, kg: "0.01" }, "the box")).toMatchObject({ weightGrams: BOX_GRAMS.min });
    expect(boxFromDraft({ ...other, kg: "70" }, "the box")).toMatchObject({ weightGrams: BOX_GRAMS.max });
  });
  it("calls one box the box, and numbers several", () => {
    expect(boxesFromDrafts([{ ...BLANK_BOX }])).toBe("Weigh the box and type its weight in kg, like 2.35 (up to 70 kg).");
    expect(boxesFromDrafts([{ ...BLANK_BOX, kg: "1" }, { ...BLANK_BOX }])).toBe(
      "Weigh box 2 and type its weight in kg, like 2.35 (up to 70 kg).",
    );
    expect(boxesFromDrafts([])).toBe(`Record 1 to ${MAX_BOXES} boxes.`);
    expect(boxesFromDrafts(Array.from({ length: MAX_BOXES + 1 }, () => ({ ...BLANK_BOX, kg: "1" })))).toBe(
      `Record 1 to ${MAX_BOXES} boxes.`,
    );
    expect(boxesFromDrafts([{ ...BLANK_BOX, size: "L", kg: "9.5" }])).toEqual([{ ...BOXES[2], weightGrams: 9500 }]);
  });
  it("puts a recorded box back in the form as it was", () => {
    const medium = { ...BOXES[1], weightGrams: 2350 };
    expect(draftFromBox(medium)).toEqual({ size: "M", l: "40", w: "30", h: "25", kg: "2.35" });
    const own = { lengthCm: 52, widthCm: 31, heightCm: 18, weightGrams: 3005 };
    expect(boxFromDraft(draftFromBox(own), "the box")).toEqual(own);
    expect(describeBox(medium)).toBe("Medium box, 40 × 30 × 25 cm");
    expect(describeBox(own)).toBe("Box, 52 × 31 × 18 cm");
  });
  it("adds up recorded boxes the way the courier charges them", () => {
    const boxes = [
      { ...BOXES[0], weightGrams: 1250 },
      { ...BOXES[2], weightGrams: 4000 },
    ];
    expect(recordedGrams(boxes)).toBe(5250);
    // 30×20×15 + 60×40×40 = 105 000 cm³ ÷ 5000 = 21 kg by size, more than the 5.25 kg on the scale.
    expect(recordedShippingKg(boxes)).toBe(21);
  });
  it("starts weighing with the boxes the parcel rule would choose", () => {
    expect(suggestedBoxes([pencils])).toEqual([{ ...BLANK_BOX, size: "S" }]);
    expect(suggestedBoxes([{ ...pencils, qty: 16 }])).toEqual([{ ...BLANK_BOX, size: "M" }]);
    expect(suggestedBoxes([])).toEqual([BLANK_BOX]);
    const ruler = { qty: 1, name: "Ruler, 1 m", weightGrams: 200, dimensionsMm: { l: 1000, w: 40, h: 5 } };
    // Longer than every box: the largest box, at the ruler's length (as buildParcels ships it).
    expect(suggestedBoxes([ruler])).toEqual([{ size: "other", l: "100", w: "40", h: "40", kg: "" }]);
    const paper = { qty: 6, name: "Copy paper, box", weightGrams: 5_000, dimensionsMm: { l: 300, w: 210, h: 60 } };
    expect(suggestedBoxes([paper])).toHaveLength(2);
  });
});
