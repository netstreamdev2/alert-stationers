"use server";

import { BOX_GRAMS, BOX_SIDE_CM, MAX_BOXES } from "@alert/core/courier";
import { revalidatePath } from "next/cache";
import type { DbOrderStatus } from "@/lib/orders";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export type StaffActionResult = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Move an order to its next step. The database checks the role, MFA and that the step is valid. */
export async function advanceOrder(orderId: unknown, expected: unknown, note: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof expected !== "string")
    return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_advance", {
    p_order: orderId,
    p_expected: expected as DbOrderStatus,
    p_note: typeof note === "string" ? note.slice(0, 300) : undefined,
  });
  if (error) {
    // A courier order can't be packed until its boxes are weighed: the database says so in words.
    if (error.code === "PT409" && error.message.startsWith("Weigh the box")) return { ok: false, error: error.message };
    return {
      ok: false,
      error: error.code === "PT409" ? "Someone else just updated this order. It's been reloaded." : "Couldn't update the order. Try again.",
    };
  }
  revalidatePath("/orders", "layout");
  return { ok: true };
}

export type BoxInput = { lengthCm: number; widthCm: number; heightCm: number; weightGrams: number };

/**
 * Records the boxes a courier order is packed in (replacing any recorded before): each one's size in
 * whole cm and its weight on the scale in grams. The database checks the role, the order's step and
 * every number again, and refuses once the courier is booked.
 */
export async function saveParcels(orderId: unknown, boxes: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId) || !Array.isArray(boxes) || boxes.length < 1 || boxes.length > MAX_BOXES)
    return { ok: false, error: "Something went wrong." };
  const whole = (v: unknown, { min, max }: { min: number; max: number }): v is number =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  const clean: BoxInput[] = [];
  for (const raw of boxes as unknown[]) {
    const b = (raw ?? {}) as Partial<Record<keyof BoxInput, unknown>>;
    if (!whole(b.lengthCm, BOX_SIDE_CM) || !whole(b.widthCm, BOX_SIDE_CM) || !whole(b.heightCm, BOX_SIDE_CM) || !whole(b.weightGrams, BOX_GRAMS))
      return { ok: false, error: "Each box needs its size in whole cm (1 to 300) and its weight (10 g to 70 kg)." };
    clean.push({ lengthCm: b.lengthCm, widthCm: b.widthCm, heightCm: b.heightCm, weightGrams: b.weightGrams });
  }
  const db = await staffDb();
  const { error } = await db.rpc("order_set_parcels", { p_order: orderId, p_parcels: clean });
  if (error) {
    const known = ["PT403", "PT404", "PT409", "PT422"].includes(error.code ?? "");
    return { ok: false, error: known ? `${error.message}.` : "Couldn't save the boxes. Try again." };
  }
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/** Cancel an order that was never paid, giving its stock back. */
export async function cancelUnpaidOrder(orderId: unknown, reason: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { ok: false, error: "Something went wrong." };
  if (typeof reason !== "string" || reason.trim().length < 3) return { ok: false, error: "Say why it's being cancelled." };
  const db = await staffDb();
  const { error } = await db.rpc("order_cancel_unpaid", { p_order: orderId, p_reason: reason.slice(0, 300) });
  if (error) return { ok: false, error: error.code === "PT409" ? "This order is no longer unpaid." : "Couldn't cancel the order." };
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/** Takes an order off whoever is picking it, so someone else can. Their counts stay. */
export async function releaseClaim(orderId: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_claim_release", { p_order: orderId });
  if (error) return { ok: false, error: "Couldn't free the order. Try again." };
  revalidatePath("/orders", "layout");
  return { ok: true };
}

// ─── Missing items found while packing ────────────────────────────────────────────────────────

export type ReportLine = { position: number; missing: number; alternative: string | null; reason: "missing" | "out_of_stock" };

/** Reports what isn't on the shelf. The database corrects stock and gives the customer 24 hours to choose. */
export async function reportShortfall(orderId: unknown, lines: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId) || !Array.isArray(lines) || lines.length > 200)
    return { ok: false, error: "Something went wrong." };
  const clean: ReportLine[] = [];
  for (const raw of lines as unknown[]) {
    const l = raw as Partial<ReportLine>;
    if (!Number.isInteger(l.position) || !Number.isInteger(l.missing) || l.missing! < 0 || l.missing! > 999)
      return { ok: false, error: "Something went wrong." };
    if (l.alternative !== null && l.alternative !== undefined && !(typeof l.alternative === "string" && UUID.test(l.alternative)))
      return { ok: false, error: "Something went wrong." };
    if (l.reason !== undefined && l.reason !== "missing" && l.reason !== "out_of_stock")
      return { ok: false, error: "Something went wrong." };
    clean.push({ position: l.position!, missing: l.missing!, alternative: l.alternative ?? null, reason: l.reason ?? "missing" });
  }
  const db = await staffDb();
  const { error } = await db.rpc("order_report_shortfall", { p_order: orderId, p_lines: clean });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "PT409"
          ? "This order changed while you were packing. It's been reloaded."
          : error.code === "PT422"
            ? error.message
            : "Couldn't report it. Try again.",
    };
  }
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/**
 * The alternative the customer chose isn't on the shelf either. The database undoes the swap (stock
 * and wallet), and the customer chooses again. Returns how many were already in the box: they go back.
 */
