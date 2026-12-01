"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { startSignIn, verifySignIn } from "@/app/actions/account";
import { cn } from "@/lib/cn";

const input =
  "h-12 w-full rounded-2xl border border-line-strong bg-paper px-4 text-[16px] text-ink transition-[border-color,box-shadow] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25";
const button =
  "inline-flex h-12 w-full items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-[transform,background-color] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-50";

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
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
