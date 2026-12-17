/**
 * Picking orders from the shelf, for staff only. Everything runs as the signed-in staff member, so
 * the database decides who may pick (an order handler, verified with their authenticator app) and
 * what counts: a scan of something not in the order, or one too many, is refused there. Counts are
 * shared live with the admin's pick list.
 */
import type { ParcelLine, RecordedBox } from "@alert/core/courier";
import { pickKey, pickNeed, type ShortfallChoice } from "@alert/core/orders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { imageUrl } from "./api";
import { db, liveChannel } from "./supabase";

/** The database's own words for a refused action are written for pickers; anything else stays generic. */
const PICKER_CODES = new Set(["PT403", "PT404", "PT409", "PT422", "PT423"]);
/** A refused pick keeps the database's code (PT404 not in the order, PT409 one too many) for the screen to act on. */
export type PickerError = Error & { code?: string };
function pickerError(error: { code?: string; message: string }, fallback: string): PickerError {
  const known = Boolean(error.code && PICKER_CODES.has(error.code));
  return Object.assign(new Error(known ? error.message : fallback), known ? { code: error.code } : {});
}

/** Barcodes and SKUs are letters, digits and dashes: anything else is never looked up. */
const LOOKUP_CODE = /^[A-Za-z0-9-]{1,64}$/;

/**
 * What a scanned code is, when it isn't in the order: so the picker sees "that's the blue gel pen",
 * not just "wrong". Shopper-safe catalogue fields only. Null when the store doesn't sell it.
 */
export async function lookupCode(code: string): Promise<{ name: string; option: string | null; sku: string } | null> {
  const value = code.trim();
  if (!LOOKUP_CODE.test(value)) return null;
  const { data, error } = await db
    .from("variants")
    .select("sku, option_label, products(name)")
    .or(`barcode.eq.${value},sku.ilike.${value}`)
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const product = Array.isArray(data.products) ? data.products[0] : data.products;
  return product ? { name: product.name, option: data.option_label, sku: data.sku } : null;
}

// ─── Who may pick ──────────────────────────────────────────────────────────────────────────────

/** Is this account on the staff list? Shows the Pick entry; the database still checks every action. */
export function useIsStaff(signedIn: boolean) {
  return useQuery({
    queryKey: ["am-i-staff"],
    enabled: signedIn,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("am_i_staff");
      if (error) return false;
      return data === true;
    },
  });
}

/** Whether this session has been verified with the authenticator app (staff work needs it). */
export function useVerified(enabled: boolean) {
  return useQuery({
    queryKey: ["aal"],
    enabled,
    queryFn: async () => {
      const { data, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw new Error("We couldn't check your sign-in.");
      return { verified: data.currentLevel === "aal2", hasAuthenticator: data.nextLevel === "aal2" };
    },
  });
}

/** Checks a 6-digit code from the staff member's authenticator app, raising this session to aal2. */
export function useVerifyStaff() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      if (!/^\d{6}$/.test(code)) throw new Error("Enter the 6-digit code from your authenticator app.");
      const { data: factors, error } = await db.auth.mfa.listFactors();
      if (error) throw new Error("We couldn't check your sign-in.");
      const totp = factors.totp[0];
      if (!totp) throw new Error("Set up an authenticator app in the staff admin first.");
      const { error: verifyError } = await db.auth.mfa.challengeAndVerify({ factorId: totp.id, code });
      // Generic on purpose: never say which part was wrong.
      if (verifyError) throw new Error("That code didn't work. Wait for a fresh one and try again.");
    },
    onSuccess: () => client.invalidateQueries(),
  });
}

// ─── Orders to pack ────────────────────────────────────────────────────────────────────────────

type ShortfallEmbed = {
  id: number;
  reason?: string;
  qty: number;
  choice: string | null;
  resolved_at: string | null;
  alternative_variant_id: string | null;
  alternative_name: string | null;
  alternative_image: string | null;
  alternative: { sku: string; barcode: string | null } | null;
} | null;

