"use server";

import { toE164Phone } from "@alert/core/orders";
import { refresh } from "next/cache";
import { z } from "zod";
import { currentAccount } from "@/lib/account";
import { shopperDb } from "@/lib/shopper";

const profileInput = z.object({
  fullName: z
    .string()
    .trim()
    .max(60, "Keep your name under 60 characters")
    .refine((v) => v === "" || v.length >= 2, "Enter your name"),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || toE164Phone(v) !== null, "Enter a South African mobile number, e.g. 082 123 4567"),
  marketingConsent: z.boolean(),
});

export type SaveProfileResult = { ok: true } | { ok: false; error: string; fields?: Partial<Record<"fullName" | "phone", string>> };

/**
 * Saves the shopper's own name, mobile and marketing choice. Written as them, so Row Level Security
 * keeps it to their own row. The server decides when marketing consent changed and dates it (POPIA),
 * so a client can't backdate or invent a consent time.
 */
export async function saveProfile(raw: unknown): Promise<SaveProfileResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in again to save your details." };

  const parsed = profileInput.safeParse(raw);
  if (!parsed.success) {
    const fields: Partial<Record<"fullName" | "phone", string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "fullName" || key === "phone") && !fields[key]) fields[key] = issue.message;
    }
    return { ok: false, error: "Please check the highlighted details.", fields };
  }
  const { fullName, phone, marketingConsent } = parsed.data;

  const db = await shopperDb();
  const { data: current } = await db.from("profiles").select("marketing_consent").eq("user_id", account.id).maybeSingle();
  const consentChanged = (current?.marketing_consent ?? false) !== marketingConsent;

  const { error } = await db.from("profiles").upsert(
    {
      user_id: account.id,
      full_name: fullName || null,
      phone: phone ? toE164Phone(phone) : null,
      marketing_consent: marketingConsent,
      ...(consentChanged ? { marketing_consent_at: new Date().toISOString() } : {}),
    },
    { onConflict: "user_id" },
  );
  if (error) return { ok: false, error: "We couldn't save your details. Please try again." };
  refresh();
  return { ok: true };
}
