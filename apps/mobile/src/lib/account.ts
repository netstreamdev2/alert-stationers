/**
 * Shopper accounts in the app: the same rules as the website. Sign-in is an emailed code, no
 * password and no forced MFA. A guest with a new email is upgraded in place (their bag stays
 * theirs); a guest signing in to an existing account carries their bag across with a one-time
 * hand-off token. Messages never reveal whether an email has an account.
 *
 * Or Google (useGoogleSignIn): no code. Either way the session stays in the keystore until the
 * shopper signs out.
 */
import { useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { db } from "./supabase";
import { isPickerApp } from "./variant";

export interface Account {
  id: string;
  email: string;
  /** When the account was created (ISO). */
  createdAt: string;
}

export function useAccount(): { account: Account | null; ready: boolean } {
  const [state, setState] = useState<{ account: Account | null; ready: boolean }>({ account: null, ready: false });
  useEffect(() => {
    const read = (
      user: { id: string; email?: string | undefined; is_anonymous?: boolean | undefined; created_at: string } | null | undefined,
    ) =>
      setState({
        account: user && !user.is_anonymous && user.email ? { id: user.id, email: user.email, createdAt: user.created_at } : null,
        ready: true,
      });
    void db.auth.getSession().then(({ data }) => read(data.session?.user));
    const { data } = db.auth.onAuthStateChange((_event, session) => read(session?.user));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}

/**
 * The signed-in account's id, or null for guests. "My" reads filter by it as well as relying on Row
 * Level Security: the database lets verified staff read every customer's orders and wallet (that's
 * how picking works), so without the filter a staff member's own account pages would list everyone's.
 */
export async function ownAccountId(): Promise<string | null> {
  const { data } = await db.auth.getSession();
  const user = data.session?.user;
  return user && !user.is_anonymous ? user.id : null;
}

export interface PendingSignIn {
  email: string;
  mode: "upgrade" | "signin";
  handoff?: string;
}

export type Step<T> = { ok: true; value: T } | { ok: false; error: string };

const SEND_FAILED = "We couldn't send a code just now. Wait a minute, then try again.";

export async function startSignIn(rawEmail: string): Promise<Step<PendingSignIn>> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return { ok: false, error: "Enter a valid email address." };

  const { data } = await db.auth.getSession();
  const user = data.session?.user;
  if (user?.is_anonymous) {
    const { error } = await db.auth.updateUser({ email });
    if (!error) return { ok: true, value: { email, mode: "upgrade" } };
    if (error.code !== "email_exists" && error.status !== 422) return { ok: false, error: SEND_FAILED };
    // That email already has an account: carry the guest bag across once they've signed in.
    const { data: token } = await db.rpc("bag_handoff_create");
    const { error: otpError } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (otpError?.status === 429) return { ok: false, error: SEND_FAILED };
    return { ok: true, value: { email, mode: "signin", ...(typeof token === "string" ? { handoff: token } : {}) } };
  }
  // Alert Picker is for people already on the staff list: it never makes an account.
  const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: !isPickerApp } });
  if (error?.status === 429) return { ok: false, error: SEND_FAILED };
  return { ok: true, value: { email, mode: "signin" } };
}

export function useFinishSignIn() {
  const client = useQueryClient();
  return async function finish(pending: PendingSignIn, rawCode: string): Promise<Step<null>> {
    const code = rawCode.trim();
    if (!/^\d{6,10}$/.test(code)) return { ok: false, error: "Enter the code from the email." };
    const { error } = await db.auth.verifyOtp({
      email: pending.email,
      token: code,
      type: pending.mode === "upgrade" ? "email_change" : "email",
    });
    if (error) return { ok: false, error: "That code didn't work. Check it, or ask for a new one." };
    if (pending.handoff) await db.rpc("bag_handoff_claim", { p_token: pending.handoff });
    const { data } = await db.auth.getUser();
    if (data.user) await db.from("profiles").upsert({ user_id: data.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
    await client.invalidateQueries();
    return { ok: true, value: null };
  };
}

const GOOGLE_FAILED = "Google sign-in didn't finish. Try again, or use your email.";

/**
 * Google sign-in through Supabase, in a secure browser tab. Google sends back a one-time code on
 * this app's own link; with PKCE it's useless to anyone without this app's verifier. A guest's bag
 * is handed across, as with email. Returns ok: false with a null error when the shopper cancels.
 */
export function useGoogleSignIn() {
  const client = useQueryClient();
  return async function google(): Promise<{ ok: true } | { ok: false; error: string | null }> {
    // alertstationers://auth/callback in builds; exp://<dev machine>/--/auth/callback in Expo Go.
    const redirectTo = Linking.createURL("auth/callback");
    const { data: current } = await db.auth.getSession();
    const handoff = current.session?.user.is_anonymous ? (await db.rpc("bag_handoff_create")).data : null;

    const { data, error } = await db.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data.url?.startsWith("https://")) return { ok: false, error: GOOGLE_FAILED };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, { createTask: false });
    if (result.type !== "success") return { ok: false, error: null };
    const code = Linking.parse(result.url).queryParams?.code;
    if (typeof code !== "string" || code.length > 512) return { ok: false, error: GOOGLE_FAILED };

    const { error: exchangeError } = await db.auth.exchangeCodeForSession(code);
    if (exchangeError) return { ok: false, error: GOOGLE_FAILED };
    if (typeof handoff === "string") await db.rpc("bag_handoff_claim", { p_token: handoff });
    const { data: me } = await db.auth.getUser();
    if (me.user) await db.from("profiles").upsert({ user_id: me.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
    await client.invalidateQueries();
    return { ok: true };
  };
}

export function useSignOut() {
  const client = useQueryClient();
  return async function signOut() {
    await db.auth.signOut();
    client.clear();
  };
}