type LineRow = {
  position: number;
  variant_id: string;
  sku: string;
  name: string;
  option_label: string | null;
  qty: number;
  short_qty: number;
  unit_price_cents?: number;
  variants: {
    barcode: string | null;
    image: string | null;
    swatch?: string | null;
    products: {
      image: string | null;
      brand?: string;
      description?: string;
      specs?: unknown;
      weight_grams?: number | null;
      dimensions_mm?: unknown;
      gallery?: unknown;
    } | null;
  } | null;
  order_shortfalls: ShortfallEmbed | ShortfallEmbed[];
  order_picks: { alternative: boolean; qty: number }[];
};

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const CHOICES: readonly string[] = ["alternative", "wait", "refund"];

function lineState(l: LineRow) {
  const s = one(l.order_shortfalls);
  return {
    s,
    state: {
      qty: l.qty,
      shortQty: l.short_qty,
      shortfall: s
        ? {
            qty: s.qty,
            choice: s.choice && CHOICES.includes(s.choice) ? (s.choice as ShortfallChoice) : null,
            resolved: s.resolved_at !== null,
            hasAlternative: s.alternative_variant_id !== null,
          }
        : null,
    },
  };
}

/** Who holds an order. One person at a time; the admin can still pick it, or free it. */
export interface Claim {
  staffId: string;
  name: string;
}
type ClaimRow = { staff_id: string; staff: { display_name: string } | { display_name: string }[] | null };
const CLAIM_SELECT = "order_claims(staff_id, staff(display_name))";

function toClaim(rows: ClaimRow[]): Claim | null {
  const row = rows[0];
  return row ? { staffId: row.staff_id, name: one(row.staff)?.display_name ?? "Someone" } : null;
}

/**
 * The order this person has to finish before taking another, shown before they ask. The database
 * decides (private.unfinished_order): everything in the box and only waiting isn't in the way.
 */
export const unfinished = (orders: QueueOrder[], me: string): QueueOrder | null =>
  orders.find((o) => o.claim?.staffId === me && !(o.waiting > 0 && o.picked >= o.units)) ?? null;

/** Takes an order to pick. Refused when somebody else has it, or this person has one to finish. */
export function useClaim() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await db.rpc("order_claim", { p_order: orderId });
      if (error) throw pickerError(error, "That didn't go through. Check the connection.");
    },
    onSettled: () =>
      Promise.all([client.invalidateQueries({ queryKey: ["pick-queue"] }), client.invalidateQueries({ queryKey: ["pick-order"] })]),
  });
}

export interface QueueOrder {
  id: string;
  number: string;
  placedAt: string;
  collect: boolean;
  units: number;
  picked: number;
  /** Missing items still waiting for the customer or for stock. */
  waiting: number;
  claim: Claim | null;
}

const QUEUE_SELECT =
  `${CLAIM_SELECT}, id, number, created_at, fulfilment, order_lines(position, qty, short_qty, order_shortfalls(qty, choice, resolved_at, alternative_variant_id), order_picks(alternative, qty))`;

/** Paid orders waiting to be packed, oldest first. Updates live as orders are paid and picked. */
export function usePickQueue(enabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["pick-queue"],
    enabled,
    queryFn: async (): Promise<QueueOrder[]> => {
      const { data, error } = await db
        .from("orders")
        .select(QUEUE_SELECT)
        .eq("status", "paid")
        .is("order_claims.released_at", null)
        .order("created_at", { ascending: true })
        .limit(60);
      if (error) throw pickerError(error, "We couldn't load the orders to pack.");
      type Row = { id: string; number: string; created_at: string; fulfilment: string; order_claims: ClaimRow[]; order_lines: LineRow[] };
      return (data as unknown as Row[]).map(
        (o) => {
          let units = 0;
          let picked = 0;
          let waiting = 0;
          for (const l of o.order_lines) {
            const { s, state } = lineState(l);
            if (s && s.resolved_at === null) waiting += 1;
            for (const alternative of [false, true]) {
              const need = pickNeed(state, alternative);
              units += need;
              picked += Math.min(need, l.order_picks.find((p) => p.alternative === alternative)?.qty ?? 0);
            }
          }
          const claim = toClaim(o.order_claims);
          return { id: o.id, number: o.number, placedAt: o.created_at, collect: o.fulfilment === "collect", units, picked, waiting, claim };
        },
      );
    },
  });
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => void client.invalidateQueries({ queryKey: ["pick-queue"] });
    const channel = liveChannel("pick-queue")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_picks" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_claims" }, refresh)
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [enabled, client]);
  return query;
}

