import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading, ComingSoon } from "@/components/account/account-page";
import { currentAccount } from "@/lib/account";

export const metadata: Metadata = { title: "Address book", robots: { index: false, follow: false } };

export default function AddressesPage() {
  return (
    <div>
      <AccountHeader title="Address book" lead="Your delivery addresses, ready at checkout." />
      <Suspense fallback={<AccountLoading />}>
        <Addresses />
      </Suspense>
    </div>
  );
}

async function Addresses() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/addresses");
  return (
    <ComingSoon
      title="Saved addresses"
      points={[
        "Save home, school and work, choose a default, and pick one in a tap at checkout.",
        "The same list on the website and in the app.",
        "Collect-in-store orders never need an address.",
      ]}
    />
  );
}
