/**
 * SERVER ONLY. The Courier Guy, through ShipLogic's v2 API, with a bearer API key.
 *
 * Checked against The Courier Guy's API documentation (their Postman collection, 2026-12-15) and
 * their sandbox: live keys use api.portal.thecourierguy.co.za, sandbox keys api.shiplogic.com
 * (SHIPLOGIC_BASE_URL; only those two hosts). Bearer auth, the rates and shipments
 * requests, tracking at tracking/shipments, the status list, and the waybill as a signed link.
 * The rates reply was confirmed in the sandbox (2026-12-16): each rate has `rate` (rand incl. VAT),
 * `charged_weight` and `service_level` {code, name, group_code}; outlying addresses get only the
 * "Regional" services (ECOR, PRIR: the group code plus R); an address it can't place comes back
 * with no rates and the message "could not geocode delivery address". The other replies are
 * parsed strictly: a shape we got wrong fails the booking with a clear message instead of
 * recording rubbish.
 */
import type { Parcel, ShipmentStatus } from "@alert/core/courier";
import { z } from "zod";
import { CourierError, type CourierAddress, type CourierProvider, type TrackingEvent } from "./provider";

const DEFAULT_BASE = "https://api.portal.thecourierguy.co.za/";
// The only hosts a key is ever sent to.
const HOSTS = new Set(["api.portal.thecourierguy.co.za", "api.shiplogic.com"]);

function config() {
  const key = process.env.SHIPLOGIC_API_KEY;
  if (!key) throw new CourierError("The courier isn't set up yet (no API key).");
  const base = new URL(process.env.SHIPLOGIC_BASE_URL || DEFAULT_BASE);
  if (base.protocol !== "https:" || !HOSTS.has(base.host)) throw new Error("SHIPLOGIC_BASE_URL must be The Courier Guy's or ShipLogic's API");
  return { key, base: `${base.origin}/` };
}

/**
 * One call: by default a 15 s timeout and two retries on 429 and 5xx (1 s, then 2 s). A shopper
 * waiting on a quote gets one quick try instead (opts).
 */
async function call(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts: { attempts?: number; timeoutMs?: number } = {},
): Promise<Response> {
  const { key, base } = config();
  const retries = (opts.attempts ?? 3) - 1;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(new URL(path, base), {
        method,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json, application/pdf" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
        cache: "no-store",
      });
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      throw new CourierError("The courier didn't answer. Try again in a minute.");
    }
    if ((response.status === 429 || response.status >= 500) && attempt < retries) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!response.ok) {
      // The courier's own words can include our customer's details; log the status only.
      console.error(`ShipLogic ${method} ${path.split("?")[0]} answered ${response.status}`);
      throw new CourierError(
        response.status === 401 || response.status === 403
          ? "The courier refused our API key."
          : response.status === 422 || response.status === 400
            ? "The courier couldn't accept these details. Check the delivery address."
            : "The courier couldn't do that right now. Try again in a minute.",
      );
    }
    return response;
  }
}

async function json<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error(`ShipLogic ${what}: unexpected reply shape`, parsed.error.issues.slice(0, 3));
    throw new CourierError("The courier's answer wasn't what we expected. Nothing was recorded.");
  }
  return parsed.data;
}

const address = (a: CourierAddress) => ({
  type: "residential",
  company: a.company ?? "",
  street_address: a.street,
  local_area: a.suburb,
  city: a.city,
  zone: a.province,
  country: "ZA",
  code: a.postalCode,
});
const contact = (a: CourierAddress) => ({ name: a.name, mobile_number: a.phone ?? "" });
const parcels = (list: readonly Parcel[]) =>
  list.map((p) => ({
    submitted_length_cm: p.lengthCm,
    submitted_width_cm: p.widthCm,
    submitted_height_cm: p.heightCm,
    submitted_weight_kg: p.weightKg,
    submitted_description: p.description,
    item_count: p.itemCount,
  }));