export async function reportAlternativeMissing(
  orderId: unknown,
  position: unknown,
  reason: unknown,
): Promise<{ ok: true; found: number } | { ok: false; error: string }> {
  await requireStaff(["order_handler"]);
  if (
    typeof orderId !== "string" ||
    !UUID.test(orderId) ||
    !Number.isInteger(position) ||
    (position as number) < 0 ||
    (reason !== "missing" && reason !== "out_of_stock")
  )
    return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { data, error } = await db.rpc("order_alternative_missing", { p_order: orderId, p_position: position as number, p_reason: reason });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "PT404" || error.code === "PT409"
          ? "This order changed while you were packing. It's been reloaded."
          : "Couldn't report it. Try again.",
    };
  }
  revalidatePath("/orders", "layout");
  const found = (data as { found?: unknown } | null)?.found;
  return { ok: true, found: typeof found === "number" ? found : 0 };
}

export type Alternative = { variantId: string; name: string; sku: string; priceCents: number; available: number; image: string | null };

/** Finds an item by SKU or barcode to offer instead, with what's free to sell. */
export async function lookupAlternative(code: unknown): Promise<{ ok: true; item: Alternative } | { ok: false; error: string }> {
  await requireStaff(["order_handler"]);
  const value = typeof code === "string" ? code.trim().toUpperCase() : "";
  if (!/^[A-Z0-9-]{3,40}$/.test(value)) return { ok: false, error: "Scan or type a SKU or barcode." };
  const db = await staffDb();
  const { data: v } = await db
    .from("variants")
    .select("id, sku, option_label, price_cents, image, active, products(name, price_cents, image, status)")
    .or(`sku.eq.${value},barcode.eq.${/^\d+$/.test(value) ? value : "0"}`)
    .limit(1)
    .maybeSingle();
  if (!v?.products || !v.active || v.products.status !== "active") return { ok: false, error: "No item on sale has that code." };
  const { data: stock } = await db.rpc("get_availability", { p_variant_ids: [v.id] });
  return {
    ok: true,
    item: {
      variantId: v.id,
      sku: v.sku,
      name: v.option_label ? `${v.products.name} · ${v.option_label}` : v.products.name,
      priceCents: v.price_cents ?? v.products.price_cents,
      available: stock?.[0]?.available ?? 0,
      image: v.image ?? v.products.image,
    },
  };
}

/** Records the customer's choice for them, say when they phone in. */
export async function chooseForCustomer(shortfallId: unknown, choice: unknown, alternative?: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (
    typeof shortfallId !== "number" ||
    !Number.isInteger(shortfallId) ||
    (choice !== "alternative" && choice !== "wait" && choice !== "refund") ||
    (choice === "alternative" && !(typeof alternative === "string" && UUID.test(alternative)))
  ) {
    return { ok: false, error: "Something went wrong." };
  }
  const db = await staffDb();
  const { error } = await db.rpc("order_choose_shortfall", {
    p_shortfall: shortfallId,
    p_choice: choice,
    ...(choice === "alternative" && typeof alternative === "string" ? { p_alternative: alternative } : {}),
  });
  if (error)
    return { ok: false, error: error.code === "PT409" || error.code === "PT422" ? error.message : "Couldn't save the choice. Try again." };
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/** A waited-for item has arrived: it goes in the box and is sold from stock. */
export async function markRestocked(shortfallId: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof shortfallId !== "number" || !Number.isInteger(shortfallId)) return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_shortfall_restocked", { p_shortfall: shortfallId });
  if (error) return { ok: false, error: error.code === "PT409" ? error.message : "Couldn't update it. Try again." };
  revalidatePath("/orders", "layout");
  return { ok: true };
}

