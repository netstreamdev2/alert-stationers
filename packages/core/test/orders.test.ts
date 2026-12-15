import { describe, expect, it } from "vitest";
import { DEMO_STEP_MS, deliveryFeeCents, orderProgress, toE164Phone, toLocalPhone, vatIncludedCents } from "../src/orders";
import { checkoutSchema, fieldErrors, orderDetailsSchema } from "../src/orders-schema";

const paidAt = "2026-11-11T08:00:00.000Z";
const t0 = Date.parse(paidAt);

describe("delivery and VAT", () => {
  it("charges courier delivery until the demo free-delivery threshold", () => {
    expect(deliveryFeeCents("courier", 74999)).toBe(9900);
    expect(deliveryFeeCents("courier", 75000)).toBe(0);
    expect(deliveryFeeCents("collect", 100)).toBe(0);
  });

  it("works out the VAT inside a VAT-inclusive total", () => {
    expect(vatIncludedCents(11500)).toBe(1500);
  });
});

describe("order progress", () => {
  const base = { method: "courier" as const, advances: [] as string[] };

  it("waits for payment, or shows a decline", () => {
    expect(orderProgress(base, t0).status).toBe("awaiting-payment");
    expect(orderProgress({ ...base, failedAt: paidAt }, t0).status).toBe("payment-failed");
  });

  it("moves one step every demo interval after payment, and stops at the end", () => {
    const order = { ...base, paidAt };
    expect(orderProgress(order, t0).status).toBe("paid");
    expect(orderProgress(order, t0 + DEMO_STEP_MS).status).toBe("packed");
    expect(orderProgress(order, t0 + 2 * DEMO_STEP_MS).status).toBe("shipped");
    const end = orderProgress(order, t0 + 100 * DEMO_STEP_MS);
    expect(end.status).toBe("delivered");
    expect(end.final).toBe(true);
    expect(end.steps.every((s) => s.done && s.at)).toBe(true);
  });

  it("jumps ahead when staff advance it", () => {
    const order = { ...base, paidAt, advances: ["2026-11-11T08:00:30.000Z", "2026-11-11T08:00:40.000Z"] };
    expect(orderProgress(order, t0 + 1000).status).toBe("shipped");
  });

  it("uses collection steps for collect orders", () => {
    const order = { method: "collect" as const, paidAt, advances: [] };
    expect(orderProgress(order, t0 + 2 * DEMO_STEP_MS).status).toBe("ready");
  });

  it("stops everything when cancelled", () => {
    expect(orderProgress({ ...base, paidAt, cancelledAt: paidAt }, t0 + DEMO_STEP_MS).status).toBe("cancelled");
  });
});

describe("checkout validation", () => {
  const contact = { name: "Thandi M.", phone: "082 123 4567" };
  const address = { street: "14 Protea Lane", suburb: "Parkhurst", city: "Johannesburg", province: "Gauteng", postalCode: "2193" };

  it("accepts a courier order with an SA address and normalises the phone", () => {
    const result = checkoutSchema.safeParse({ method: "courier", payment: "card", contact, address });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.contact.phone).toBe("0821234567");
  });

  it("needs an address for delivery but not for collection", () => {
    expect(checkoutSchema.safeParse({ method: "courier", payment: "card", contact }).success).toBe(false);
    expect(checkoutSchema.safeParse({ method: "collect", payment: "eft", contact }).success).toBe(true);
  });

  it("makes a real collection name its store, and only a real store id", () => {
    const store = "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
    const collect = { method: "collect", payment: "payfast", contact };
    const missing = orderDetailsSchema.safeParse(collect);
    expect(missing.success).toBe(false);
    if (!missing.success) expect(fieldErrors(missing.error).storeId).toBe("Choose a store to collect from");
    expect(orderDetailsSchema.safeParse({ ...collect, storeId: store }).success).toBe(true);
    expect(orderDetailsSchema.safeParse({ ...collect, storeId: "durban-1" }).success).toBe(false);
    expect(orderDetailsSchema.safeParse({ method: "courier", payment: "payfast", contact, address }).success).toBe(true);
  });

  it("gives field-level messages", () => {
    const result = checkoutSchema.safeParse({ method: "courier", payment: "card", contact: { name: "T", phone: "123" }, address: { ...address, postalCode: "21" } });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = fieldErrors(result.error);
      expect(errors["contact.phone"]).toMatch(/South African/);
      expect(errors["address.postalCode"]).toMatch(/4 digits/);
    }
  });
});

describe("real orders track their recorded status, not the demo timer", () => {
  const base = { method: "courier" as const, paidAt: "2026-12-01T08:00:00.000Z", advances: [] };

  it("shows exactly the steps staff recorded", () => {
    const p = orderProgress(
      { ...base, status: "shipped", history: [{ status: "packed", at: "2026-12-01T09:00:00.000Z" }, { status: "shipped", at: "2026-12-01T10:00:00.000Z" }] },
      Date.parse("2026-12-09T00:00:00.000Z"),
    );
    expect(p.status).toBe("shipped");
    expect(p.steps.filter((s) => s.done).map((s) => s.status)).toEqual(["paid", "packed", "shipped"]);
    expect(p.steps[2]?.at).toBe("2026-12-01T10:00:00.000Z");
    expect(p.final).toBe(false);
  });

  it("never moves on by itself, however long it waits", () => {
    const p = orderProgress({ ...base, status: "paid", history: [] }, Date.parse("2027-06-01T00:00:00.000Z"));
    expect(p.status).toBe("paid");
  });

  it("is final once collected", () => {
    const p = orderProgress({ ...base, method: "collect", status: "collected", history: [] }, Date.parse("2026-12-01T12:00:00.000Z"));
    expect(p.final).toBe(true);
  });
});

describe("phone numbers", () => {
  it("stores South African numbers in one form, whichever way they were typed", () => {
    expect(toE164Phone("082 123 4567")).toBe("+27821234567");
    expect(toE164Phone("(082) 123-4567")).toBe("+27821234567");
    expect(toE164Phone("+27 82 123 4567")).toBe("+27821234567");
    expect(toE164Phone("0021234567")).toBeNull();
    expect(toE164Phone("+44 7700 900123")).toBeNull();
    expect(toE164Phone("")).toBeNull();
  });

  it("shows a stored number the way shoppers write it", () => {
    expect(toLocalPhone("+27821234567")).toBe("082 123 4567");
    expect(toLocalPhone(null)).toBe("");
    expect(toLocalPhone("not a number")).toBe("");
  });
});
