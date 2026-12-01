"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, TextField } from "@/components/ui";
import { browserDb } from "@/lib/supabase/browser";

/**
 * Passwordless staff sign-in: an emailed one-time code, then MFA. Messages never reveal whether
 * an address has an account, and no account is ever created from this page.
 */
export function SignInForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    // Errors (unknown address, rate limits) are deliberately not shown: same answer either way.
    await browserDb().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setBusy(false);
    setStep("code");
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await browserDb().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) {
      setMessage("That code didn't work. Check it, or ask for a new one.");
      return;
    }
    router.replace("/mfa");
    router.refresh();
  }

  if (step === "email") {
    return (
      <form onSubmit={sendCode} className="space-y-5">
        <TextField label="Work email" value={email} onChange={setEmail} placeholder="you@alertstationers.co.za" />
        <Button type="submit" variant="ink" className="h-12 w-full" disabled={busy || !email.includes("@")}>
          {busy ? "Sending…" : "Email me a sign-in code"}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-5">
      <p className="text-[15px] text-muted" role="status">
        If <strong className="font-semibold text-ink">{email.trim()}</strong> has a staff account, a sign-in code is on its way.
      </p>
      <TextField label="Sign-in code" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 8))} placeholder="The code from the email" />
      {message ? (
        <p className="text-[13px] font-semibold text-error" role="alert">
          {message}
        </p>
      ) : null}
      <Button type="submit" variant="ink" className="h-12 w-full" disabled={busy || code.length < 6}>
        {busy ? "Checking…" : "Continue"}
      </Button>
      <button
        type="button"
        className="w-full text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
        onClick={() => {
          setStep("email");
          setCode("");
          setMessage(null);
        }}
      >
        Use a different email
      </button>
    </form>
  );
}
