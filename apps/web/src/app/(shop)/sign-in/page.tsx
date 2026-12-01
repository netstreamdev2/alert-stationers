import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Label } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

/** Only paths in this store; never another site (no open redirects). */
function safeNext(value: string | string[] | undefined): string {
  return typeof value === "string" && /^\/(?![/\\])[A-Za-z0-9\-._~/?#=&%]*$/.test(value) ? value : "/";
}

async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentAccount()) redirect(next);
  return <SignInForm next={next} />;
}

export default function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  return (
    <div className="shell py-10 lg:py-16">
      <div className="relative isolate mx-auto max-w-md overflow-hidden rounded-card border border-line bg-surface p-7 sm:p-9">
        <span aria-hidden="true" className="pattern-ruled absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_55%)]" />
        <Label tone="pink">Your account</Label>
        <h1 className="type-display mt-3 text-[2.25rem] font-extrabold leading-none">
          Sign in <span className="type-accent text-pink">with a code.</span>
        </h1>
        <p className="mt-3 text-[15px] text-ink-soft">
          No password to remember. We email you a code; it signs you in, or creates your account if you&rsquo;re new. Your bag comes with you.
        </p>
        <div className="mt-7">
          <Suspense fallback={<div aria-busy="true" className="h-40 animate-pulse rounded-2xl bg-line/50" />}>
            <SignIn searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
