"use server";

import { currentAccount } from "@/lib/account";
import { shopperDb } from "@/lib/shopper";

/** Marks the shopper's alerts read once they've seen the list. The database only touches their own. */
export async function markAlertsRead(): Promise<void> {
  if (!(await currentAccount())) return;
  const db = await shopperDb();
  await db.rpc("notifications_mark_read", {});
}
