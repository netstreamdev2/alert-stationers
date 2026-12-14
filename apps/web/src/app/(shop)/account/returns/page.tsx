import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading, ComingSoon } from "@/components/account/account-page";
import { currentAccount } from "@/lib/account";

export const metadata: Metadata = { title: "Returns", robots: { index: false, follow: false } };

const STEPS = [
  { title: "Choose the order and items", body: "Pick what you're sending back from your orders, and how many." },
  { title: "Tell us why", body: "Wrong item, damaged, or changed your mind. A photo helps with damage." },
  { title: "Hand it over", body: "We'll tell you exactly how once it's approved, then you follow the return here like an order." },
];

export default function ReturnsPage() {
  return (
    <div>
      <AccountHeader title="Returns," accent="without the fuss." eyebrow="Returns" short="Returns" />
      <Suspense fallback={<AccountLoading />}>
        <Returns />
      </Suspense>
    </div>
  );
}

async function Returns() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/returns");
  return (
    <ComingSoon title="Start a return from any order">
      <ol className="mt-5 space-y-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span aria-hidden="true" className="type-accent w-6 shrink-0 text-[1.75rem] leading-none text-pink">
              {i + 1}
            </span>
            <span>
              <span className="block text-[16px] font-semibold">{step.title}</span>
              <span className="mt-0.5 block text-[15px] text-ink-soft">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-[14px] text-muted">
        What can be returned, and for how long, follows Alert Stationers&rsquo;{" "}
        <Link href="/legal/refunds" className="font-semibold text-ink underline underline-offset-4">
          returns policy
        </Link>
        , which is being finalised.
      </p>
    </ComingSoon>
  );
}
