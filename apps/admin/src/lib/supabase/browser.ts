"use client";

import type { Database } from "@alert/db/types";
import { createBrowserClient } from "@supabase/ssr";
import { ADMIN_AUTH_COOKIE } from "./cookie";

/** The staff member's client in the browser: sign-in and MFA only. Data changes go through server actions. */
export function browserDb() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookieOptions: { name: ADMIN_AUTH_COOKIE } },
  );
}
