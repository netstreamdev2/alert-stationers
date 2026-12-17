#!/usr/bin/env node
/**
 * Plays the courier's driver in development: the sandbox books a parcel but never moves it.
 *
 *   pnpm courier:pretend AS-100138             the next step
 *   pnpm courier:pretend AS-100138 delivered   straight to that step (it can't go back)
 *
 * Steps: collected, hub, transit, near, out, delivered. And held: the driver couldn't deliver.
 *
 * It saves the update the way a real one is saved (shipment_track), so the order, the alerts, the
 * tracking pages and the app all react as they would. It runs only from a developer's machine with
 * the store's own service key, and only while that store books through the sandbox.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const WEB = new URL("../apps/web/", import.meta.url);
const env = Object.fromEntries(
  readFileSync(new URL(".env.local", WEB), "utf8")
    .split(/\r?\n/)
    .map((line) => /^([A-Z_]+)=["']?(.*?)["']?$/.exec(line))
    .filter(Boolean)
    .map(([, key, value]) => [key, value]),
);

/** The same words the courier's own codes get (apps/web/src/lib/courier/shiplogic.ts). */
const STEPS = [
  { name: "collected", status: "collected", text: "Collected from the store", at: "from_hub" },
  { name: "hub", status: "in_transit", text: "At the courier's hub", at: "from_hub" },
  { name: "transit", status: "in_transit", text: "On its way", at: "from_hub" },
  { name: "near", status: "in_transit", text: "At the courier's hub near you", at: "to_hub" },
  { name: "out", status: "out_for_delivery", text: "Out for delivery", at: "to_hub" },
  { name: "delivered", status: "delivered", text: "Delivered", at: "to_hub" },
];
const HELD = { name: "held", status: "failed", text: "The driver couldn't deliver it this time", at: "to_hub" };

/** Says why and stops. (process.exit with a connection still open crashes Node on Windows.) */
function stop(message) {
  throw new Error(message);
}
process.on("uncaughtException", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});

const [number, wanted] = process.argv.slice(2);
if (!/^AS-\d+$/.test(number ?? "")) stop("Which order? For example: pnpm courier:pretend AS-100138");
const sandbox = env.COURIER_PROVIDER === "mock" || (env.SHIPLOGIC_BASE_URL ?? "").startsWith("https://api.shiplogic.com");
if (!sandbox) stop("This store books real couriers (SHIPLOGIC_BASE_URL isn't the sandbox), so nothing was changed.");

const { createClient } = createRequire(fileURLToPath(new URL("package.json", WEB)))("@supabase/supabase-js");
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: found, error } = await db
  .from("shipments")
  .select("id, status, from_hub, to_hub, shipment_events(description), orders!inner(number)")
  .eq("orders.number", number)
  .not("status", "in", "(booking,failed,cancelled)");
if (error) stop(error.message);
const parcel = found[0];
if (!parcel) stop(`${number} has no live courier booking. Pack it and book the courier in the admin first.`);
if (parcel.status === "delivered") stop(`${number} is already delivered.`);

const done = STEPS.findLastIndex((s) => parcel.shipment_events.some((e) => e.description === s.text));
const step = wanted ? [...STEPS, HELD].find((s) => s.name === wanted) : STEPS[done + 1];
if (!step) stop(`Steps: ${[...STEPS, HELD].map((s) => s.name).join(", ")}`);
if (step !== HELD && STEPS.indexOf(step) <= done) stop(`${number} is already past "${step.name}".`);

const { data, error: refused } = await db.rpc("shipment_track", {
  p_shipment: parcel.id,
  p_status: step.status,
  p_events: [{ at: new Date().toISOString(), status: step.status, description: step.text, location: parcel[step.at] }],
});
if (refused) stop(refused.message);
// The sandbox would still say "booked": give the pretend news two minutes before anyone asks it.
await db.rpc("shipment_claim_ask", { p_shipment: parcel.id, p_seconds: 1 });

console.log(`${number}: ${step.text}${data.orderMoved.length ? ` (order is now ${data.orderMoved.at(-1)})` : ""}`);
const next = step === HELD ? STEPS[done + 1] : STEPS[STEPS.indexOf(step) + 1];
if (next) console.log(`Next: pnpm courier:pretend ${number}   (${next.text})`);
