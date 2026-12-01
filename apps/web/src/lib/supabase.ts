import type { Database } from "@alert/db/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function env(name: "NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"): string {
  // Written out in full so Next inlines the public values into client bundles.
  const value =
    name === "NEXT_PUBLIC_SUPABASE_URL" ? process.env.NEXT_PUBLIC_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/**
 * A database client with the public key: it can only do what Row Level Security lets a
 * signed-out shopper do. Safe on the server and in the browser. No session is stored.
 */
export function publicDb(): SupabaseClient<Database> {
  // One client per browser tab (several would each open their own Realtime socket).
  if (typeof window !== "undefined" && browserClient) return browserClient;
  const client = createClient<Database>(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  if (typeof window !== "undefined") browserClient = client;
  return client;
}

let browserClient: SupabaseClient<Database> | undefined;
