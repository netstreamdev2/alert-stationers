import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import type { Account } from "./account";
import { shopperDb, type ShopperDb } from "./shopper";

/**
 * The signed-in shopper behind an API request: the app sends its access token as a bearer token,
 * the website its session cookie. Verified with Supabase Auth either way; guests are refused.
 */
export async function shopperFromRequest(request: Request): Promise<{ db: ShopperDb; account: Account } | null> {
  const header = request.headers.get("authorization");
  let db: ShopperDb;
  let token: string | undefined;
  if (header) {
    token = header.match(/^Bearer (\S{20,4096})$/)?.[1];
    if (!token) return null;
    db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  } else {
    db = await shopperDb();
  }
  const {
    data: { user },
  } = await db.auth.getUser(token);
  if (!user || user.is_anonymous || !user.email) return null;
  return { db, account: { id: user.id, email: user.email, createdAt: user.created_at } };
}
