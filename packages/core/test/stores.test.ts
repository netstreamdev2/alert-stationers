import { describe, expect, it } from "vitest";
import {
  addressLine,
  byDistance,
  distanceKm,
  formatKm,
  formatMinutes,
  formatPhone,
  openState,
  parsePhone,
  readStore,
  readyText,
  saClock,
  weekHours,
  type StoreRow,
} from "../src/stores";

const weekdays = [0, 1, 2, 3, 4].map((weekday) => ({ kind: "open", weekday, opens: "08:00:00", closes: "17:00:00" }));
const row = (over: Partial<StoreRow> = {}): StoreRow => ({
  id: "360f3b70-9550-436d-a571-eb4324ba3afb",
  code: "TEST-1",
  name: "Test Store",
  street: "1 Test Road",
  suburb: "Testville",
  city: "Durban",
  province: "KwaZulu-Natal",
  postal_code: "4001",
  lat: -29.8587,
  lng: 31.0218,
  phone: "+27310000000",
  collect_note: "Ask at the till.",
  ready_hours: 4,
  hold_days: 7,
  collect_same_hours: true,
  location_hours: [...weekdays, { kind: "open", weekday: 5, opens: "08:00:00", closes: "13:00:00" }],
  ...over,
});
// 2026-12-14 is a Monday. SA time is UTC+2.
const sa = (day: number, hhmm: string) => Date.parse(`2026-12-${String(14 + day).padStart(2, "0")}T${hhmm}:00+02:00`);

describe("stores", () => {
  it("reads a store, its hours, and collection hours that follow the opening hours unless set", () => {
    const s = readStore(row())!;
    expect(s.hours).toHaveLength(6);
    expect(s.hours[0]).toEqual({ weekday: 0, opens: "08:00", closes: "17:00" });
    expect(s.collectHours).toEqual(s.hours);
    const own = readStore(
      row({
        collect_same_hours: false,
        location_hours: [...weekdays, { kind: "collect", weekday: 0, opens: "09:00:00", closes: "16:00:00" }],
      }),
    )!;
    expect(own.collectHours).toEqual([{ weekday: 0, opens: "09:00", closes: "16:00" }]);
  });

  it("leaves out a store that isn't complete, and drops fields shoppers mustn't get", () => {
    expect(readStore(row({ lat: null, lng: null }))).toBeNull();
    expect(readStore(row({ phone: null }))).toBeNull();
    expect(readStore({ ...row(), cost: 1 } as StoreRow)).not.toHaveProperty("cost");
  });

  it("measures distance and sorts nearest first", () => {
    const durban = { lat: -29.8587, lng: 31.0218 };
    const pmb = { lat: -29.6006, lng: 30.3794 };
    expect(distanceKm(durban, pmb)).toBeGreaterThan(65);
    expect(distanceKm(durban, pmb)).toBeLessThan(70);
    expect(
      byDistance(
        [
          { id: "far", ...pmb },
          { id: "near", ...durban },
        ],
        durban,
      ).map((s) => s.id),
    ).toEqual(["near", "far"]);
    expect(formatKm(0.004)).toBe("10 m");
    expect(formatKm(0.853)).toBe("850 m");
    expect(formatKm(4.24)).toBe("4.2 km");
    expect(formatKm(37.6)).toBe("38 km");
    expect(formatMinutes(6.2)).toBe("6 min");
    expect(formatMinutes(65)).toBe("1 h 05 min");
  });

  it("reads South African phone numbers however they're typed", () => {
    expect(parsePhone("031 000 0000")).toBe("+27310000000");
    expect(parsePhone("+27 31 000 0000")).toBe("+27310000000");
    expect(parsePhone("(031) 000-0000")).toBe("+27310000000");
    expect(parsePhone("12345")).toBeNull();
    expect(parsePhone("+44 20 7946 0000")).toBeNull();
    expect(formatPhone("+27310000000")).toBe("031 000 0000");
  });

  it("knows whether a store is open, in South African time", () => {
    const hours = readStore(row())!.hours;
    expect(saClock(sa(0, "07:30"))).toEqual({ weekday: 0, minutes: 450 });
    expect(openState(hours, sa(0, "07:30"))).toEqual({ open: false, text: "Opens at 08:00" });
    expect(openState(hours, sa(0, "10:00"))).toEqual({ open: true, text: "Open until 17:00" });
    expect(openState(hours, sa(0, "16:35"))).toEqual({ open: true, text: "Closes in 25 min" });
    expect(openState(hours, sa(4, "18:00"))).toEqual({ open: false, text: "Opens tomorrow at 08:00" });
    expect(openState(hours, sa(5, "14:00"))).toEqual({ open: false, text: "Opens Mon at 08:00" });
    expect(openState([], sa(0, "10:00"))).toEqual({ open: false, text: "Hours not set" });
    expect(weekHours(hours).map((d) => d.text)).toEqual([
      "08:00–17:00",
      "08:00–17:00",
      "08:00–17:00",
      "08:00–17:00",
      "08:00–17:00",
      "08:00–13:00",
      "Closed",
    ]);
  });

  it("says when an order is ready, and where", () => {
    expect(readyText(1)).toBe("Usually ready within 1 hour");
    expect(readyText(4)).toBe("Usually ready within 4 hours");
    expect(readyText(48)).toBe("Usually ready within 2 days");
    expect(addressLine(readStore(row())!)).toBe("1 Test Road, Testville, Durban, 4001");
  });
});
