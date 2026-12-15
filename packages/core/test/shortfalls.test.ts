import { describe, expect, it } from "vitest";
import {
  pickKey,
  pickNeed,
  readShortfalls,
  shortfallChoices,
  shortfallCreditFor,
  shortfallRefundFor,
  shortfallsDue,
  lineOutcome,
  orderMoney,
  walletToApply,
  type ShortfallRow,
} from "../src/orders";

const NOW = Date.parse("2026-12-14T10:00:00Z");
const row = (over: Partial<ShortfallRow> = {}): ShortfallRow => ({
  id: 7,
  qty: 2,
  decide_by: "2026-12-15T10:00:00Z",
  alternative_name: null,
  alternative_unit_cents: null,
  alternative_image: null,
  choice: null,
  chosen_by: null,
  refund_cents: 0,
  credit_cents: 0,
  resolved_at: null,
  order_shortfall_options: [
    { rank: 1, variant_id: "v-red", name: "Red gel pen", unit_cents: 2000, image: null },
    { rank: 0, variant_id: "v-blue", name: "Blue gel pen", unit_cents: 1500, image: "/seed/products/pen.webp" },
  ],
  ...over,
});
const line = (shortfall: ShortfallRow | ShortfallRow[] | null) => ({
  position: 1,
  name: "Black gel pen",
  option_label: null,
  unit_price_cents: 2000,
  order_shortfalls: shortfall,
});

