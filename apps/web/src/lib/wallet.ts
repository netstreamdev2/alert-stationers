/**
 * The signed-in shopper's wallet: what's in it, and every entry that put money in or took it out.
 * Read as the shopper and filtered to their own (Row Level Security lets verified staff read every
 * wallet, so it can't be the only filter here). The balance comes from the
 * database (wallet_balance), the one place it is worked out.
 */
import { readWalletEntries, WALLET_ENTRY_SELECT, type WalletEntry, type WalletEntryRow } from "@alert/core/orders";
import { ownAccountId, shopperDb } from "./shopper";

export type { WalletEntry, WalletEntryKind } from "@alert/core/orders";

export interface Wallet {
  balanceCents: number;
  entries: WalletEntry[];
}

export async function readWallet(): Promise<Wallet> {
  const db = await shopperDb();
  const userId = await ownAccountId(db);
  if (!userId) return { balanceCents: 0, entries: [] };
  const [balance, list] = await Promise.all([
    db.rpc("wallet_balance"),
    db
      .from("wallet_entries")
      .select(WALLET_ENTRY_SELECT)
      .eq("user_id", userId)
      .order("at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
  ]);
  if (balance.error) throw new Error("Couldn't read the wallet");
  if (list.error) throw new Error("Couldn't read the wallet");
  return {
    balanceCents: balance.data ?? 0,
    entries: readWalletEntries((list.data ?? []) as unknown as WalletEntryRow[]),
  };
}

/** Just the balance, for previews. Nothing when it can't be read. */
export async function readWalletBalance(): Promise<number> {
  const db = await shopperDb();
  const { data, error } = await db.rpc("wallet_balance");
  return error ? 0 : (data ?? 0);
}
