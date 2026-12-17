/**
 * SERVER ONLY. COURIER_PROVIDER picks the courier:
 * - "shiplogic": The Courier Guy (SHIPLOGIC_API_KEY, optional SHIPLOGIC_BASE_URL for the sandbox,
 *   SHIPLOGIC_ACCOUNT_ID).
 * - "mock": a pretend courier for development. Refused on Vercel production, so it can never ship
 *   as a way to mark orders delivered.
 */
import { mockCourier } from "./mock";
import { CourierError, type CourierProvider } from "./provider";
import { shiplogicCourier } from "./shiplogic";

export function courierFor(id: string | null): CourierProvider {
  if (id === "mock") {
    if (process.env.VERCEL_ENV === "production") throw new Error("The pretend courier can't run in production");
    return mockCourier;
  }
  if (id === "shiplogic") return shiplogicCourier;
  throw new CourierError("No courier is set up yet.");
}

/** The courier new bookings go to. */
export function activeCourier(): CourierProvider {
  return courierFor(process.env.COURIER_PROVIDER ?? null);
}

export { CourierError } from "./provider";
