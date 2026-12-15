import type { Database } from "@alert/db/types";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";

export type ShopperDb = SupabaseClient<Database>;

/**
 * The shopper's own database client, acting as them: Row Level Security and the bag functions'
 * checks apply to everything it does. The session lives in httpOnly cookies, so page scripts
 * can't read it.
 */
export async function shopperDb(): Promise<ShopperDb> {
  // Request time only, never a prerender or prefetch: reading a session checks its expiry against
  // the clock (Date.now() inside auth-js), which Cache Components forbids while prerendering.
  await connection();
  const store = await cookies();
  return createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // Server components can't set cookies; the proxy keeps sessions fresh instead.
        }
      },
    },
  });
}

/** True when this browser already has a shopper session (guest or account). */
export async function hasSession(db: ShopperDb): Promise<boolean> {
  // The database verifies the token on every call; this only decides whether to make one.
  const {
    data: { session },
  } = await db.auth.getSession();
  return session !== null;
}

export class SessionUnavailable extends Error {}

/**
 * Server actions only: the shopper's client, starting a guest session on their first bag action.
 * A guest is a Supabase anonymous user, so the bag has a real owner from the first tap and keeps
 * it when the guest creates an account.
 */
export async function shopperSession(): Promise<ShopperDb> {
  const db = await shopperDb();
  if (await hasSession(db)) return db;
  const { error } = await db.auth.signInAnonymously();
  if (error) throw new SessionUnavailable(error.message);
  return db;
}

/**
 * The signed-in account's id (verified by Supabase Auth), or null for guests and visitors. "My"
 * reads filter by it as well as relying on Row Level Security: the database lets a verified staff
 * member read every customer's orders and wallet (that's how picking works), so without the filter
 * their own account pages would list everyone's.
 */
export async function ownAccountId(db: ShopperDb): Promise<string | null> {
  const {
    data: { user },
  } = await db.auth.getUser();
  return user && !user.is_anonymous ? user.id : null;
}
