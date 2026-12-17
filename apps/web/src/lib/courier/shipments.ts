/**
 * SERVER ONLY. Booking a packed order with the courier, and keeping its tracking up to date.
 *
 * Booking is two-step so a parcel is never booked twice: shipment_begin (as the staff member, who
 * must be an MFA-verified order handler) claims the order's one live shipment; only then do we call
 * the courier, and the server records its answer (shipment_booked / shipment_failed), with what the
 * courier charges for it. The boxes are the ones packing weighed and measured. Tracking is always
 * re-read from the courier; webhooks only nudge a re-read.
 */
import { buildParcels, type Parcel, type ShipmentStatus } from "@alert/core/courier";
import { shipmentBeginSchema } from "@alert/db/shipment";
import type { Database } from "@alert/db/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceDb } from "../supabase-service";
import { activeCourier, courierFor, CourierError } from "./index";
import type { CourierAddress } from "./provider";

export type BookResult = { ok: true; trackingRef: string } | { ok: false; error: string };

export async function bookShipment(staff: SupabaseClient<Database>, orderId: string): Promise<BookResult> {
  const courier = (() => {
    try {
      return activeCourier();
    } catch (e) {
      return e instanceof CourierError ? e : new CourierError("No courier is set up yet.");
    }
  })();
  if (courier instanceof CourierError) return { ok: false, error: courier.message };

  const begun = await staff.rpc("shipment_begin", { p_order: orderId });
  if (begun.error) {
    const known = ["PT403", "PT404", "PT409", "PT422"].includes(begun.error.code ?? "");
    return { ok: false, error: known ? `${begun.error.message}.` : "Couldn't start the booking. Try again." };
  }
  const parsed = shipmentBeginSchema.safeParse(begun.data);
  const db = serviceDb();
  if (!parsed.success) {
    const id = (begun.data as { shipmentId?: string } | null)?.shipmentId;
    if (id) await db.rpc("shipment_failed", { p_shipment: id, p_problem: "The order's details couldn't be read." });
    return { ok: false, error: "This order's address or contact couldn't be read. Check them, then try again." };
  }
  const { shipmentId, order, from, lines, parcels: boxes } = parsed.data;
  if (!from.street || !from.city || !from.postalCode || !from.phone) {
    await db.rpc("shipment_failed", { p_shipment: shipmentId, p_problem: "The sending store has no full address or phone." });
    return { ok: false, error: `${from.name} needs a street, city, postal code and phone number before couriers can collect there.` };
  }

  // The boxes as packed and weighed. Orders packed before boxes were weighed fall back to the
  // parcel rule's estimate.
  const parcels: Parcel[] =
    boxes.length > 0
      ? boxes.map((b, i) => ({
          lengthCm: b.lengthCm,
          widthCm: b.widthCm,
          heightCm: b.heightCm,
          weightKg: b.weightGrams / 1000,
          description: boxes.length === 1 ? "Stationery" : `Stationery, box ${i + 1} of ${boxes.length}`,
          itemCount: 1,
          estimated: false,
        }))
      : buildParcels(lines);
  const sender: CourierAddress = {
    name: from.name,
    company: "Alert Stationers",
    phone: from.phone,
    street: from.street,
    suburb: from.suburb ?? "",
    city: from.city,
    province: from.province,
    postalCode: from.postalCode,
  };
  const receiver: CourierAddress = {
    name: order.contact.name,
    phone: order.contact.phone,
    street: order.address.street,
    suburb: order.address.suburb,
    city: order.address.city,
    province: order.address.province,
    postalCode: order.address.postalCode,
  };
  try {
    const booked = await courier.book({ reference: order.number, from: sender, to: receiver, parcels, declaredValueCents: order.subtotalCents });
    const saved = await db.rpc("shipment_booked", {
      p_shipment: shipmentId,
      p_provider: courier.id,
      p_provider_ref: booked.providerRef,
      p_tracking_ref: booked.trackingRef,
      p_service: booked.service,
      p_parcels: parcels as unknown as Database["public"]["Functions"]["shipment_booked"]["Args"]["p_parcels"],
      ...(booked.costCents !== null ? { p_cost_cents: booked.costCents } : {}),
      ...(booked.chargedKg !== null ? { p_charged_kg: booked.chargedKg } : {}),
    });
    if (saved.error) {
      // Booked at the courier but not recorded here: say exactly that, so nobody books it again.
      console.error(`Shipment ${shipmentId} booked (${courier.id}) but not recorded: ${saved.error.code}`);
      return { ok: false, error: `The courier booked it (tracking ${booked.trackingRef}) but we couldn't save that. Don't book again; tell the owner.` };
    }
    return { ok: true, trackingRef: booked.trackingRef };
  } catch (e) {
    const message = e instanceof CourierError ? e.message : "The courier couldn't be reached. Try again.";
    if (!(e instanceof CourierError)) console.error(`Booking ${order.number} failed`, e instanceof Error ? e.message : e);
    await db.rpc("shipment_failed", { p_shipment: shipmentId, p_problem: message });
    return { ok: false, error: message };
  }
}