describe("missing items", () => {
  it("reads an embedded shortfall whether the API sends an object or a list", () => {
    expect(readShortfalls([line(row())])).toHaveLength(1);
    expect(readShortfalls([line([row()])])).toHaveLength(1);
    expect(readShortfalls([line(null)])).toEqual([]);
    const [s] = readShortfalls([line(row())]);
    expect(s).toMatchObject({ id: 7, position: 1, qty: 2, unitPriceCents: 2000, creditCents: 0 });
    expect(s?.options.map((o) => o.variantId)).toEqual(["v-blue", "v-red"]);
    expect(s?.options[0]?.image).toBe("/seed/products/pen.webp");
    expect(s?.alternative).toBeUndefined();
    expect(s?.choice).toBeUndefined();
    const [chosen] = readShortfalls([
      line(
        row({
          choice: "alternative",
          chosen_by: "customer",
          alternative_name: "Blue gel pen",
          alternative_unit_cents: 1500,
          credit_cents: 1000,
        }),
      ),
    ]);
    expect(chosen).toMatchObject({ alternative: { name: "Blue gel pen", unitCents: 1500 }, creditCents: 1000 });
  });

  it("ignores values the database shouldn't send", () => {
    const [s] = readShortfalls([line(row({ choice: "free-upgrade", chosen_by: "hacker" }))]);
    expect(s?.choice).toBeUndefined();
    expect(s?.chosenBy).toBeUndefined();
  });

  it("offers every choice while undecided, none after the deadline or once the order moves on", () => {
    const [s] = readShortfalls([line(row())]);
    expect(shortfallChoices(s!, "paid", NOW)).toEqual(["alternative", "wait", "refund"]);
    expect(shortfallChoices(s!, "paid", Date.parse("2026-12-15T10:00:01Z"))).toEqual([]);
    expect(shortfallChoices(s!, "packed", NOW)).toEqual([]);
    const [plain] = readShortfalls([line(row({ order_shortfall_options: [] }))]);
    expect(shortfallChoices(plain!, "paid", NOW)).toEqual(["wait", "refund"]);
  });

  it("lets a waiting customer change their mind, but not after a refund or a sent alternative", () => {
    const [waiting] = readShortfalls([line(row({ choice: "wait", chosen_by: "customer" }))]);
    expect(shortfallChoices(waiting!, "paid", Date.parse("2026-12-20T00:00:00Z"))).toEqual(["alternative", "refund"]);
    const [refunded] = readShortfalls([line(row({ choice: "refund", chosen_by: "customer", resolved_at: "2026-12-14T09:00:00Z" }))]);
    expect(shortfallChoices(refunded!, "paid", NOW)).toEqual([]);
  });

  it("refunds only a refund; a cheaper alternative puts the difference in the wallet, never a negative", () => {
    const [s] = readShortfalls([line(row())]);
    expect(shortfallRefundFor(s!, "refund")).toBe(4000);
    expect(shortfallRefundFor(s!, "alternative")).toBe(0);
    expect(shortfallRefundFor(s!, "wait")).toBe(0);
    expect(shortfallCreditFor(s!, s!.options[0]!)).toBe(1000);
    expect(shortfallCreditFor(s!, s!.options[1]!)).toBe(0);
    expect(shortfallCreditFor(s!, { variantId: "v-gold", name: "Gold pen", unitCents: 2500 })).toBe(0);
  });

  it("after a chosen alternative went missing too: names it, and takes credit already kept off the next choice", () => {
    const [s] = readShortfalls([line(row({ credit_kept: 600, failed_name: "Green gel pen" }))]);
    expect(s).toMatchObject({ creditKeptCents: 600, failedName: "Green gel pen" });
    expect(shortfallChoices(s!, "paid", NOW)).toEqual(["alternative", "refund"]);
    expect(shortfallRefundFor(s!, "refund")).toBe(3400);
    expect(shortfallCreditFor(s!, s!.options[0]!)).toBe(400);
    expect(shortfallCreditFor(s!, s!.options[1]!)).toBe(0);
    // Nothing kept (the difference was taken back): every choice, and full amounts.
    const [clean] = readShortfalls([line(row({ failed_name: "Green gel pen" }))]);
    expect(shortfallChoices(clean!, "paid", NOW)).toEqual(["alternative", "wait", "refund"]);
    expect(shortfallRefundFor(clean!, "refund")).toBe(4000);
    // The money still adds up: R6 kept + R34 refund = the R40 the line cost.
    const [refunded] = readShortfalls([
      line(row({ credit_kept: 600, choice: "refund", refund_cents: 3400, resolved_at: "2026-12-14T11:00:00Z" })),
    ]);
    expect(orderMoney(10000, [refunded!])).toMatchObject({ refundCents: 3400, creditCents: 600, netCents: 6000 });
  });

  it("asks the database to settle only unanswered items past their deadline", () => {
    const [s] = readShortfalls([line(row())]);
    expect(shortfallsDue([s!], NOW)).toBe(false);
    expect(shortfallsDue([s!], Date.parse("2026-12-15T10:00:00Z"))).toBe(true);
    const [waiting] = readShortfalls([line(row({ choice: "wait", chosen_by: "customer" }))]);
    expect(shortfallsDue([waiting!], Date.parse("2026-12-20T00:00:00Z"))).toBe(false);
  });
});

