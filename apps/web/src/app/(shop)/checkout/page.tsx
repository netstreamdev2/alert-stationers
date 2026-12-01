import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { Breadcrumbs, Label } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { readBag } from "@/lib/bag-store";
import { getCatalogue } from "@/lib/catalogue";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="shell pt-4">
      <Breadcrumbs trail={[{ href: "/", label: "Home" }, { href: "/bag", label: "Bag" }, { label: "Checkout" }]} />
      <Label className="mt-6">Checkout</Label>
      <h1 className="type-display mt-3 text-[2.5rem] font-extrabold leading-none">
        Almost <span className="type-accent text-pink">yours.</span>
      </h1>
      <div className="mt-8">
        <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-card bg-line/50" />}>
          <CheckoutContents />
        </Suspense>
      </div>
    </div>
  );
}

async function CheckoutContents() {
  // Checkout needs an account, so every order can be tracked and returned. The bag comes along.
  if (!(await currentAccount())) redirect("/sign-in?next=/checkout");
  const [lines, catalogue] = await Promise.all([readBag(), getCatalogue()]);
  const bag = catalogue.priceBag(lines, { held: true });
  if (bag.lines.length === 0) redirect("/bag");
  return <CheckoutForm lines={bag.lines} subtotalCents={bag.subtotalCents} />;
}