// Fields with falsy values may be left out of replies (their docs), so most are optional.
const rateSchema = z.object({
  rate: z.number().optional(),
  charged_weight: z.number().optional(),
  service_level: z.object({
    code: z.string().min(1),
    name: z.string().optional(),
    group_code: z.string().optional(),
    description: z.string().optional(),
  }),
});
type Rate = z.infer<typeof rateSchema>;
const ratesSchema = z.object({ message: z.string().optional(), rates: z.array(rateSchema).optional().default([]) });

const serviceName = (r: Rate) => `${r.service_level.name ?? ""} ${r.service_level.code}`.toLowerCase();

/**
 * The service a box goes on: the cheapest that suits a box, never a Flyer (flat courier bags), and
 * same-day or express only if nothing else is offered. `forced` (SHIPLOGIC_SERVICE_LEVEL, if the
 * store chooses one: C5) narrows it to that service.
 */
function pickRate(rates: readonly Rate[], forced?: string): Rate | null {
  const boxes = rates.filter((r) => !serviceName(r).includes("flyer"));
  const unhurried = boxes.filter((r) => !/same day|express/.test(serviceName(r)));
  const pool = forced ? rates.filter((r) => r.service_level.code === forced) : unhurried.length > 0 ? unhurried : boxes;
  return [...pool].sort((a, b) => (a.rate ?? Infinity) - (b.rate ?? Infinity))[0] ?? null;
}

/** The courier's outlying-area services: "Economy Regional" (ECOR), "Priority Regional" (PRIR). */
const isRegional = (r: Rate) =>
  /\bregional\b/i.test(r.service_level.name ?? "") || (r.service_level.group_code !== undefined && r.service_level.code === `${r.service_level.group_code}R`);
const centsOf = (r: Rate) => (r.rate !== undefined && Number.isFinite(r.rate) && r.rate >= 0 ? Math.round(r.rate * 100) : null);
const serviceOf = (r: Rate) => r.service_level.name ?? r.service_level.description ?? r.service_level.code;
const rateBody = (from: CourierAddress, to: CourierAddress, list: readonly Parcel[]) => {
  const accountId = Number(process.env.SHIPLOGIC_ACCOUNT_ID);
  return {
    collection_address: address(from),
    delivery_address: address(to),
    parcels: parcels(list),
    ...(Number.isInteger(accountId) && accountId > 0 ? { account_id: accountId } : {}),
  };
};
const ratesRequest = (common: ReturnType<typeof rateBody>) => ({ ...common, declared_value: 0, opt_in_rates: [], opt_in_time_based_rates: [] });
const bookedSchema = z.object({
  id: z.union([z.number(), z.string()]),
  short_tracking_reference: z.string().min(1).optional(),
  custom_tracking_reference: z.string().min(1).optional(),
});
const trackedShipmentSchema = z.object({
  status: z.string(),
  shipment_estimated_delivery_from: z.string().nullish(),
  shipment_estimated_delivery_to: z.string().nullish(),
  collection_hub: z.string().nullish(),
  delivery_hub: z.string().nullish(),
  tracking_events: z
    .array(
      z.object({
        date: z.string(),
        status: z.string(),
        message: z.string().optional(),
        location: z.string().optional(),
        // 0 (or left out): the whole shipment; above 0: one parcel of it.
        parcel_id: z.number().optional(),
      }),
    )
    .optional()
    .default([]),
});
const trackingSchema = z.union([z.object({ shipments: z.array(trackedShipmentSchema).min(1) }), trackedShipmentSchema]);

// Before the driver has the parcel: still booked, but the shopper sees each step, as on the courier's own page.
const BEFORE_COLLECTION = new Set(["submitted", "collection-assigned", "collection-accepted", "collection-unassigned", "collection-rejected"]);
const IN_TRANSIT = new Set([
  "at-hub", "manifested", "ready-for-dispatch", "in-transit", "at-destination-hub", "inbound-customs-and-vat",
  "delivery-scheduled", "delivery-assigned", "delivery-unassigned", "delivery-rejected", "on-hold-internal", "outsourced",
]);
// Problems staff must look at. The parcel keeps its last good status; the shipment is flagged.
const PROBLEM = new Set([
  "collection-exception", "collection-failed-attempt", "on-hold", "damaged", "under-query", "delivery-exception",
  "delivery-failed-attempt", "returned-to-hub", "return-to-hub", "collect-and-return-to-hub", "returned-to-sender", "undeliverable",
]);

