import type { Database } from "@alert/db/types";
import { redirect } from "next/navigation";
import { staffDb } from "./supabase/server";

export type StaffRole = Database["public"]["Enums"]["staff_role"];

export interface Staff {
  userId: string;
  email: string;
  displayName: string;
  role: StaffRole;
}

/**
 * The gate for every staff page and server action: a verified session, MFA passed this session,
 * and an active staff row with one of `roles` (owners pass every check). Redirects otherwise.
 * The database enforces the same rules again, so a bug here can't open anything up.
 */
export async function requireStaff(roles: readonly StaffRole[] = []): Promise<Staff> {
  const db = await staffDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/mfa");

  const { data: staff } = await db
    .from("staff")
    .select("display_name, role, active")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!staff?.active) redirect("/not-staff");
  if (roles.length > 0 && staff.role !== "owner" && !roles.includes(staff.role)) redirect("/not-allowed");

  return { userId: user.id, email: user.email ?? "", displayName: staff.display_name, role: staff.role };
}
