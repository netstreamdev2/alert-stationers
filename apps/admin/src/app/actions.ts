"use server";

import { redirect } from "next/navigation";
import { staffDb } from "@/lib/supabase/server";

export async function signOut() {
  const db = await staffDb();
  await db.auth.signOut();
  redirect("/sign-in");
}