// ─── Picking ─────────────────────────────────────────────────────────────────────────────────
// Counts live in the database, so a phone scanning the shelf and this page see the same list. The
// database refuses counts past what a line needs and anything not in the order; its words for that
// are written for pickers.
const PICK_CODES = new Set(["PT404", "PT409", "PT422"]);
const pickError = (error: { code: string; message: string }) =>
  PICK_CODES.has(error.code) ? error.message : "Couldn't save the count. Check the connection and try again.";

export async function setPick(orderId: unknown, position: unknown, alternative: unknown, qty: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (
    typeof orderId !== "string" ||
    !UUID.test(orderId) ||
    typeof position !== "number" ||
    !Number.isInteger(position) ||
    typeof alternative !== "boolean" ||
    typeof qty !== "number" ||
    !Number.isInteger(qty) ||
    qty < 0 ||
    qty > 9999
  ) {
    return { ok: false, error: "Something went wrong." };
  }
  const db = await staffDb();
  const { error } = await db.rpc("order_pick_set", { p_order: orderId, p_position: position, p_alternative: alternative, p_qty: qty });
  return error ? { ok: false, error: pickError(error) } : { ok: true };
}

export type ScanResult =
  { ok: true; position: number; alternative: boolean; name: string; qty: number; need: number } | { ok: false; error: string };

export async function scanPick(orderId: unknown, code: unknown): Promise<ScanResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId) || typeof code !== "string" || code.length > 64) {
    return { ok: false, error: "Something went wrong." };
  }
  const db = await staffDb();
  const { data, error } = await db.rpc("order_pick_scan", { p_order: orderId, p_code: code });
  if (error) return { ok: false, error: pickError(error) };
  const r = data as { position: number; alternative: boolean; name: string; qty: number; need: number };
  return { ok: true, position: r.position, alternative: r.alternative, name: r.name, qty: r.qty, need: r.need };
}

export async function resetPicks(orderId: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_pick_reset", { p_order: orderId });
  return error ? { ok: false, error: pickError(error) } : { ok: true };
}

// ─── Courier ──────────────────────────────────────────────────────────────────────────────────

/**
 * Calls the store's courier API as this staff member (their own access token): the store holds the
 * courier key, and checks their role and MFA again. The admin never talks to the courier.
 */
async function storeApi(path: string, init: { method: "POST"; body?: unknown }): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const db = await staffDb();
  const {
    data: { session },
  } = await db.auth.getSession();
  if (!session) return { ok: false, body: { error: "Sign in again." } };
  try {
    const response = await fetch(`${process.env.WEB_ORIGIN}${path}`, {
      method: init.method,
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, body };
  } catch {
    return { ok: false, body: { error: "The store didn't answer. Try again." } };
  }
}

/** Book a packed courier order. The store makes the booking and records the tracking number. */
export async function bookCourier(orderId: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !UUID.test(orderId)) return { ok: false, error: "Something went wrong." };
  const { ok, body } = await storeApi("/api/v1/staff/shipments", { method: "POST", body: { orderId } });
  revalidatePath("/orders", "layout");
  return ok ? { ok: true } : { ok: false, error: typeof body.error === "string" ? body.error : "Couldn't book the courier." };
}

/** Ask the courier where the parcel is now. */
export async function checkCourier(shipmentId: unknown): Promise<StaffActionResult> {
  await requireStaff(["order_handler"]);
  if (typeof shipmentId !== "string" || !UUID.test(shipmentId)) return { ok: false, error: "Something went wrong." };
  const { ok, body } = await storeApi(`/api/v1/staff/shipments/${shipmentId}/refresh`, { method: "POST" });
  revalidatePath("/orders", "layout");
  return ok ? { ok: true } : { ok: false, error: typeof body.error === "string" ? body.error : "Couldn't reach the courier." };
}
