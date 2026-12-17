/**
 * SERVER ONLY. The staff member behind an API request from the admin or the handheld app: their
 * own access token as a bearer token, verified by Supabase Auth, MFA-verified (aal2) and active
 * staff holding one of `roles` (owners hold every role). Queries made with the returned client run
 * as them, so Row Level Security and the database's own checks still apply.
 */
import type { Database } from "@alert/db/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Role = Database["public"]["Enums"]["staff_role"];

export async function staffFromRequest(request: Request, roles: Role[]): Promise<SupabaseClient<Database> | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S{20,4096})$/)?.[1];
  if (!token) return null;
  const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const {
    data: { user },
  } = await db.auth.getUser(token);
  if (!user || user.is_anonymous) return null;
  // The staff table is readable only by MFA-verified active staff, so this also checks aal2.
  const { data: me } = await db.from("staff").select("role, active").eq("user_id", user.id).maybeSingle();
  if (!me?.active || !(me.role === "owner" || roles.includes(me.role))) return null;
  return db;
}
