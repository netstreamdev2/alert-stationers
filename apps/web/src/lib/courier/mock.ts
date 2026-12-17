/**
 * SERVER ONLY. A pretend courier for development: books instantly and moves the parcel on every 2
 * minutes from the booking (collected, on its way, out for delivery, delivered), like the demo's
 * tracking. Its waybill says TEST in large type. Its quotes are pretend prices, and it never calls
 * an address outlying: try that with The Courier Guy's sandbox. Refused on Vercel production (see
 * index.ts).
 */
import { randomBytes } from "node:crypto";
import { shippingKg, type ShipmentStatus } from "@alert/core/courier";
import { testWaybillPdf } from "../order-pdf";
import { CourierError, type CourierProvider, type TrackingEvent } from "./provider";

const STEP_MS = 2 * 60 * 1000;
/** A pretend price: R100, plus R10 a kilogram past 2 kg. */
const pretendCents = (kg: number) => 10_000 + Math.max(0, Math.ceil(kg) - 2) * 1_000;
const STEPS: { status: ShipmentStatus; description: string; location: string }[] = [
  { status: "collected", description: "Collected from the store", location: "Store" },
  { status: "in_transit", description: "At the courier's hub", location: "Hub" },
  { status: "out_for_delivery", description: "Out for delivery", location: "Local branch" },
  { status: "delivered", description: "Delivered", location: "Delivery address" },
];

export const mockCourier: CourierProvider = {
  id: "mock",
  async book(request) {
    if (request.parcels.length === 0) throw new CourierError("There's nothing to send.");
    const tracking = `TEST${randomBytes(4).toString("hex").toUpperCase()}`;
    const kg = shippingKg(request.parcels);
    // The booking time rides in the reference, so tracking needs no storage of its own.
    return {
      providerRef: `MOCK-${Date.now()}-${tracking}`,
      trackingRef: tracking,
      service: "Economy (test courier)",
      costCents: pretendCents(kg),
      chargedKg: kg,
    };
  },
  async quote(request) {
    if (request.parcels.length === 0) throw new CourierError("There's nothing to send.");
    const kg = shippingKg(request.parcels);
    return { reach: "standard", cents: pretendCents(kg), service: "Economy (test courier)", chargedKg: kg };
  },
  async track({ providerRef }) {
    const bookedAt = Number(providerRef.split("-")[1]);
    if (!Number.isFinite(bookedAt)) throw new CourierError("Unknown test shipment.");
    const reached = Math.min(STEPS.length, Math.floor((Date.now() - bookedAt) / STEP_MS));
    const events: TrackingEvent[] = STEPS.slice(0, reached).map((s, i) => ({
      at: new Date(bookedAt + (i + 1) * STEP_MS).toISOString(),
      status: s.status,
      description: s.description,
      location: s.location,
    }));
    // Pretend it takes two days.
    const day = 24 * 60 * 60 * 1000;
    const details = { etaFrom: new Date(bookedAt + day).toISOString(), etaTo: new Date(bookedAt + 2 * day).toISOString(), fromHub: "DBN", toHub: "JNB" };
    return { status: events.at(-1)?.status ?? "booked", events, details };
  },
  async label(shipment, details) {
    return testWaybillPdf({ ...details, trackingRef: shipment.trackingRef });
  },
};
