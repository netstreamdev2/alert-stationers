import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PencilMascot } from "@/components/site/mascot";
import { Ambient } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { safeNext } from "@/lib/safe-next";
import { signInProviders } from "@/lib/sign-in-providers";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string | string[]; google?: string | string[] }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await currentAccount()) redirect(next);
  return <SignInForm next={next} providers={signInProviders()} googleFailed={params.google === "failed"} />;
}

const PROMISES = [
  { title: "No password", body: "We email you a code, once." },
  { title: "Stay signed in", body: "On this device, until you sign out." },
  { title: "Everything in one place", body: "Track orders and ask for returns." },
] as const;

/** Flat on the paper: a hello on the left, the form on a sheet of paper on the right (wide screens). One column on phones. */
export default function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; google?: string | string[] }> }) {
  return (
    <div className="relative isolate">
      <Ambient />
      <div className="group mascot-hello shell grid grid-cols-1 gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,33rem)] lg:gap-16 lg:py-20">
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-pink">Your account</p>
          <h1 className="type-display mt-2 text-[2.25rem] font-extrabold leading-[0.95] tracking-tight sm:text-[3.5rem] lg:text-[4.25rem]">
            Sign in with{" "}
            <span className="block">your email.</span>
          </h1>
          <p className="mt-4 max-w-[46ch] text-[15px] text-ink-soft lg:mt-6">New here? The same code creates your account, and your bag comes with you.</p>
          <ul className="mt-8 hidden max-w-md divide-y divide-ink/10 border-y border-ink/10 lg:block">
            {PROMISES.map((p) => (
              <li key={p.title} className="flex items-baseline justify-between gap-6 py-3 text-[15px]">
                <span className="font-semibold">{p.title}</span>
                <span className="text-right text-ink-soft">{p.body}</span>
              </li>
            ))}
          </ul>
          <PencilMascot name="sign-in-mascot" className="mt-10 hidden h-44 w-auto lg:block" />
        </div>
        {/* Wide screens: the form on a sheet of paper lying on the desk. Phones: flat on the page. */}
        <div className="paper-stack min-w-0 lg:self-start">
          <div className="paper-sheet lg:px-14 lg:pb-14 lg:pt-16">
            <p className="mb-8 hidden text-[15px] font-bold text-pink lg:block">Sign in or create an account</p>
            <Suspense fallback={<div aria-busy="true" className="h-80 animate-pulse rounded-tile bg-ink/5" />}>
              <SignIn searchParams={searchParams} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
