import type { Database } from "@alert/db/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * SERVER ONLY. A client with the secret key: it bypasses Row Level Security. Used for exactly one
 * thing, reading the draft a signed preview token names. Never import from a client component
 * (the key isn't a NEXT_PUBLIC_ variable, so it can't be bundled, and this throws in a browser).
 */
export function serviceDb(): SupabaseClient<Database> {
  if (typeof window !== "undefined") throw new Error("serviceDb is server-only");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase service credentials are not set");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