/**
 * What each of their statuses means, in the shopper's words. Their tracking events come with an
 * empty message (sandbox, 2026-12-17), so the words are ours; their own message wins when there is one.
 */
const STATUS_TEXT: Record<string, string> = {
  submitted: "The courier has the booking",
  "collection-assigned": "A driver is assigned to collect it",
  "collection-accepted": "The driver accepted the collection",
  "collection-unassigned": "Waiting for a driver to collect it",
  "collection-rejected": "Waiting for another driver to collect it",
  collected: "Collected from the store",
  "at-hub": "At the courier's hub",
  manifested: "At the courier's hub, ready to move",
  "ready-for-dispatch": "Ready to leave the hub",
  "in-transit": "On its way",
  "at-destination-hub": "At the courier's hub near you",
  "delivery-scheduled": "Delivery is scheduled",
  "delivery-assigned": "A driver is assigned to deliver it",
  "out-for-delivery": "Out for delivery",
  delivered: "Delivered",
  "collected-from-locker": "Collected from the locker",
  "collected-from-counter": "Collected from the counter",
  "delivery-failed-attempt": "The driver couldn't deliver it this time",
  "collection-failed-attempt": "The driver couldn't collect it this time",
  "collection-exception": "There was a problem collecting it",
  "inbound-customs-and-vat": "Held at customs",
  "delivery-unassigned": "Waiting for a driver to deliver it",
  "delivery-rejected": "Waiting for another driver to deliver it",
  "on-hold-internal": "At the courier's hub",
  outsourced: "Handed to a partner courier",
  "on-hold": "On hold with the courier",
  damaged: "The courier reported damage",
  "under-query": "The courier is looking into it",
  "delivery-exception": "There was a problem delivering it",
  "return-to-hub": "Going back to the courier's hub",
  "collect-and-return-to-hub": "Going back to the courier's hub",
  "returned-to-hub": "Back at the courier's hub",
  "returned-to-sender": "Sent back to the store",
  undeliverable: "The courier can't deliver it",
  cancelled: "The courier booking was cancelled",
};
const eventText = (status: string, message?: string) =>
  message?.trim() || STATUS_TEXT[status.toLowerCase().replace(/_/g, "-")] || "Update from the courier";

/** The Courier Guy's status (their docs' list) → ours. Anything else (unknown scans) is left out. */
function ourStatus(theirs: string): ShipmentStatus | null {
  const s = theirs.toLowerCase().replace(/_/g, "-");
  if (BEFORE_COLLECTION.has(s)) return "booked";
  if (s === "collected") return "collected";
  if (IN_TRANSIT.has(s)) return "in_transit";
  if (s === "out-for-delivery") return "out_for_delivery";
  if (["delivered", "collected-from-locker", "collected-from-counter"].includes(s)) return "delivered";
  if (s === "cancelled") return "cancelled";
  if (PROBLEM.has(s)) return "failed";
  return null;
}

