"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { currentAccount } from "@/lib/account";
import { shopperDb } from "@/lib/shopper";

const input = z.object({
  shortfall: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  choice: z.enum(["alternative", "wait", "refund"]),
  alternative: z.uuid().optional(),
});

export type ShortfallResult = { ok: true } | { ok: false; error: string };

/** The database's own words for a refused choice are written for shoppers; anything else stays generic. */
const SHOPPER_CODES = new Set(["PT404", "PT409", "PT422"]);

/**
 * The shopper's answer for an item packing couldn't find. Called as them: the database checks the
 * order is theirs, the choice is still open, the alternative is one it offered and still in stock, and
 * works out any refund or wallet credit itself. The client sends only which item, which choice and
 * which alternative.
 */
export async function chooseShortfall(raw: unknown): Promise<ShortfallResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Choose one of the options." };
  if (!(await currentAccount())) return { ok: false, error: "Sign in again to choose." };

  const db = await shopperDb();
  const { shortfall, choice, alternative } = parsed.data;
  if (choice === "alternative" && !alternative) return { ok: false, error: "Choose one of the alternatives." };
  const { error } = await db.rpc("order_choose_shortfall", {
    p_shortfall: shortfall,
    p_choice: choice,
    ...(choice === "alternative" && alternative ? { p_alternative: alternative } : {}),
  });
  if (error) {
    return { ok: false, error: SHOPPER_CODES.has(error.code) ? error.message : "That didn't go through. Please try again." };
  }
  refresh();
  return { ok: true };
}
