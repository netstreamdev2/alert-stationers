import { describe, expect, it } from "vitest";
import { agoText, arrivalWindow, hubName, pointAlong, ROUTE_NARROW, ROUTE_WIDE, trackingView, type TrackedParcel } from "../src/tracking";

const sa = (text: string) => Date.parse(`${text}+02:00`);
const NOW = sa("2026-12-17T10:00:00");
const FROM = "2026-12-22T06:00:00Z";
const TO = "2026-12-23T15:00:00Z";
const parcel = (change: Partial<TrackedParcel> = {}): TrackedParcel => ({
  status: "booked",
  problem: null,
  eta_from: FROM,
  eta_to: TO,
  from_hub: "DBN",
  to_hub: "JNB",
  shipment_events: [{ at: "2026-12-17T07:05:04Z", status: "booked", description: "A driver is assigned to collect it", location: "DBN" }],
  ...change,
});

describe("arrivalWindow", () => {
  it("gives the courier's window, and drops days that have gone by", () => {
    expect(arrivalWindow(FROM, TO, NOW)).toEqual({ text: "Tue 22 – Wed 23 Dec", late: false });
    expect(arrivalWindow(FROM, TO, sa("2026-12-21T09:00:00"))?.text).toBe("Tomorrow or Wed 23 Dec");
    expect(arrivalWindow(FROM, TO, sa("2026-12-22T09:00:00"))?.text).toBe("Today or tomorrow");
    expect(arrivalWindow(FROM, TO, sa("2026-12-23T23:30:00"))?.text).toBe("Today");
    expect(arrivalWindow(FROM, TO, sa("2026-12-24T00:10:00"))).toEqual({ text: "Wed 23 Dec", late: true });
  });
  it("names both months when they differ, and counts days in SA time", () => {
    expect(arrivalWindow("2026-12-31T06:00:00Z", "2027-01-02T15:00:00Z", NOW)?.text).toBe("Thu 31 Dec – Sat 2 Jan");
    // 22:30 UTC is already the next day here.
    expect(arrivalWindow("2026-12-21T22:30:00Z", "2026-12-21T23:00:00Z", NOW)?.text).toBe("Tue 22 Dec");
  });
  it("says nothing without a whole, sensible window", () => {
    expect(arrivalWindow(null, TO, NOW)).toBeNull();
    expect(arrivalWindow(FROM, null, NOW)).toBeNull();
    expect(arrivalWindow(TO, FROM, NOW)).toBeNull();
    expect(arrivalWindow("soon", TO, NOW)).toBeNull();
  });
});

