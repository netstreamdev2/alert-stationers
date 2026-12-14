"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { startGoogleSignIn, startSignIn, verifySignIn } from "@/app/actions/account";
import { cn } from "@/lib/cn";
import type { SignInProviders } from "@/lib/sign-in-providers";

const input =
  "h-12 w-full rounded-2xl border border-ink/15 bg-surface/80 px-4 text-[16px] text-ink transition-[border-color,box-shadow] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25";
const googleButton =
  "inline-flex h-12 w-full items-center justify-center gap-3 rounded-full border border-ink/15 bg-surface/80 px-6 text-[15px] font-semibold text-ink transition-[transform,border-color] duration-200 ease-glide hover:border-ink active:scale-[0.98] disabled:opacity-50";
const appleButton =
  "inline-flex h-12 w-full items-center justify-center gap-3 rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-[transform,background-color] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-50";
const button =
  "inline-flex h-12 w-full items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-[transform,background-color] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-50";

export function SignInForm({ next, providers, googleFailed = false }: { next: string; providers: SignInProviders; googleFailed?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(googleFailed ? "Google sign-in didn’t finish. Try again, or use your email." : null);
  const [pending, startTransition] = useTransition();

  function send(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await startSignIn(email);
      if (result.ok) setStep("code");
      else setError(result.error);
    });
  }

  function google() {
    setError(null);
    startTransition(async () => {
      // On success the action redirects to Google, so only a failure comes back here.
      const result = await startGoogleSignIn(next);
      if (!result.ok) setError(result.error);
    });
  }

  function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await verifySignIn(code);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.replace(next);
    });
  }

  if (step === "email") {
    return (
      <form onSubmit={send} className="space-y-4">
        <div className="space-y-3">
          <button type="button" onClick={google} disabled={pending || !providers.google} className={googleButton}>
            <GoogleMark className="size-5" />
            Continue with Google
          </button>
          <button type="button" disabled={pending || !providers.apple} className={appleButton}>
            <AppleMark className="size-5" />
            Continue with Apple
          </button>
          {!providers.google || !providers.apple ? (
            <p className="text-center text-[12px] text-muted">
              {providers.google ? "Apple sign-in is coming soon." : "Google and Apple sign-in are coming soon. Use your email for now."}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted" aria-hidden="true">
          <span className="h-px flex-1 bg-ink/10" />
          or
          <span className="h-px flex-1 bg-ink/10" />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className="text-[13px] font-semibold">
            Email
          </label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(input, "mt-1.5")}
          />
        </div>
        {error ? (
          <p role="alert" className="text-[13px] font-semibold text-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className={button} disabled={pending || !email.includes("@")}>
          {pending ? "Sending…" : "Email me a code"}
        </button>
        <p className="text-center text-[12px] text-muted">We only use your email for your account and orders unless you say otherwise.</p>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      <p role="status" className="text-[15px] text-ink-soft">
        We&rsquo;ve sent a code to <strong className="font-semibold text-ink">{email}</strong>. It can take a minute to arrive.
      </p>
      <div>
        <label htmlFor={`${id}-code`} className="text-[13px] font-semibold">
          Code
        </label>
        <input
          id={`${id}-code`}
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
          className={cn(input, "mt-1.5 text-center text-[22px] font-semibold tracking-[0.3em] tabular-nums")}
        />
      </div>
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <button type="submit" className={button} disabled={pending || code.length < 6}>
        {pending ? "Checking…" : "Sign in"}
      </button>
      <button
        type="button"
        onClick={() => {
          setStep("email");
          setCode("");
          setError(null);
        }}
        className="w-full text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
      >
        Use a different email
      </button>
    </form>
  );
}

/**
 * Google's "G" mark, as Google's sign-in branding rules require it: unaltered, in Google's own
 * colours. It's Google's mark, not part of our icon set, so these hex values are the one allowed
 * exception to the design tokens.
 */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * Apple's logo for the Sign in with Apple button, drawn in the button's text colour (white on ink,
 * as Apple's button rules ask). Apple's mark, not part of our icon set.
 */
function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="currentColor"
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
      />
    </svg>
  );
}