export const shiplogicCourier: CourierProvider = {
  id: "shiplogic",
  async book(request) {
    const common = rateBody(request.from, request.to, request.parcels);
    // What the shopper paid was settled at checkout by our own rule; this is the store's cost.
    const rates = await json(await call("POST", "rates", ratesRequest(common)), ratesSchema, "rates");
    if (rates.rates.length === 0) {
      throw new CourierError(/geocode/i.test(rates.message ?? "") ? "The courier couldn't find the delivery address. Check it with the customer." : "The courier offered no service for this address.");
    }
    const chosen = process.env.SHIPLOGIC_SERVICE_LEVEL;
    const cheapest = pickRate(rates.rates, chosen);
    if (!cheapest) throw new CourierError(chosen ? `The courier doesn't offer ${chosen} for this parcel.` : "The courier offered no service for a box this size.");
    const booked = await json(
      await call("POST", "shipments", {
        ...common,
        collection_contact: contact(request.from),
        delivery_contact: contact(request.to),
        service_level_code: cheapest.service_level.code,
        customer_reference: request.reference,
        declared_value: 0,
        // The courier texts the customer about the delivery itself (the driver on the way): kept on.
        mute_notifications: false,
      }),
      bookedSchema,
      "shipments",
    );
    const trackingRef = booked.short_tracking_reference ?? booked.custom_tracking_reference;
    if (!trackingRef) throw new CourierError("The courier booked it but sent no tracking number. Check their portal.");
    return {
      providerRef: String(booked.id),
      trackingRef,
      service: serviceOf(cheapest),
      costCents: centsOf(cheapest),
      chargedKg: cheapest.charged_weight ?? null,
    };
  },
  async quote(request) {
    // A shopper is waiting: one try, 8 seconds. No answer means no outlying-area surcharge.
    const reply = await json(
      await call("POST", "rates", ratesRequest(rateBody(request.from, request.to, request.parcels)), { attempts: 1, timeoutMs: 8_000 }),
      ratesSchema,
      "rates",
    );
    if (reply.rates.length === 0) {
      if (/geocode/i.test(reply.message ?? "")) return { reach: "not-found", cents: null, service: null, chargedKg: null };
      throw new CourierError("The courier offered no service for this address.");
    }
    // Where it reaches comes from the service it would naturally use; the price from the one the
    // store books, if it has chosen one.
    const natural = pickRate(reply.rates);
    if (!natural) throw new CourierError("The courier offered no service for a box this size.");
    const forced = process.env.SHIPLOGIC_SERVICE_LEVEL;
    const booked = (forced ? pickRate(reply.rates, forced) : null) ?? natural;
    return {
      reach: isRegional(natural) ? "regional" : "standard",
      cents: centsOf(booked),
      service: serviceOf(booked),
      chargedKg: booked.charged_weight ?? null,
    };
  },
  async track({ trackingRef }) {
    const reply = await json(await call("GET", `tracking/shipments?tracking_reference=${encodeURIComponent(trackingRef)}`), trackingSchema, "tracking");
    const shipment = "shipments" in reply ? reply.shipments[0]! : reply;
    // Shipment-level events only; per-parcel events repeat them.
    const events: TrackingEvent[] = shipment.tracking_events.filter((e) => !e.parcel_id).flatMap((e) => {
      const status = ourStatus(e.status);
      const at = new Date(e.date);
      if (!status || Number.isNaN(at.getTime())) return [];
      return [{ at: at.toISOString(), status, description: eventText(e.status, e.message).slice(0, 200), ...(e.location ? { location: e.location.slice(0, 100) } : {}) }];
    });
    const time = (s: string | null | undefined) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : undefined);
    const etaFrom = time(shipment.shipment_estimated_delivery_from);
    const etaTo = time(shipment.shipment_estimated_delivery_to);
    return {
      status: ourStatus(shipment.status) ?? events.at(-1)?.status ?? "booked",
      events,
      details: {
        ...(etaFrom ? { etaFrom } : {}),
        ...(etaTo ? { etaTo } : {}),
        ...(shipment.collection_hub ? { fromHub: shipment.collection_hub } : {}),
        ...(shipment.delivery_hub ? { toHub: shipment.delivery_hub } : {}),
      },
    };
  },
  async label({ providerRef }) {
    // A signed link to the PDF, valid for a week (their docs). Only followed over https.
    const response = await call("GET", `shipments/label?id=${encodeURIComponent(providerRef)}`);
    const link = z.string().url().startsWith("https://");
    const { url } = await json(response, z.union([z.object({ url: link }), link.transform((url) => ({ url }))]), "label");
    const pdf = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!pdf.ok) throw new CourierError("The courier's waybill couldn't be downloaded. Try again.");
    return new Uint8Array(await pdf.arrayBuffer());
  },
};