describe("trackingView", () => {
  it("leads with when it arrives", () => {
    expect(trackingView(parcel(), NOW)).toMatchObject({ eyebrow: "Arriving", headline: "Tue 22 – Wed 23 Dec", stage: 0, from: "Durban", tone: "moving" });
    expect(trackingView(parcel({ eta_from: null, eta_to: null }), NOW).headline).toBe("Waiting for the driver");
    expect(trackingView(parcel({ status: "in_transit", eta_from: null, eta_to: null }), NOW).headline).toBe("On its way");
  });
  it("is plain about delays and problems, and never shows a date that has passed as still coming", () => {
    const late = trackingView(parcel({ status: "in_transit" }), sa("2026-12-24T09:00:00"));
    expect(late).toMatchObject({ headline: "Later than planned", tone: "held" });
    expect(late.note).toContain("Wed 23 Dec");
    expect(trackingView(parcel({ status: "in_transit", problem: "x" }), NOW)).toMatchObject({ headline: "Held up with the courier", tone: "held" });
  });
  it("only promises today when the driver set out today", () => {
    const out = (at: string) => parcel({ status: "out_for_delivery", shipment_events: [{ at, status: "out_for_delivery", description: "Out for delivery", location: "JNB" }] });
    expect(trackingView(out("2026-12-17T06:00:00Z"), NOW)).toMatchObject({ eyebrow: "Arriving", headline: "Today" });
    expect(trackingView(out("2026-12-16T06:00:00Z"), NOW).headline).toBe("Out for delivery");
  });
  it("ends when it's delivered, whatever came before", () => {
    const v = trackingView(
      parcel({ status: "delivered", problem: "x", shipment_events: [{ at: "2026-12-16T12:05:00Z", status: "delivered", description: "Delivered", location: "JNB" }] }),
      NOW,
    );
    expect(v).toMatchObject({ headline: "Delivered", note: "Yesterday at 14:05", tone: "done", stage: 4, drawn: 1 });
  });
  it("draws the line further at every stage", () => {
    const drawn = (["booked", "collected", "in_transit", "out_for_delivery", "delivered"] as const).map((status) => trackingView(parcel({ status }), NOW));
    for (let i = 1; i < drawn.length; i++) {
      expect(drawn[i]!.drawn).toBeGreaterThan(drawn[i - 1]!.drawn);
      expect(drawn[i]!.drawnBefore).toBe(drawn[i - 1]!.drawn);
    }
    expect(drawn[0]!.drawnBefore).toBe(0);
  });
  it("keeps the logbook by day, newest first, with hubs by name", () => {
    const events = [
      { at: "2026-12-17T07:00:00Z", status: "in_transit", description: "On its way", location: "XYZ" },
      { at: "2026-12-17T05:00:00Z", status: "in_transit", description: "At the hub", location: "jnb" },
      { at: "2026-12-16T12:00:00Z", status: "collected", description: "Collected", location: null },
    ] as const;
    expect(trackingView(parcel({ status: "in_transit", shipment_events: events }), NOW).days).toEqual([
      { day: "Today", events: [{ at: events[0].at, time: "09:00", text: "On its way", place: "XYZ" }, { at: events[1].at, time: "07:00", text: "At the hub", place: "Johannesburg" }] },
      { day: "Yesterday", events: [{ at: events[2].at, time: "14:00", text: "Collected", place: null }] },
    ]);
  });
});

describe("the line", () => {
  it("starts and ends where it's drawn, at a steady pace, inside its frame", () => {
    for (const line of [ROUTE_NARROW, ROUTE_WIDE]) {
      expect(line.d.startsWith(`M${line.xs[0]} ${line.ys[0]}C`)).toBe(true);
      expect(line.d.endsWith(`${line.xs.at(-1)} ${line.ys.at(-1)}`)).toBe(true);
      const step = line.length / (line.xs.length - 1);
      for (let i = 1; i < line.xs.length; i++) {
        expect(Math.hypot(line.xs[i]! - line.xs[i - 1]!, line.ys[i]! - line.ys[i - 1]!)).toBeLessThan(step * 1.05);
        expect(line.xs[i]).toBeGreaterThan(0);
        expect(line.xs[i]).toBeLessThan(line.width);
        expect(line.ys[i]).toBeGreaterThan(0);
        expect(line.ys[i]).toBeLessThan(line.height);
      }
    }
  });
  it("finds points along it, and stays on it past either end", () => {
    expect(pointAlong(ROUTE_NARROW, 0)).toEqual({ x: 30, y: 132 });
    expect(pointAlong(ROUTE_NARROW, 1)).toEqual({ x: 314, y: 66 });
    expect(pointAlong(ROUTE_NARROW, 2)).toEqual(pointAlong(ROUTE_NARROW, 1));
    expect(pointAlong(ROUTE_NARROW, -1)).toEqual(pointAlong(ROUTE_NARROW, 0));
  });
});

it("names hubs and tells the time since", () => {
  expect(hubName("DBN")).toBe("Durban");
  expect(hubName("ZZZ")).toBe("ZZZ");
  expect(hubName(null)).toBeNull();
  expect(agoText("2026-12-17T07:59:40Z", NOW)).toBe("just now");
  expect(agoText("2026-12-17T07:56:00Z", NOW)).toBe("4 min ago");
  expect(agoText("2026-12-17T07:00:00Z", NOW)).toBe("1 hour ago");
  expect(agoText("2026-12-14T07:00:00Z", NOW)).toBe("3 days ago");
});
