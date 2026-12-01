import { shopperDb } from "./shopper";

export interface Account {
  id: string;
  email: string;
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
  return { id: user.id, email: user.email };
}
