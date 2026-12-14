import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { shopperDb } from "@/lib/shopper";

/**
 * GET /auth/confirm?token_hash=…&type=magiclink&next=/…: signs in from a one-time email link
 * (Supabase's standard server-side pattern). The token is single-use and short-lived, and only
 * Supabase can issue one. A guest's bag is handed across, exactly as with an emailed code.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const failed = `/sign-in?next=${encodeURIComponent(next)}`;
  if (!tokenHash || !/^[A-Za-z0-9_-]{16,256}$/.test(tokenHash) || (type !== "magiclink" && type !== "email")) redirect(failed);

  const db = await shopperDb();
  const {
    data: { user: before },
  } = await db.auth.getUser();
  const handoff = before?.is_anonymous ? (await db.rpc("bag_handoff_create")).data : null;

  const { error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    console.error("email link sign-in not completed:", error.status ?? "-", error.code ?? "-");
    redirect(failed);
  }

  if (typeof handoff === "string") await db.rpc("bag_handoff_claim", { p_token: handoff });
  const {
    data: { user },
  } = await db.auth.getUser();
  if (user) await db.from("profiles").upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });
  redirect(next);
}
