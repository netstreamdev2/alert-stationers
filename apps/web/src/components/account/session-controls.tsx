"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signOut, signOutEverywhere } from "@/app/actions/account";

const outline =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface px-5 text-[14px] font-semibold text-ink transition-[transform,border-color] duration-200 ease-glide hover:border-ink active:scale-[0.98] disabled:opacity-50";

/** Sign out here, or everywhere (a lost phone, a shared computer). Everywhere asks once before it acts. */
export function SessionControls() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <p className="text-[16px] font-semibold">Sign out on this device</p>
          <p className="mt-1 text-[14px] text-muted">Your orders stay safe in your account.</p>
        </div>
        <button
          type="button"
          disabled={pending}
          className={outline}
          onClick={() =>
            startTransition(async () => {
              await signOut();
              router.replace("/");
            })
          }
        >
          Sign out
        </button>
      </div>
      <div className="px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[16px] font-semibold">Sign out everywhere</p>
            <p className="mt-1 text-[14px] text-muted">On the website, the app and every other browser. Use it if you lose a phone or used a shared computer.</p>
          </div>
          {!confirming ? (
            <button type="button" disabled={pending} className={outline} onClick={() => setConfirming(true)}>
              Sign out everywhere
            </button>
          ) : null}
        </div>
        {confirming ? (
          <div role="group" aria-label="Confirm signing out everywhere" className="mt-4 rounded-2xl bg-tint-blush p-4">
            <p className="text-[14px] text-ink">You&rsquo;ll need an emailed code to sign in again on each device. Other devices are signed out within the hour.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={pending}
                className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-5 text-[14px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-50"
                onClick={() =>
                  startTransition(async () => {
                    setError(null);
                    const result = await signOutEverywhere();
                    if (!result.ok) {
                      setError(result.error);
                      return;
                    }
                    router.replace("/");
                  })
                }
              >
                {pending ? "Signing out…" : "Yes, sign out everywhere"}
              </button>
              <button type="button" disabled={pending} className={outline} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
            {error ? (
              <p role="alert" className="mt-3 text-[14px] font-semibold text-error">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
