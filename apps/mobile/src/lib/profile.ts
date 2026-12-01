/**
 * The signed-in shopper's profile (name, mobile, marketing consent), read and saved as them: Row
 * Level Security limits both to their own row. Guests have no profile.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "./account";
import { db } from "./supabase";

export interface Profile {
  fullName: string | null;
  phone: string | null;
  marketingConsent: boolean;
  marketingConsentAt: string | null;
}

export function useProfile() {
  const { account } = useAccount();
  return useQuery({
    queryKey: ["profile", account?.id ?? null],
    enabled: Boolean(account),
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await db
        .from("profiles")
        .select("full_name, phone, marketing_consent, marketing_consent_at")
        .eq("user_id", account!.id)
        .maybeSingle();
      if (error) throw new Error("We couldn't load your details.");
      return {
        fullName: data?.full_name ?? null,
        phone: data?.phone ?? null,
        marketingConsent: data?.marketing_consent ?? false,
        marketingConsentAt: data?.marketing_consent_at ?? null,
      };
    },
  });
}

/** "+27821234567" from "082 123 4567"; null if it isn't a South African mobile number. */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "");
  if (/^0[1-8]\d{8}$/.test(digits)) return `+27${digits.slice(1)}`;
  if (/^\+27[1-8]\d{8}$/.test(digits)) return digits;
  return null;
}

export function useSaveProfile() {
  const { account } = useAccount();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { fullName: string; phone: string; marketingConsent: boolean; consentChanged: boolean }) => {
      if (!account) throw new Error("Sign in first.");
      const name = input.fullName.trim();
      if (name && (name.length < 2 || name.length > 60)) throw new Error("Your name should be 2 to 60 characters.");
      const phone = input.phone.trim() ? normalisePhone(input.phone) : null;
      if (input.phone.trim() && !phone) throw new Error("Enter a South African mobile number, e.g. 082 123 4567.");
      const { error } = await db.from("profiles").upsert({
        user_id: account.id,
        full_name: name || null,
        phone,
        marketing_consent: input.marketingConsent,
        // POPIA: record when consent was given or withdrawn.
        ...(input.consentChanged ? { marketing_consent_at: new Date().toISOString() } : {}),
      });
      if (error) throw new Error("We couldn't save your details. Please try again.");
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ["profile"] }),
  });
}

/** What to call the shopper: their first name, else the start of their email. */
export function displayName(fullName: string | null | undefined, email: string | null | undefined): string | null {
  const first = fullName?.trim().split(/\s+/)[0];
  if (first) return first;
  return email ? (email.split("@")[0] ?? null) : null;
}
