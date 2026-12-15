/**
 * The signed-in shopper's wallet, read as them and filtered to their own (Row Level Security lets
 * verified staff read every wallet, so it can't be the only filter). The
 * balance comes from the database (wallet_balance), the one place it is worked out.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { readWalletEntries, WALLET_ENTRY_SELECT, type WalletEntryRow } from "@alert/core/orders";
import { ownAccountId } from "./account";
import { db, liveChannel } from "./supabase";

export type { WalletEntry, WalletEntryKind } from "@alert/core/orders";

const SHOPPER_CODES = new Set(["PT403", "PT422", "PT429"]);

export function useWallet(enabled: boolean) {
  return useQuery({
    queryKey: ["wallet"],
    enabled,
    // Money is never shown from an old read: every screen that shows it reads it again.
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const me = await ownAccountId();
      if (!me) return { balanceCents: 0, entries: [] };
      const [balance, list] = await Promise.all([
        db.rpc("wallet_balance"),
        db
          .from("wallet_entries")
          .select(WALLET_ENTRY_SELECT)
          .eq("user_id", me)
          .order("at", { ascending: false })
          .order("id", { ascending: false })
          .limit(100),
      ]);
      if (balance.error || list.error) throw new Error("We couldn't load your wallet.");
      const entries = readWalletEntries((list.data ?? []) as unknown as WalletEntryRow[]);
      return { balanceCents: balance.data ?? 0, entries };
    },
  });
}

/**
 * Keeps the wallet live while the app is open: money in from a swap (even one staff chose), or out
 * from another device, shows at once. Mounted once, for the signed-in customer.
 */
export function useWalletSync(userId: string | null) {
  const client = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const channel = liveChannel(`wallet-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "wallet_entries", filter: `user_id=eq.${userId}` }, () => {
        void client.invalidateQueries({ queryKey: ["wallet"] });
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [userId, client]);
}

/**
 * Take money out: the database checks the balance and lists it as a refund back to how the orders
 * it came from were paid. There is nowhere else it can go.
 */
export function useWithdraw() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (cents: number) => {
      const { data, error } = await db.rpc("wallet_withdraw", { p_cents: cents });
      if (error) throw new Error(SHOPPER_CODES.has(error.code) ? error.message : "That didn't go through. Please try again.");
      return data ?? 0;
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["wallet"] }),
  });
}

/** "145", "145.5" or "145,50" as cents; null when it isn't an amount. Never a float. */
export function randsToCents(text: string): number | null {
  const m = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export const centsToRands = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
