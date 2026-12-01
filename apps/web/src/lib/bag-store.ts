/**
 * The shopper's bag, from the database. Lines hold stock for 30 minutes (bag_set_line /
 * bag_refresh); this module only reads. Prices and totals are never stored: the server works
 * them out from the catalogue on every read (Catalogue.priceBag).
 */
import type { BagLine } from "@alert/core";
import { bagSnapshotSchema, type BagSnapshot } from "@alert/db/bag";
import { hasSession, shopperDb } from "./shopper";

export interface BagState {
  lines: BagLine[];
  /** When the bag's holds run out, or null if nothing is held. */
  holdsExpireAt: string | null;
  /** False when some lines' holds have lapsed and need re-checking (bag_refresh). */
  allHeld: boolean;
}

const EMPTY: BagState = { lines: [], holdsExpireAt: null, allHeld: true };

/** Turns the database's bag into the lines pricing works on. */
export function fromSnapshot(snapshot: BagSnapshot): BagState {
  return {
    lines: snapshot.lines.map((l) => ({ slug: l.productSlug, ...(l.option ? { option: l.option } : {}), qty: l.qty })),
    holdsExpireAt: snapshot.holdsExpireAt,
    allHeld: snapshot.lines.every((l) => l.held),
  };
}

export async function readBagState(): Promise<BagState> {
  const db = await shopperDb();
  if (!(await hasSession(db))) return EMPTY;
  const { data, error } = await db.rpc("bag_get");
  if (error) {
    console.error("Couldn't read the bag:", error.code, error.message);
    return EMPTY;
  }
  const parsed = bagSnapshotSchema.safeParse(data);
  if (!parsed.success) {
    console.error("The bag didn't match its schema.");
    return EMPTY;
  }
  return fromSnapshot(parsed.data);
}

export async function readBag(): Promise<BagLine[]> {
  return (await readBagState()).lines;
}
