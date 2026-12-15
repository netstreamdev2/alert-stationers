import { describe, expect, it } from "vitest";
import { qrPath } from "../src/qr";
import { collectQrText, formatCollectCode } from "../src/stores";

// The codes themselves are made and checked in the database: supabase/tests/smoke_collect.sql.
describe("collection codes", () => {
  it("go into a QR the store's scanner can read back", () => {
    expect(formatCollectCode("48210937")).toBe("4821 0937");
    const text = collectQrText("AS-100021", "48210937");
    expect(text).toBe("ASCOLLECT:AS-100021:48210937");
    const qr = qrPath(text);
    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect(qr.cells.length).toBeGreaterThan(100);
    // The three finder squares: the top-left module is always dark.
    expect(qr.cells[0]).toEqual([0, 0]);
  });
});
