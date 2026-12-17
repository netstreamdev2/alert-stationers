/**
 * SERVER ONLY. The one courier interface. Everything else in the store talks to this, never to a
 * courier's API directly.
 */
import type { Parcel, ShipmentStatus } from "@alert/core/courier";

export interface CourierAddress {
  name: string;
  phone: string | null;
  company?: string;
  street: string;
  suburb: string;
  city: string;
  province: string;
  postalCode: string;
}

export interface BookRequest {
  /** Our order number: the courier prints it on the waybill as the customer reference. */
  reference: string;
  from: CourierAddress;
  to: CourierAddress;
  parcels: Parcel[];
  /** Goods value incl. VAT, for insurance (C5: whether to insure is still open). */
  declaredValueCents: number;
}

export interface Booked {
  providerRef: string;
  trackingRef: string;
  service: string;
  /** What the courier charges for it, incl. VAT, when it says (staff only: delivery_costs). */
  costCents: number | null;
  /** The weight the courier charges by (the weight or the size, whichever is more). */
  chargedKg: number | null;
}

export interface QuoteRequest {
  from: CourierAddress;
  to: CourierAddress;
  parcels: Parcel[];
}

/**
 * What the courier says about delivering to an address. "regional": it reaches the address only
 * on its regional (outlying) services; "not-found": it couldn't find the address.
 */
export interface Quote {
  reach: "standard" | "regional" | "not-found";
  /** The cheapest suitable service's price, incl. VAT (staff only); null when not found. */
  cents: number | null;
  service: string | null;
  chargedKg: number | null;
}

export interface TrackingEvent {
  at: string;
  status: ShipmentStatus;
  description: string;
  location?: string;
}

export interface Tracking {
  status: ShipmentStatus;
  events: TrackingEvent[];
  /** When it should arrive, and the hubs it travels between, as far as the courier says. */
  details: { etaFrom?: string; etaTo?: string; fromHub?: string; toHub?: string };
}

export interface CourierProvider {
  id: "mock" | "shiplogic";
  book(request: BookRequest): Promise<Booked>;
  /** Asks what delivering these parcels to an address would take. Books nothing. */
  quote(request: QuoteRequest): Promise<Quote>;
  /** Where the parcel is, read from the courier (never from a webhook's body). */
  track(shipment: { providerRef: string; trackingRef: string }): Promise<Tracking>;
  /** The waybill to print and stick on the box. */
  label(shipment: { providerRef: string; trackingRef: string }, details: LabelDetails): Promise<Uint8Array>;
}

/** What our own test waybill prints; a real courier makes its own. */
export interface LabelDetails {
  reference: string;
  from: CourierAddress;
  to: CourierAddress;
  parcels: Parcel[];
}

/** The courier refused or couldn't be reached; the message is safe to show staff. */
export class CourierError extends Error {}