// ─── One order's pick list ─────────────────────────────────────────────────────────────────────

/** Some units can't be found, or the shelf is empty (stock goes to nothing). */
export type ShortfallReason = "missing" | "out_of_stock";

export interface PickRow {
  key: string;
  position: number;
  alternative: boolean;
  name: string;
  option: string | null;
  sku: string;
  barcode: string | null;
  image: string | null;
  shelf: string | null;
  need: number;
  picked: number;
  /** Units the line is missing (reported, or short at payment). */
  missing: number;
  /** A missing-item report is still open for this line. */
  waiting: boolean;
  /** The line can still be reported missing from here. */
  canReport: boolean;
  /** Why it was reported, once it has been. */
  reason: ShortfallReason | null;
  /** What the customer chose for the missing units, once they have. */
  choice: ShortfallChoice | null;
  insteadOf: string | null;
  /** What the item is, for the picker's closer look. Shopper-safe fields only (no cost or supplier). */
  info: ItemInfo;
}

export interface ItemInfo {
  brand: string | null;
  description: string | null;
  /** Every photo, this option's own first. */
  images: string[];
  /** "#1a2b3c", for the colour chip. */
  swatch: string | null;
  specs: { label: string; value: string }[];
  weightGrams: number | null;
  dimensions: string | null;
  unitCents: number | null;
}

const NO_INFO: ItemInfo = {
  brand: null,
  description: null,
  images: [],
  swatch: null,
  specs: [],
  weightGrams: null,
  dimensions: null,
  unitCents: null,
};

function itemInfo(l: LineRow): ItemInfo {
  const product = l.variants?.products;
  const dims = (product?.dimensions_mm ?? null) as { l?: number; w?: number; h?: number } | null;
  const paths = [l.variants?.image, product?.image, ...(Array.isArray(product?.gallery) ? product.gallery : [])];
  return {
    brand: product?.brand || null,
    description: product?.description || null,
    images: [...new Set(paths.filter((p): p is string => typeof p === "string" && p.startsWith("/")))].map(imageUrl),
    swatch: l.variants?.swatch && /^#[0-9a-fA-F]{6}$/.test(l.variants.swatch) ? l.variants.swatch : null,
    specs: Array.isArray(product?.specs)
      ? (product.specs as unknown[])
          .filter((x): x is { label: string; value: string } => typeof x === "object" && x !== null && "label" in x && "value" in x)
          .map((x) => ({ label: String(x.label), value: String(x.value) }))
      : [],
    weightGrams: product?.weight_grams ?? null,
    dimensions: dims?.l && dims.w && dims.h ? `${dims.l} × ${dims.w} × ${dims.h} mm` : null,
    unitCents: l.unit_price_cents ?? null,
  };
}

export interface PickOrder {
  id: string;
  number: string;
  status: string;
  placedAt: string;
  collect: boolean;
  claim: Claim | null;
  rows: PickRow[];
  /** A courier order's boxes as weighed (none yet: they're weighed once everything is in). */
  boxes: RecordedBox[];
  /** What's in the box so far, by product, for suggesting the box to weigh. */
  goods: ParcelLine[];
}

type ParcelRow = { position: number; length_cm: number; width_cm: number; height_cm: number; weight_grams: number };

const ORDER_SELECT =
  `${CLAIM_SELECT}, id, number, status, created_at, fulfilment, order_lines(position, variant_id, sku, name, option_label, qty, short_qty, unit_price_cents, variants(barcode, image, swatch, products(image, brand, description, specs, weight_grams, dimensions_mm, gallery)), order_shortfalls(id, qty, reason, choice, resolved_at, alternative_variant_id, alternative_name, alternative_image, alternative:variants!order_shortfalls_alternative_variant_id_fkey(sku, barcode)), order_picks(alternative, qty)), order_parcels(position, length_cm, width_cm, height_cm, weight_grams)`;

