"use server";

import { collectLookupSchema, type CollectLookup } from "@alert/db/collect";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export type LookupResult = { ok: true; answer: CollectLookup } | { ok: false; error: string };

/** What a scanned QR or typed code is. The database checks it and counts wrong ones. */
export async function lookupCollection(code: unknown): Promise<LookupResult> {
  await requireStaff(["order_handler"]);
  if (typeof code !== "string" || code.length > 80) return { ok: false, error: "Scan or type their code." };
  const db = await staffDb();
  const { data, error } = await db.rpc("collect_lookup", { p_code: code });
  const answer = collectLookupSchema.safeParse(data);
  if (error || !answer.success) return { ok: false, error: "Couldn't check the code. Try again." };
  return { ok: true, answer: answer.data };
}

/** Hands the box over: the order becomes collected, and the customer is told. */
export async function handOver(orderId: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireStaff(["order_handler"]);
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/.test(orderId)) return { ok: false, error: "Something went wrong." };
  const db = await staffDb();
  const { error } = await db.rpc("order_hand_over", { p_order: orderId });
  // The database's reasons are written for staff ("It isn't packed yet").
  if (error) return { ok: false, error: error.code === "PT403" || error.code === "PT409" ? `${error.message}.` : "Couldn't hand it over. Try again." };
  revalidatePath("/orders", "layout");
  revalidatePath("/collect");
  return { ok: true };
}
