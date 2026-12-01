"use server";

import { bagLineSchema, lineKey, MAX_LINE_QTY, type Catalogue } from "@alert/core";
import { bagSnapshotSchema, type BagNotice, type BagSnapshot } from "@alert/db/bag";
import { refresh } from "next/cache";
import { readBag } from "@/lib/bag-store";
import { getCatalogue } from "@/lib/catalogue";
import { SessionUnavailable, shopperSession, type ShopperDb } from "@/lib/shopper";

export type BagActionResult = { ok: true; count: number; message?: string } | { ok: false; error: string };

const TRY_AGAIN = "Something went wrong. Please try again.";

/** Runs one bag function as the shopper and parses what comes back. Never throws. */
async function call(run: (db: ShopperDb) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<BagSnapshot | string> {
  let db: ShopperDb;
  try {
    db = await shopperSession();
  } catch (error) {
    if (error instanceof SessionUnavailable) return "We couldn't start your bag just now. Try again in a minute.";
    throw error;
  }
  const { data, error } = await run(db);
  if (error) return error.code === "PT429" ? "You're going a little fast. Wait a moment, then try again." : TRY_AGAIN;
  const parsed = bagSnapshotSchema.safeParse(data);
  return parsed.success ? parsed.data : TRY_AGAIN;
}

const count = (bag: BagSnapshot) => bag.lines.reduce((sum, l) => sum + l.qty, 0);

/** Why a line can't exist at all, before asking the database about stock. */
function structuralProblem(catalogue: Catalogue, slug: string, option?: string): string | null {
  const product = catalogue.findProduct(slug);
  if (!product) return "That product isn't available.";
  if (product.options && !option) return "Choose an option first.";
  if (!product.options && option) return "That product has no options.";
  if (option && !product.options?.values.some((o) => o.key === option)) return "That option isn't available.";
  return null;
}

/** What the shopper should hear when the database gave them less than they asked for. */
function explain(notice: BagNotice, before: number): { ok: boolean; text: string } {
  const added = notice.qty - before;
  switch (notice.reason) {
    case "ok":
      return { ok: true, text: "" };
    case "low_stock":
      return added > 0
        ? { ok: true, text: `Only ${notice.qty} left, so that's how many are in your bag.` }
        : { ok: false, text: `You already have the last ${notice.qty}.` };
    case "out_of_stock":
      return { ok: false, text: "Sold out, sorry: someone got there first." };
    case "item_limit":
      return added > 0
        ? { ok: true, text: `You can have up to ${notice.qty} of these per order.` }
        : { ok: false, text: `${notice.qty} is the most you can have of this per order.` };
    case "bag_limit":
      return { ok: added > 0, text: "Your bag is full. Check out, or take something out to add more." };
    case "bag_full":
      return { ok: false, text: "Your bag has as many different items as it can hold." };
    case "unavailable":
      return { ok: false, text: "That item is no longer sold." };
  }
}

/**
 * Adds to the bag. The client only says what and how many; the database decides how many can
 * be held (stock, limits) and holds them for the shopper.
 */
export async function addToBag(input: unknown): Promise<BagActionResult> {
  const parsed = bagLineSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: TRY_AGAIN };
  const { slug, option, qty } = parsed.data;
  const catalogue = await getCatalogue();
  const problem = structuralProblem(catalogue, slug, option);
  if (problem) return { ok: false, error: problem };
  const variantId = catalogue.variantId(slug, option);
  if (!variantId) return { ok: false, error: "That product isn't available." };

  const bag = await call((db) => db.rpc("bag_set_line", { p_variant_id: variantId, p_qty: qty, p_mode: "add" }));
  if (typeof bag === "string") return { ok: false, error: bag };
  refresh();

  const notice = bag.notices.find((n) => n.variantId === variantId);
  if (!notice) return { ok: true, count: count(bag) };
  const { ok, text } = explain(notice, notice.requested - qty);
  return ok ? { ok: true, count: count(bag), ...(text ? { message: text } : {}) } : { ok: false, error: text };
}

/** Sets a line's quantity; 0 removes it. */
export async function updateBagLine(key: unknown, qty: unknown): Promise<BagActionResult> {
  if (typeof key !== "string" || key.length > 130 || !Number.isInteger(qty) || (qty as number) < 0 || (qty as number) > MAX_LINE_QTY) {
    return { ok: false, error: TRY_AGAIN };
  }
  const line = (await readBag()).find((l) => lineKey(l.slug, l.option) === key);
  if (!line) return { ok: false, error: "That item is no longer in your bag." };
  const variantId = (await getCatalogue()).variantId(line.slug, line.option);
  if (!variantId) return { ok: false, error: "That item is no longer sold." };

  const bag = await call((db) => db.rpc("bag_set_line", { p_variant_id: variantId, p_qty: qty as number, p_mode: "set" }));
  if (typeof bag === "string") return { ok: false, error: bag };
  refresh();
  const notice = bag.notices.find((n) => n.variantId === variantId);
  const text = notice && (qty as number) > 0 ? explain(notice, line.qty).text : "";
  return { ok: true, count: count(bag), ...(text ? { message: text } : {}) };
}

export interface RefreshResult {
  changed: boolean;
  messages: string[];
}

/**
 * Re-checks and re-holds the whole bag: on opening the bag and before checkout. Tells the shopper
 * about anything that had to shrink or go because it sold while their holds had lapsed.
 */
export async function refreshBag(): Promise<RefreshResult> {
  const bag = await call((db) => db.rpc("bag_refresh"));
  if (typeof bag === "string") return { changed: false, messages: [] };
  const catalogue = await getCatalogue();
  const names = new Map(
    catalogue.products.flatMap((p) => [
      ...(p.variantId ? [[p.variantId, p.name] as const] : []),
      ...(p.options?.values.flatMap((o) => (o.variantId ? [[o.variantId, `${p.name} (${o.label})`] as const] : [])) ?? []),
    ]),
  );
  const messages = bag.notices.map((n) => {
    const name = names.get(n.variantId) ?? "An item";
    return n.qty === 0 ? `${name} sold out while you were away, so we took it out.` : `Only ${n.qty} of ${name} left, so we've updated your bag.`;
  });
  // The holds were renewed either way, so the page shows the new expiry.
  refresh();
  return { changed: messages.length > 0, messages };
}

/** Empties the bag and releases its holds. */
export async function clearBagNow(): Promise<void> {
  await call((db) => db.rpc("bag_clear"));
}

