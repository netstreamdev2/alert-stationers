import type { Database } from "@alert/db/types";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ADMIN_AUTH_COOKIE } from "./cookie";

/**
 * The signed-in staff member's database client, for server components and actions. It acts as
 * that person: Row Level Security and the MFA check apply to everything it does. The admin never
 * holds the secret key.
 */
export async function staffDb() {
  const store = await cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { name: ADMIN_AUTH_COOKIE },
      cookies: {
        getAll: () => store.getAll(),
        setAll: (toSet) => {
          try {
            for (const { name, value, options } of toSet) store.set(name, value, options);
          } catch {
            // Server components can't set cookies; the proxy refreshes the session instead.
          }
        },
      },
    },
  );
}
