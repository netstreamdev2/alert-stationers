"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { OAUTH_STATE } from "@/lib/oauth-state";
import { storeOrigin } from "@/lib/origin";
import { safeNext } from "@/lib/safe-next";
import { signInProviders } from "@/lib/sign-in-providers";
import { shopperDb } from "@/lib/shopper";

/**
 * Shopper sign-in: an emailed code, no password and no MFA (optional MFA comes later, in account
 * settings). The answer never reveals whether an email has an account.
 *
 * - A guest with a new email is upgraded in place (same user id), so their bag stays theirs.
 * - A guest signing in to an existing account hands their bag across with a one-time token.
 * - A visitor with no session simply signs in (or signs up).
 *
 * Or Google (startGoogleSignIn, finished by /auth/callback): no code at all. Either way the session
 * lasts until the shopper signs out.
 */
const PENDING = "as_signin";
const emailSchema = z.email().max(120).transform((e) => e.trim().toLowerCase());
const codeSchema = z.string().regex(/^\d{6,10}$/);
const pendingSchema = z.object({
  email: z.string(),
  mode: z.enum(["upgrade", "signin"]),
  handoff: z.string().length(64).optional(),
});

export type SignInResult = { ok: true } | { ok: false; error: string };

const SEND_FAILED: SignInResult = { ok: false, error: "We couldn't send a code just now. Wait a minute, then try again." };

/** Why a code didn't go out, for the server log only: the error's code and status, never the address. */
function logSendFailure(step: string, error: { code?: string | undefined; status?: number | undefined; message: string }): void {
  console.error(`sign-in code not sent (${step}):`, error.status ?? "-", error.code ?? "-", error.message.slice(0, 120));
}

export async function startSignIn(rawEmail: unknown): Promise<SignInResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "Enter a valid email address." };
  const email = parsed.data;

  const db = await shopperDb();
  const {
    data: { user },
  } = await db.auth.getUser();

  let pending: z.infer<typeof pendingSchema>;
  if (user?.is_anonymous) {
    const { error } = await db.auth.updateUser({ email });
    if (!error) {
      pending = { email, mode: "upgrade" };
    } else if (error.code === "email_exists" || error.status === 422) {
      // That email already has an account: carry the guest bag across once they've signed in.
      const { data: token } = await db.rpc("bag_handoff_create");
      const { error: otpError } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (otpError) logSendFailure("existing account", otpError);
      if (otpError && otpError.status === 429) return SEND_FAILED;
      pending = { email, mode: "signin", ...(typeof token === "string" ? { handoff: token } : {}) };
    } else {
      logSendFailure("guest upgrade", error);
      return SEND_FAILED;
    }
  } else {
    const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) logSendFailure("sign-in", error);
    if (error && error.status === 429) return SEND_FAILED;
    pending = { email, mode: "signin" };
  }

  (await cookies()).set(PENDING, JSON.stringify(pending), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 15 * 60,
  });
  return { ok: true };
}

export async function verifySignIn(rawCode: unknown): Promise<SignInResult> {
  const code = codeSchema.safeParse(typeof rawCode === "string" ? rawCode.trim() : rawCode);
  if (!code.success) return { ok: false, error: "Enter the code from the email." };
  const store = await cookies();
  let pending: z.infer<typeof pendingSchema>;
  try {
    pending = pendingSchema.parse(JSON.parse(store.get(PENDING)?.value ?? ""));
  } catch {
    return { ok: false, error: "That code has expired. Ask for a new one." };
  }

  const db = await shopperDb();
  const { error } = await db.auth.verifyOtp({
    email: pending.email,
    token: code.data,
    type: pending.mode === "upgrade" ? "email_change" : "email",
  });
  if (error) return { ok: false, error: "That code didn't work. Check it, or ask for a new one." };

  if (pending.handoff) await db.rpc("bag_handoff_claim", { p_token: pending.handoff });
  const {
    data: { user },
  } = await db.auth.getUser();
  if (user) await db.from("profiles").upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });

  store.delete(PENDING);
  refresh();
  return { ok: true };
}

export async function signOut(): Promise<void> {
  const db = await shopperDb();
  await db.auth.signOut();
  refresh();
}

/**
 * Signs the shopper out on every device: the website, the app and any other browser. Supabase
 * revokes every refresh token for the account, so other sessions end within the hour at the latest
 * (when their short-lived access token runs out) and can't renew.
 */
export async function signOutEverywhere(): Promise<SignInResult> {
  const db = await shopperDb();
  const { error } = await db.auth.signOut({ scope: "global" });
  if (error) return { ok: false, error: "We couldn't sign out your other devices. Please try again." };
  refresh();
  return { ok: true };
}

/**
 * Sends the shopper to Google. Supabase's PKCE flow keeps the verifier in an httpOnly cookie, so
 * only this browser can finish the sign-in. A guest's bag is handed across once they're back.
 */
export async function startGoogleSignIn(rawNext: unknown): Promise<SignInResult> {
  const next = safeNext(rawNext);
  if (!signInProviders().google) return { ok: false, error: "Google sign-in is coming soon. Use your email for now." };
  const db = await shopperDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  const handoff = user?.is_anonymous ? (await db.rpc("bag_handoff_create")).data : null;

  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await storeOrigin()}/auth/callback`, skipBrowserRedirect: true },
  });
  if (error || !data.url || !data.url.startsWith("https://")) {
    if (error) logSendFailure("google", error);
    return { ok: false, error: "Google sign-in isn't available just now. Use your email instead." };
  }

  (await cookies()).set(OAUTH_STATE, JSON.stringify({ next, ...(typeof handoff === "string" ? { handoff } : {}) }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 10 * 60,
  });
  redirect(data.url);
}