describe("what happened to each line", () => {
  const sf = (over: Partial<ShortfallRow> = {}) => readShortfalls([line(row(over))]);

  it("a line nothing happened to is just packed", () => {
    expect(lineOutcome({ position: 1, qty: 3 }, [])).toMatchObject({ packedQty: 3, missingQty: 0, fate: "ok" });
    expect(lineOutcome({ position: 2, qty: 3 }, sf())).toMatchObject({ fate: "ok" });
  });

  it("missing units: choosing, waiting, back in stock, refunded, swapped", () => {
    expect(lineOutcome({ position: 1, qty: 3 }, sf())).toMatchObject({ packedQty: 1, missingQty: 2, fate: "choose" });
    expect(lineOutcome({ position: 1, qty: 3 }, sf({ choice: "wait", chosen_by: "customer" }))).toMatchObject({ fate: "waiting" });
    expect(
      lineOutcome({ position: 1, qty: 3 }, sf({ choice: "wait", chosen_by: "customer", resolved_at: "2026-12-14T11:00:00Z" })),
    ).toMatchObject({
      packedQty: 3,
      missingQty: 0,
      fate: "back",
    });
    expect(
      lineOutcome(
        { position: 1, qty: 3 },
        sf({ choice: "refund", chosen_by: "auto", refund_cents: 4000, resolved_at: "2026-12-14T11:00:00Z" }),
      ),
    ).toMatchObject({
      packedQty: 1,
      missingQty: 2,
      fate: "refunded",
      refundCents: 4000,
    });
    const swapped = lineOutcome(
      { position: 1, qty: 3 },
      sf({
        choice: "alternative",
        chosen_by: "customer",
        alternative_name: "Blue gel pen",
        alternative_unit_cents: 1500,
        credit_cents: 1000,
        resolved_at: "2026-12-14T11:00:00Z",
      }),
    );
    expect(swapped).toMatchObject({ fate: "swapped", creditCents: 1000, alternative: { name: "Blue gel pen", unitCents: 1500, qty: 2 } });
  });

  it("the money: paid, less refunds and wallet credit, and whether it can still change", () => {
    const open = orderMoney(10000, sf());
    expect(open).toEqual({ paidCents: 10000, walletCents: 0, refundCents: 0, creditCents: 0, netCents: 10000, pending: true });
    const done = orderMoney(10000, [
      ...sf({ choice: "refund", chosen_by: "customer", refund_cents: 4000, resolved_at: "2026-12-14T11:00:00Z" }),
      ...readShortfalls([
        {
          ...line(
            row({
              id: 8,
              choice: "alternative",
              chosen_by: "customer",
              alternative_name: "X",
              alternative_unit_cents: 1500,
              credit_cents: 1000,
              resolved_at: "2026-12-14T11:00:00Z",
            }),
          ),
          position: 2,
        },
      ]),
    ]);
    expect(done).toEqual({ paidCents: 10000, walletCents: 0, refundCents: 4000, creditCents: 1000, netCents: 5000, pending: false });
  });
});

describe("picking", () => {
  it("needs the ordered quantity less what's missing, and the alternative's units when chosen", () => {
    expect(pickNeed({ qty: 5, shortQty: 0 })).toBe(5);
    expect(pickNeed({ qty: 5, shortQty: 2 })).toBe(3);
    const reported = { qty: 5, shortQty: 0, shortfall: { qty: 2, choice: null, resolved: false, hasAlternative: true } };
    expect(pickNeed(reported)).toBe(3);
    expect(pickNeed(reported, true)).toBe(0);
    const swapped = { ...reported, shortfall: { ...reported.shortfall, choice: "alternative" as const, resolved: true } };
    expect(pickNeed(swapped, true)).toBe(2);
    const restocked = { ...reported, shortfall: { ...reported.shortfall, choice: "wait" as const, resolved: true } };
    expect(pickNeed(restocked)).toBe(5);
    expect(pickNeed({ qty: 2, shortQty: 0, shortfall: { qty: 2, choice: "refund", resolved: true, hasAlternative: false } })).toBe(0);
    expect(pickKey(3, false)).toBe("3");
    expect(pickKey(3, true)).toBe("alt:3");
  });
});

describe("paying with the wallet", () => {
  it("covers the whole order when it can", () => {
    expect(walletToApply(1000, 5000)).toBe(1000);
    expect(walletToApply(1000, 1000)).toBe(1000);
  });
  it("never leaves less than R5.00 for the card", () => {
    expect(walletToApply(1000, 400)).toBe(400);
    expect(walletToApply(1000, 700)).toBe(500);
    expect(walletToApply(400, 300)).toBe(0);
  });
  it("uses nothing without a balance", () => {
    expect(walletToApply(1000, 0)).toBe(0);
  });
  it("sends refunds on a wallet-paid order back to the wallet first", () => {
    const [refunded] = readShortfalls([line(row({ choice: "refund", refund_cents: 3000, resolved_at: "2026-12-14T09:00:00Z" }))]);
    const money = orderMoney(10000, refunded ? [refunded] : [], 2000);
    expect(money.walletCents).toBe(2000);
    expect(money.creditCents).toBe(2000);
    expect(money.refundCents).toBe(1000);
    expect(money.netCents).toBe(7000);
  });
});