type LiveShipment = { id: string; provider: string | null; provider_ref: string | null; tracking_ref: string | null };

/** Re-read one shipment from its courier and record what changed. */
export async function refreshShipment(s: LiveShipment): Promise<{ ok: true; status: ShipmentStatus } | { ok: false; error: string }> {
  if (!s.provider_ref || !s.tracking_ref) return { ok: false, error: "This shipment isn't booked yet." };
  try {
    const courier = courierFor(s.provider);
    const tracking = await courier.track({ providerRef: s.provider_ref, trackingRef: s.tracking_ref });
    const { data, error } = await serviceDb().rpc("shipment_track", {
      p_shipment: s.id,
      p_status: tracking.status,
      p_events: tracking.events as unknown as Database["public"]["Functions"]["shipment_track"]["Args"]["p_events"],
      p_details: tracking.details,
    });
    if (error) return { ok: false, error: "Couldn't save the courier's update." };
    return { ok: true, status: (data as { status: ShipmentStatus }).status };
  } catch (e) {
    return { ok: false, error: e instanceof CourierError ? e.message : "The courier couldn't be reached." };
  }
}

const LIVE = ["booked", "collected", "in_transit", "out_for_delivery"] as const;
const SHIPMENT_COLUMNS = "id, provider, provider_ref, tracking_ref";

/**
 * Is it our turn to ask the courier about this parcel? One caller per `seconds` gets a yes, so a
 * page full of watchers (or a burst of webhooks) makes one call.
 */
async function claimAsk(shipmentId: string, seconds: number): Promise<boolean> {
  const { data, error } = await serviceDb().rpc("shipment_claim_ask", { p_shipment: shipmentId, p_seconds: seconds });
  return !error && data === true;
}

/** A shopper watching their parcel asks at most this often, between them all. */
const WATCH_SECONDS = 120;

/**
 * A shopper is looking at this order's parcel: ask the courier for them, if nobody has lately.
 * `orderDbId` must already be checked as theirs. What's new reaches the page through Realtime.
 */
export async function askForWatcher(orderDbId: string): Promise<"asked" | "recent" | "nothing" | "failed"> {
  const { data } = await serviceDb().from("shipments").select(SHIPMENT_COLUMNS).eq("order_id", orderDbId).in("status", [...LIVE]).maybeSingle();
  if (!data) return "nothing";
  if (!(await claimAsk(data.id, WATCH_SECONDS))) return "recent";
  return (await refreshShipment(data)).ok ? "asked" : "failed";
}

/** The scheduled check: every live shipment not checked in the last 15 minutes, oldest first. */
export async function refreshDueShipments(limit = 25): Promise<{ checked: number; failed: number }> {
  const before = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data, error } = await serviceDb()
    .from("shipments")
    .select(SHIPMENT_COLUMNS)
    .in("status", [...LIVE])
    .or(`checked_at.is.null,checked_at.lt.${before}`)
    .order("checked_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  if (error) throw new Error(`Shipments unavailable: ${error.message}`);
  let failed = 0;
  for (const s of data ?? []) if (!(await refreshShipment(s)).ok) failed++;
  return { checked: data?.length ?? 0, failed };
}

/** A courier's webhook names a tracking number: re-read that shipment, at most once a minute. */
export async function nudgeShipment(trackingRef: string): Promise<void> {
  const { data } = await serviceDb().from("shipments").select(SHIPMENT_COLUMNS).eq("tracking_ref", trackingRef).in("status", [...LIVE]).maybeSingle();
  if (data && (await claimAsk(data.id, 60))) await refreshShipment(data);
}

/** The waybill for a booked shipment, as the staff member asking can see it (RLS decides). */
export async function shipmentLabel(staff: SupabaseClient<Database>, shipmentId: string): Promise<Uint8Array | null> {
  const { data: s } = await staff
    .from("shipments")
    .select("id, provider, provider_ref, tracking_ref, parcels, orders(number, contact, address), locations(name, street, suburb, city, province, postal_code, phone)")
    .eq("id", shipmentId)
    .maybeSingle();
  if (!s?.provider_ref || !s.tracking_ref || !s.orders || !s.locations) return null;
  const order = s.orders as { number: string; contact: { name: string; phone: string }; address: Record<string, string> | null };
  const store = s.locations;
  const a = order.address ?? {};
  return courierFor(s.provider).label(
    { providerRef: s.provider_ref, trackingRef: s.tracking_ref },
    {
      reference: order.number,
      from: {
        name: store.name,
        company: "Alert Stationers",
        phone: store.phone,
        street: store.street ?? "",
        suburb: store.suburb ?? "",
        city: store.city ?? "",
        province: store.province,
        postalCode: store.postal_code ?? "",
      },
      to: {
        name: order.contact.name,
        phone: order.contact.phone,
        street: a.street ?? "",
        suburb: a.suburb ?? "",
        city: a.city ?? "",
        province: a.province ?? "",
        postalCode: a.postalCode ?? "",
      },
      // Written by shipment_booked from buildParcels, on this server.
      parcels: (s.parcels ?? []) as unknown as Parcel[],
    },
  );
}
