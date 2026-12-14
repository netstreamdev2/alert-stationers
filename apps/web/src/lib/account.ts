import { shopperDb } from "./shopper";

export interface Account {
  id: string;
  email: string;
  /** When the account was made (UTC ISO). */
  createdAt: string;
}

/**
 * The signed-in shopper, or null for guests and visitors. Verified with Supabase Auth (getUser),
 * never read from the cookie alone. Guests (anonymous sessions) aren't accounts.
 */
export async function currentAccount(): Promise<Account | null> {
  const db = await shopperDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user || user.is_anonymous || !user.email) return null;
  return { id: user.id, email: user.email, createdAt: user.created_at };
}

export interface ShopperProfile {
  fullName: string | null;
  /** Stored as +27…; show it with toLocalPhone. */
  phone: string | null;
  marketingConsent: boolean;
  marketingConsentAt: string | null;
}

/** The signed-in shopper's own profile row (RLS: only their own). Empty for a new account. */
export async function readProfile(account: Account): Promise<ShopperProfile> {
  const db = await shopperDb();
  const { data } = await db
    .from("profiles")
    .select("full_name, phone, marketing_consent, marketing_consent_at")
    .eq("user_id", account.id)
    .maybeSingle();
  return {
    fullName: data?.full_name ?? null,
    phone: data?.phone ?? null,
    marketingConsent: data?.marketing_consent ?? false,
    marketingConsentAt: data?.marketing_consent_at ?? null,
  };
}