export function usePickOrder(number: string, enabled: boolean) {
  const client = useQueryClient();
  const key = ["pick-order", number];
  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: async (): Promise<PickOrder | null> => {
      const { data, error } = await db
        .from("orders")
        .select(ORDER_SELECT)
        .eq("number", number)
        .is("order_claims.released_at", null)
        .maybeSingle();
      if (error) throw pickerError(error, "We couldn't load that order.");
      if (!data) return null;
      const o = data as unknown as {
        id: string;
        number: string;
        status: string;
        created_at: string;
        fulfilment: string;
        order_claims: ClaimRow[];
        order_lines: LineRow[];
        order_parcels: ParcelRow[];
      };
      // Shelf locations are stock data; a picker without stock access just gets the list unsorted.
      const { data: shelves } = await db
        .from("variant_admin")
        .select("variant_id, bin_location")
        .in(
          "variant_id",
          o.order_lines.map((l) => l.variant_id),
        );
      const shelfBy = new Map((shelves ?? []).map((s) => [s.variant_id, s.bin_location]));
      const rows: PickRow[] = [];
      const goods: ParcelLine[] = [];
      for (const l of [...o.order_lines].sort((a, b) => a.position - b.position)) {
        const { s, state } = lineState(l);
        const image = l.variants?.image ?? l.variants?.products?.image ?? null;
        const need = pickNeed(state);
        // In the box: what's been counted, the item ordered or the alternative (whose size isn't known here).
        const boxed = Math.min(need, l.order_picks.find((p) => !p.alternative)?.qty ?? 0);
        const boxedInstead = Math.min(pickNeed(state, true), l.order_picks.find((p) => p.alternative)?.qty ?? 0);
        if (boxed > 0) {
          goods.push({
            qty: boxed,
            name: l.name,
            weightGrams: l.variants?.products?.weight_grams ?? null,
            dimensionsMm: (l.variants?.products?.dimensions_mm ?? null) as ParcelLine["dimensionsMm"],
          });
        }
        if (boxedInstead > 0) goods.push({ qty: boxedInstead, name: s?.alternative_name ?? "Alternative", weightGrams: null, dimensionsMm: null });
        rows.push({
          key: pickKey(l.position, false),
          position: l.position,
          alternative: false,
          name: l.name,
          option: l.option_label,
          sku: l.sku,
          barcode: l.variants?.barcode ?? null,
          image: image?.startsWith("/") ? imageUrl(image) : null,
          shelf: shelfBy.get(l.variant_id) ?? null,
          need,
          picked: Math.min(need, l.order_picks.find((p) => !p.alternative)?.qty ?? 0),
          missing: l.qty - need,
          waiting: Boolean(s && s.resolved_at === null),
          canReport: !s,
          reason: s ? (s.reason === "out_of_stock" ? "out_of_stock" : "missing") : null,
          choice: state.shortfall?.choice ?? null,
          insteadOf: null,
          info: itemInfo(l),
        });
        const altNeed = pickNeed(state, true);
        if (altNeed > 0 && s) {
          rows.push({
            key: pickKey(l.position, true),
            position: l.position,
            alternative: true,
            name: s.alternative_name ?? "Alternative",
            option: null,
            sku: s.alternative?.sku ?? "",
            barcode: s.alternative?.barcode ?? null,
            image: s.alternative_image?.startsWith("/") ? imageUrl(s.alternative_image) : null,
            shelf: null,
            need: altNeed,
            picked: Math.min(altNeed, l.order_picks.find((p) => p.alternative)?.qty ?? 0),
            missing: 0,
            waiting: false,
            // The alternative can be missing too: the swap is undone and the customer chooses again.
            canReport: true,
            reason: null,
            choice: null,
            insteadOf: l.name,
            info: { ...NO_INFO, images: s.alternative_image?.startsWith("/") ? [imageUrl(s.alternative_image)] : [] },
          });
        }
      }
      // In shelf order, so the picker walks the aisles once.
      rows.sort((a, b) => (a.shelf && b.shelf ? a.shelf.localeCompare(b.shelf, "en", { numeric: true }) : a.shelf ? -1 : b.shelf ? 1 : 0));
      return {
        id: o.id,
        number: o.number,
        status: o.status,
        placedAt: o.created_at,
        collect: o.fulfilment === "collect",
        claim: toClaim(o.order_claims),
        rows,
        boxes: [...(o.order_parcels ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((b) => ({ lengthCm: b.length_cm, widthCm: b.width_cm, heightCm: b.height_cm, weightGrams: b.weight_grams })),
        goods,
      };
    },
  });

  // Another picker, or the admin, counting the same order shows up here as it happens.
  const orderId = query.data?.id;
  useEffect(() => {
    if (!orderId) return;
    const refresh = () => void client.invalidateQueries({ queryKey: ["pick-order", number] });
    const channel = liveChannel(`pick-${orderId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_picks", filter: `order_id=eq.${orderId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_claims", filter: `order_id=eq.${orderId}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${orderId}` }, refresh)
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [orderId, number, client]);

  /** Shows a scanned count at once; the live refresh afterwards confirms what the database holds. */
  const setLocal = (rowKey: string, picked: number) =>
    client.setQueryData<PickOrder | null>(key, (prev) =>
      prev ? { ...prev, rows: prev.rows.map((r) => (r.key === rowKey ? { ...r, picked } : r)) } : prev,
    );

  const scan = useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await db.rpc("order_pick_scan_held", { p_order: orderId ?? "", p_code: code });
      if (error) throw pickerError(error, "That didn't go through. Check the connection.");
      return data as { position: number; alternative: boolean; name: string; qty: number; need: number };
    },
    onSuccess: (r) => setLocal(pickKey(r.position, r.alternative), r.qty),
    // Freed by the admin, or packed there: show what it is now.
    onError: (e: PickerError) => {
      if (e.code === "PT423") void client.invalidateQueries({ queryKey: key });
    },
  });

  /** Reports units missing. For a chosen alternative, says how many were already in the box (they go back on the shelf). */
  const reportMissing = useMutation({
    mutationFn: async ({
      row,
      missing,
      reason,
    }: {
      row: PickRow;
      missing: number;
      reason: ShortfallReason;
    }): Promise<{ found: number }> => {
      if (row.alternative) {
        const { data, error } = await db.rpc("order_alternative_missing", {
          p_order: orderId ?? "",
          p_position: row.position,
          p_reason: reason,
        });
        if (error) throw pickerError(error, "Couldn't report it. Check the connection.");
        const found = (data as { found?: unknown } | null)?.found;
        return { found: typeof found === "number" ? found : 0 };
      }
      const { error } = await db.rpc("order_report_shortfall", {
        p_order: orderId ?? "",
        p_lines: [{ position: row.position, missing, alternative: null, reason }],
      });
      if (error) throw pickerError(error, "Couldn't report it. Check the connection.");
      return { found: 0 };
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  /**
   * Records the boxes a courier order goes in, replacing any recorded before. The database checks
   * every number again, and refuses once the courier is booked.
   */
  const saveBoxes = useMutation({
    mutationFn: async (boxes: RecordedBox[]) => {
      const { error } = await db.rpc("order_set_parcels", {
        p_order: orderId ?? "",
        p_parcels: boxes.map((b) => ({ lengthCm: b.lengthCm, widthCm: b.widthCm, heightCm: b.heightCm, weightGrams: b.weightGrams })),
      });
      if (error) {
        const e = pickerError(error, "Couldn't save the boxes. Check the connection.");
        if (!/[.!?]$/.test(e.message)) e.message += ".";
        throw e;
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  const markPacked = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("order_advance", { p_order: orderId ?? "", p_expected: "paid" });
      if (error) throw pickerError(error, "Couldn't mark it packed. Check the connection.");
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ["pick-queue"] });
    },
  });

  return { query, scan, reportMissing, saveBoxes, markPacked };
}
