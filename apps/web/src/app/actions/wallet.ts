"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { currentAccount } from "@/lib/account";
import { shopperDb } from "@/lib/shopper";

// Rands as typed: "145", "145.5", "145.50" or "145,50". Never a float: split into rands and cents.
const input = z.object({
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,6}([.,]\d{1,2})?$/),
});

export type WithdrawResult = { ok: true; balanceCents: number } | { ok: false; error: string };

const SHOPPER_CODES = new Set(["PT403", "PT422", "PT429"]);

/**
 * Take money out of the wallet. The database checks the balance, takes it from the orders the
 * credit came from, and lists each as a refund for staff to send back to how that order was paid.
 * It can't be sent anywhere else, so a stolen session can't redirect it.
 */
export async function withdrawFromWallet(raw: unknown): Promise<WithdrawResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Enter an amount in rands, like 45.50." };
  if (!(await currentAccount())) return { ok: false, error: "Sign in again to use your wallet." };

  const [rands = "0", fraction = ""] = parsed.data.amount.split(/[.,]/);
  const cents = Number(rands) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents < 1) return { ok: false, error: "Enter an amount more than R0.00." };

  const db = await shopperDb();
  const { data, error } = await db.rpc("wallet_withdraw", { p_cents: cents });
  if (error) {
    return { ok: false, error: SHOPPER_CODES.has(error.code) ? error.message : "That didn't go through. Please try again." };
  }
  refresh();
  return { ok: true, balanceCents: data ?? 0 };
}
