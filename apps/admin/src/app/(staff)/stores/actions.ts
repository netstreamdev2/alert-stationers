"use server";

import { parsePhone } from "@alert/core/stores";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 08:30.");
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const input = z
  .object({
    id: z.string().uuid().nullable(),
    name: z.string().trim().min(1, "Give the store a name.").max(80, "Keep the name under 80 characters."),
    code: z.string().regex(/^[A-Z0-9-]{2,16}$/, "The store code is 2–16 capital letters, numbers or dashes."),
    active: z.boolean(),
    collects: z.boolean(),
    street: optional(120),
    suburb: optional(80),
    city: optional(80),
    postalCode: optional(4).refine((v) => v === null || /^\d{4}$/.test(v), "The postal code is 4 digits."),
    lat: z.number().min(-35).max(-22).nullable(),
    lng: z.number().min(16).max(33).nullable(),
    phone: z.string().trim().max(30),
    collectNote: optional(400),
    readyHours: z.number().int().min(1).max(168).nullable(),
    holdDays: z.number().int().min(1).max(60).nullable(),
    collectSameHours: z.boolean(),
    hours: z
      .array(z.object({ kind: z.enum(["open", "collect"]), weekday: z.number().int().min(0).max(6), opens: time, closes: time }))
      .max(14),
  })
  .superRefine((s, ctx) => {
    for (const h of s.hours) {
      if (h.closes <= h.opens) ctx.addIssue({ code: "custom", message: "Each day must close after it opens." });
    }
    if (new Set(s.hours.map((h) => `${h.kind}:${h.weekday}`)).size !== s.hours.length) {
      ctx.addIssue({ code: "custom", message: "Each day can have one set of hours." });
    }
    if ((s.lat === null) !== (s.lng === null)) ctx.addIssue({ code: "custom", message: "Place the pin on the map." });
    if (s.phone !== "" && !parsePhone(s.phone))
      ctx.addIssue({ code: "custom", message: "Use a South African phone number, like 031 123 4567." });
    if (s.collects) {
      const missing = [
        !s.street && "the street address",
        !s.city && "the city or town",
        s.lat === null && "the pin on the map",
        !s.phone && "a phone number",
        s.readyHours === null && "how soon orders are ready",
        s.holdDays === null && "how long orders are kept",
      ].filter(Boolean);
      if (missing.length) ctx.addIssue({ code: "custom", message: `To offer collection, add ${listWords(missing as string[])}.` });
      const days = s.hours.filter((h) => h.kind === (s.collectSameHours ? "open" : "collect"));
      if (days.length === 0) ctx.addIssue({ code: "custom", message: "To offer collection, open on at least one day." });
    }
  });

function listWords(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export type SaveStoreResult = { ok: true; code: string; message: string } | { ok: false; message: string };

/** Saves a store and its hours in one go. The database checks the same rules and records who changed what. */
export async function saveStore(raw: unknown): Promise<SaveStoreResult> {
  await requireStaff([]);
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the details and try again." };
  const s = parsed.data;
  const db = await staffDb();
  const { error } = await db.rpc("location_save", {
    // The generated types don't allow null here, though the function takes it for a new store.
    p_id: s.id as string,
    p_store: {
      code: s.code,
      name: s.name,
      active: s.active,
      collects: s.collects,
      street: s.street,
      suburb: s.suburb,
      city: s.city,
      province: "KwaZulu-Natal",
      postal_code: s.postalCode,
      lat: s.lat,
      lng: s.lng,
      phone: s.phone ? parsePhone(s.phone) : null,
      collect_note: s.collectNote,
      ready_hours: s.readyHours,
      hold_days: s.holdDays,
      collect_same_hours: s.collectSameHours,
    },
    p_hours: s.hours,
  });
  if (error) {
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "Another store already uses that store code."
          : error.code === "PT403"
            ? "Only an owner can change stores."
            : error.code === "PT422"
              ? error.message
              : error.code === "23514"
                ? "Something in the details isn't allowed. Check the pin is in South Africa and the phone number is complete."
                : "Couldn't save the store. Try again.",
    };
  }
  revalidatePath("/stores", "layout");
  return { ok: true, code: s.code, message: s.collects && s.active ? "Saved. Shoppers can choose this store now." : "Saved." };
}
