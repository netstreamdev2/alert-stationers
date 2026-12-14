import { toLocalPhone } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading } from "@/components/account/account-page";
import { DetailsForm } from "@/components/account/details-form";
import { SessionControls } from "@/components/account/session-controls";
import { ChevronRightIcon } from "@/components/icons";
import { Label } from "@/components/ui";
import { currentAccount, readProfile } from "@/lib/account";

export const metadata: Metadata = { title: "Account settings", robots: { index: false, follow: false } };

export default function SettingsPage() {
  return (
    <div>
      <AccountHeader title="Account" accent="settings." lead="Your details, what we may send you, and where you're signed in." eyebrow="Settings" short="Account settings" />
      <Suspense fallback={<AccountLoading tall />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const account = await currentAccount();
  if (!account) redirect("/sign-in?next=/account/settings");
  const profile = await readProfile(account);

  return (
    <div className="mt-8 space-y-10">
      {/* Keyed by account, so the form restarts from the saved values if a different account signs in. */}
      <DetailsForm
        key={account.id}
        email={account.email}
        initial={{ fullName: profile.fullName ?? "", phone: toLocalPhone(profile.phone), marketingConsent: profile.marketingConsent }}
        consentChangedAt={profile.marketingConsentAt ? formatDateTimeSA(profile.marketingConsentAt) : null}
      />

      <section aria-labelledby="security-title">
        <Label>Sign-in and security</Label>
        <h2 id="security-title" className="sr-only">
          Sign-in and security
        </h2>
        <div className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
          <div className="py-5">
            <p className="text-[16px] font-semibold">How you sign in</p>
            <p className="mt-1 text-[14px] text-muted">
              With a code emailed to <span className="font-semibold text-ink">{account.email}</span>. No password to remember or leak. You stay signed in on each device
              until you sign out there.
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 py-5">
            <div>
              <p className="text-[16px] font-semibold">Two-step sign-in</p>
              <p className="mt-1 text-[14px] text-muted">An optional extra code from an authenticator app. Off unless you want it.</p>
            </div>
            <p className="eyebrow shrink-0 text-muted">Coming next</p>
          </div>
          <SessionControls />
        </div>
      </section>

      <section aria-labelledby="privacy-title">
        <Label>Your information</Label>
        <h2 id="privacy-title" className="sr-only">
          Your information
        </h2>
        <div className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
          <Link href="/legal/privacy" className="flex items-center justify-between gap-4 py-5 hover:text-pink">
            <span>
              <span className="block text-[16px] font-semibold">What we keep, and why</span>
              <span className="mt-1 block text-[14px] text-muted">Your rights under POPIA, and where your information lives.</span>
            </span>
            <ChevronRightIcon className="size-5 shrink-0 text-muted" />
          </Link>
          <div className="py-5">
            <p className="text-[16px] font-semibold">Deleting your account</p>
            <p className="mt-1 text-[14px] text-muted">
              Under POPIA you can ask for your information to be deleted. A way to do it yourself, right here, is coming; the store&rsquo;s information officer
              will be named in the privacy policy.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
