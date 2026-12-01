/**
 * Shopper accounts in the app: the same rules as the website. Sign-in is an emailed code, no
 * password and no forced MFA. A guest with a new email is upgraded in place (their bag stays
 * theirs); a guest signing in to an existing account carries their bag across with a one-time
 * hand-off token. Messages never reveal whether an email has an account.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { db } from "./supabase";

export interface Account {
  id: string;
  email: string;
  /** When the account was created (ISO). */
  createdAt: string;
}

export function useAccount(): { account: Account | null; ready: boolean } {
  const [state, setState] = useState<{ account: Account | null; ready: boolean }>({ account: null, ready: false });
  useEffect(() => {
    const read = (user: { id: string; email?: string | undefined; is_anonymous?: boolean | undefined; created_at: string } | null | undefined) =>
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
  const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error?.status === 429) return { ok: false, error: SEND_FAILED };
  return { ok: true, value: { email, mode: "signin" } };
}

export function useFinishSignIn() {
  const client = useQueryClient();
  return async function finish(pending: PendingSignIn, rawCode: string): Promise<Step<null>> {
    const code = rawCode.trim();
    if (!/^\d{6,10}$/.test(code)) return { ok: false, error: "Enter the code from the email." };
    const { error } = await db.auth.verifyOtp({ email: pending.email, token: code, type: pending.mode === "upgrade" ? "email_change" : "email" });
    if (error) return { ok: false, error: "That code didn't work. Check it, or ask for a new one." };
    if (pending.handoff) await db.rpc("bag_handoff_claim", { p_token: pending.handoff });
    const { data } = await db.auth.getUser();
    if (data.user) await db.from("profiles").upsert({ user_id: data.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
    await client.invalidateQueries();
    return { ok: true, value: null };
  };
}

export function useSignOut() {
  const client = useQueryClient();
  return async function signOut() {
    await db.auth.signOut();
    client.clear();
  };
}
