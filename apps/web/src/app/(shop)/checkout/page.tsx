import { toLocalPhone } from "@alert/core/orders";
import { orderMinimum } from "@alert/core/pricing";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { OrderMinimumNote } from "@/components/bag/order-minimum";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { Ambient, Breadcrumbs, ButtonLink } from "@/components/ui";
import { currentAccount } from "@/lib/account";
import { readBag } from "@/lib/bag-store";
import { getCatalogue } from "@/lib/catalogue";
import { getDeliveryPricing, parcelsFor, priceDelivery } from "@/lib/delivery";
import { getMinOrderCents } from "@/lib/min-order";
import { paymentsAreTest } from "@/lib/payments";
import { shopperDb } from "@/lib/shopper";
import { getStores } from "@/lib/stores";
import { readWalletBalance } from "@/lib/wallet";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="relative isolate">
      <Ambient />
      <div className="shell pt-6 lg:pt-10">
        <Breadcrumbs trail={[{ href: "/", label: "Home" }, { href: "/bag", label: "Bag" }, { label: "Checkout" }]} />
        <h1 className="type-display mt-4 text-[2.5rem] font-extrabold leading-none sm:text-[3rem]">Checkout</h1>
        <div className="mt-8">
          <Suspense fallback={<div aria-busy="true" className="glass h-96 animate-pulse rounded-card" />}>
            <CheckoutContents />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function CheckoutContents() {
  // Checkout needs an account, so every order can be tracked and returned. The bag comes along.
  const account = await currentAccount();
  if (!account) redirect("/sign-in?next=/checkout");
  const db = await shopperDb();
  const [lines, catalogue, profile, walletCents, stores, minCents, pricing] = await Promise.all([
    readBag(),
    getCatalogue(),
    db.from("profiles").select("full_name, phone").eq("user_id", account.id).maybeSingle(),
    readWalletBalance(),
    // A store list that can't load leaves delivery working; collection then says no stores are available.
    getStores().catch(() => []),
    getMinOrderCents(),
    getDeliveryPricing(),
  ]);
  const bag = catalogue.priceBag(lines, { held: true });
  if (bag.lines.length === 0) redirect("/bag");
  // Under the minimum order there's nothing to fill in yet: say how far off it is, and go back.
  const minimum = orderMinimum(bag.subtotalCents, minCents);
  if (!minimum.met) {
    return (
      <div className="max-w-md">
        <OrderMinimumNote minimum={minimum} className="text-[16px]" />
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/shop">Keep shopping</ButtonLink>
          <ButtonLink href="/bag" variant="outline">
            Back to your bag
          </ButtonLink>
        </div>
      </div>
    );
  }
  // Courier delivery before the address is known; the form asks the courier about the address.
  const delivery = priceDelivery(pricing, bag.subtotalCents, await parcelsFor(lines), null);
  // The email comes from the account; name and mobile from the last order (or account settings).
  return (
    <CheckoutForm
      lines={bag.lines}
      subtotalCents={bag.subtotalCents}
      delivery={{
        charge: delivery.charge,
        freeShortCents: delivery.freeShortCents,
        freeFromCents: delivery.freeFromCents,
        remoteCents: delivery.remoteCents,
      }}
      email={account.email}
      testMode={paymentsAreTest()}
      walletCents={walletCents}
      stores={stores}
      saved={{ name: profile.data?.full_name ?? "", phone: toLocalPhone(profile.data?.phone) }}
    />
  );
}
