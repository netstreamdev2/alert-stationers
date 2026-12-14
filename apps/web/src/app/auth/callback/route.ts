import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { OAUTH_STATE, oauthStateSchema } from "@/lib/oauth-state";
import { safeNext } from "@/lib/safe-next";
import { shopperDb } from "@/lib/shopper";

/**
 * GET /auth/callback: where Google sign-in lands (via Supabase). Swaps the one-time code for a
 * session; PKCE means it only works in the browser that started the sign-in. Then hands a guest's
 * bag across, makes sure the profile exists, and returns the shopper where they were.
 */
export async function GET(request: NextRequest) {
  const store = await cookies();
  let state: { next: string; handoff?: string | undefined } = { next: "/" };
  try {
    state = oauthStateSchema.parse(JSON.parse(store.get(OAUTH_STATE)?.value ?? ""));
  } catch {
    // No state: a stale or forged link. Still finish a genuine sign-in, but go home, with no bag hand-off.
  }
  store.delete(OAUTH_STATE);
  const next = safeNext(state.next);
  const back = `/sign-in?next=${encodeURIComponent(next)}&google=failed`;

  const code = request.nextUrl.searchParams.get("code");
  if (!code || code.length > 512) redirect(back);

  const db = await shopperDb();
  const { error } = await db.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Google sign-in not completed:", error.status ?? "-", error.code ?? "-");
    redirect(back);
  }

  if (state.handoff) await db.rpc("bag_handoff_claim", { p_token: state.handoff });
  const {
    data: { user },
  } = await db.auth.getUser();
  if (user) await db.from("profiles").upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });
  redirect(next);
}
