"use client";

// Client component: light entry points only.
import type { PricedLine } from "@alert/core";
import { deliveryAmountText, freeDeliveryText, reachText, remoteNoteText, type AddressReach, type DeliveryCharge } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import type { Store } from "@alert/core/stores";
import {
  CHECKOUT_PAYMENT_METHODS,
  DELIVERY_OPTIONS,
  PAYMENT_OPTIONS,
  SA_PROVINCES,
  vatIncludedCents,
  walletToApply,
  type FulfilmentMethod,
  type PaymentMethod,
} from "@alert/core/orders";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { startCheckout } from "@/app/actions/checkout";
import { checkDelivery } from "@/app/actions/delivery";
import { DeliveryRows } from "@/components/delivery/delivery-rows";
import { ShieldCheckIcon } from "@/components/icons";
import { ChoiceCard, Field, StepHeading, inputClass } from "./fields";
import { StorePicker } from "./store-picker";
import { WalletOffer } from "./wallet-offer";

/** Fictional details for demos: a real suburb and postal code, an invented street and person. */
export const DEMO_DETAILS = {
  contact: { name: "Thandi Mokoena", phone: "082 123 4567", email: "thandi@example.com" },
  address: { street: "14 Protea Lane", suburb: "Parkhurst", city: "Johannesburg", province: "Gauteng" as const, postalCode: "2193" },
};

const emptyAddress = { street: "", suburb: "", city: "", province: "Gauteng" as string, postalCode: "" };
type AddressInput = typeof emptyAddress;

/** Complete enough to ask the courier about (the server checks it properly). */
const addressReady = (a: AddressInput) =>
  a.street.trim().length >= 3 &&
  a.suburb.trim().length >= 2 &&
  a.city.trim().length >= 2 &&
  /^\d{4}$/.test(a.postalCode.trim()) &&
  (SA_PROVINCES as readonly string[]).includes(a.province);
const addressKey = (a: AddressInput) =>
  [a.street, a.suburb, a.city, a.province, a.postalCode].map((v) => v.trim().replace(/\s+/g, " ").toLowerCase()).join("|");

/** Courier delivery before the address is known (the server's estimate for this bag). */
export interface DeliveryEstimateProps {
  charge: DeliveryCharge;
  freeShortCents: number | null;
  freeFromCents: number | null;
  remoteCents: number;
}

/** The courier's sealed answer for one address, and the charge it gives. */
interface Checked {
  key: string;
  reach: AddressReach;
  token: string;
  charge: DeliveryCharge;
}

export function CheckoutForm({
  lines,
  subtotalCents,
  delivery,
  email,
  saved,
  testMode,
  walletCents,
  stores,
}: {
  lines: PricedLine[];
  subtotalCents: number;
  delivery: DeliveryEstimateProps;
  /** The signed-in account's email: order updates go there. Not editable here. */
  email: string;
  saved: { name: string; phone: string };
  /** No real money can move (PayFast sandbox or the test gateway): say so, and offer demo details. */
  testMode: boolean;
  /** The wallet balance when the page loaded. Only a preview: the server reads it again when placing the order. */
  walletCents: number;
  /** The stores taking collections. */
  stores: Store[];
}) {
  const router = useRouter();
  const [method, setMethod] = useState<FulfilmentMethod>("courier");
  const [payment, setPayment] = useState<PaymentMethod>("payfast");
  const [contact, setContact] = useState(saved);
  const [address, setAddress] = useState(emptyAddress);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [useWallet, setUseWallet] = useState(false);
  const [storeId, setStoreId] = useState<string | null>(stores.length === 1 ? stores[0]!.id : null);
  const [estimate, setEstimate] = useState(delivery);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [checkingKey, setCheckingKey] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const ticket = useRef(0);

  // What delivery costs is the server's answer: the bag's estimate, then the courier's answer for
  // the address as typed. An answer for an address since changed no longer counts.
  const key = addressKey(address);
  const ready = addressReady(address);
  const fresh = checked !== null && checked.key === key ? checked : null;
  const courierCharge = fresh?.charge ?? estimate.charge;
  const deliveryCents = method === "courier" ? courierCharge.totalCents : 0;
  const total = subtotalCents + deliveryCents;
  const walletOffer = walletToApply(total, walletCents);
  const fromWallet = useWallet ? walletOffer : 0;
  const toPay = total - fromWallet;
  const freeNudge = freeDeliveryText(estimate.freeShortCents, estimate.freeFromCents, courierCharge);
  const remoteNote = remoteNoteText(estimate.remoteCents);
  const checking = checkingKey === key && !fresh;
  const reachNote = fresh ? reachText(fresh.reach, fresh.charge.remoteCents) : null;

  // Ask the courier about the address once it's complete and the shopper pauses typing.
  useEffect(() => {
    if (method !== "courier" || !ready || fresh) return;
    const mine = ++ticket.current;
    const asked = { ...address };
    const timer = window.setTimeout(() => {
      setCheckingKey(key);
      void checkDelivery(asked).then((result) => {
        if (mine !== ticket.current) return;
        setCheckingKey((k) => (k === key ? null : k));
        if (result.ok) {
          const check = result.answer.check;
          if (check) setChecked({ key, reach: check.reach, token: check.token, charge: result.answer.charge });
          setCheckError(null);
        } else if (result.signIn) {
          router.push("/sign-in?next=/checkout");
        } else {
          setCheckError(result.error);
        }
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [method, ready, fresh, key, address, router]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    startTransition(async () => {
      let current = method === "courier" ? fresh : null;
      if (method === "courier" && !current && ready) {
        // Ask first, so any surcharge is on screen before the shopper is asked to pay it.
        ticket.current++;
        setCheckingKey(key);
        const asked = await checkDelivery(address);
        setCheckingKey((k) => (k === key ? null : k));
        if (!asked.ok) {
          if (asked.signIn) {
            router.push("/sign-in?next=/checkout");
            return;
          }
          setErrors(asked.fields ?? {});
          setFormError(asked.error);
          return;
        }
        const check = asked.answer.check;
        if (check) {
          current = { key, reach: check.reach, token: check.token, charge: asked.answer.charge };
          setChecked(current);
          setCheckError(null);
        }
        if (asked.answer.charge.totalCents !== deliveryCents) {
          setFormError(`Delivery to this address is ${formatRand(asked.answer.charge.totalCents)}. Check your total, then continue.`);
          return;
        }
      }
      const result = await startCheckout({
        method,
        payment,
        contact,
        useWallet: fromWallet > 0,
        ...(method === "courier"
          ? { address, expectedDeliveryCents: deliveryCents, ...(current ? { deliveryCheck: current.token } : {}) }
          : {}),
        ...(method === "collect" && storeId ? { storeId } : {}),
      });
      if (result.ok) {
        // Paid in full from the wallet: straight to the order.
        router.push(result.order.paidAt ? `/orders/${result.order.id}?paid=1` : `/checkout/pay/${result.order.id}`);
        return;
      }
      if (result.signIn) {
        router.push("/sign-in?next=/checkout");
        return;
      }
      // Delivery changed since it was shown (prices or the bag): show the new figure; the next
      // press sends it.
      const changed = result.delivery;
      if (changed) {
        if (current) setChecked({ ...current, charge: changed });
        else setEstimate((e) => ({ ...e, charge: changed }));
      }
      setErrors(result.fields ?? {});
      setFormError(result.error);
    });
  }

  function fillDemo() {
    setContact({ name: DEMO_DETAILS.contact.name, phone: DEMO_DETAILS.contact.phone });
    setAddress(DEMO_DETAILS.address);
    setErrors({});
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
      <div className="space-y-5">
        {testMode ? (
          <div className="glass-strong flex flex-wrap items-center justify-between gap-3 rounded-tile px-5 py-4">
            <p className="text-[14px] text-ink-soft">Test mode: payments go to a sandbox, so no real money moves.</p>
            <button type="button" onClick={fillDemo} className="text-[14px] font-semibold text-pink underline-offset-4 hover:underline">
              Use demo details
            </button>
          </div>
        ) : null}

        <section className="glass rounded-card p-5 sm:p-7" aria-labelledby="step-delivery">
          <div id="step-delivery">
            <StepHeading n={1} title="Delivery or collection" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3">
            {(Object.keys(DELIVERY_OPTIONS) as FulfilmentMethod[]).map((option) => (
              <ChoiceCard
                key={option}
                name="method"
                value={option}
                checked={method === option}
                onChange={(v) => setMethod(v as FulfilmentMethod)}
                title={DELIVERY_OPTIONS[option].label}
                detail={DELIVERY_OPTIONS[option].detail}
                aside={option === "courier" ? deliveryAmountText(courierCharge.totalCents) : "Free"}
              />
            ))}
          </div>
          {method === "courier" && freeNudge ? <p className="mt-2 text-[13px] text-pink">{freeNudge.title}.</p> : null}
          {testMode ? <p className="mt-2 text-[12px] text-muted">Test delivery prices, not Alert Stationers&rsquo; final pricing.</p> : null}
        </section>

        <section className="glass rounded-card p-5 sm:p-7" aria-labelledby="step-details">
          <div id="step-details">
            <StepHeading n={2} title="Your details" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Full name" error={errors["contact.name"]} className="sm:col-span-2">
              {(p) => (
                <input
                  {...p}
                  className={inputClass}
                  autoComplete="name"
                  value={contact.name}
                  onChange={(e) => setContact({ ...contact, name: e.target.value })}
                />
              )}
            </Field>
            <Field label="Mobile number" error={errors["contact.phone"]} hint="For delivery updates">
              {(p) => (
                <input
                  {...p}
                  className={inputClass}
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="082 123 4567"
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                />
              )}
            </Field>
            <div className="sm:self-end sm:pb-3">
              <p className="text-[13px] font-semibold">Email</p>
              <p className="mt-1.5 truncate text-[15px] text-ink-soft" title={email}>
                {email}
              </p>
            </div>
          </div>
        </section>

        {method === "collect" ? (
          <section className="glass rounded-card p-5 sm:p-7" aria-labelledby="step-store">
            <div id="step-store">
              <StepHeading n={3} title="Collect from" />
            </div>
            <StorePicker
              stores={stores}
              value={storeId}
              onChange={(id) => {
                setStoreId(id);
                setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key !== "storeId")));
              }}
              error={errors.storeId}
            />
          </section>
        ) : null}

        {method === "courier" ? (
          <section className="glass rounded-card p-5 sm:p-7" aria-labelledby="step-address">
            <div id="step-address">
              <StepHeading n={3} title="Delivery address" />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Street address" error={errors["address.street"]} className="sm:col-span-2">
                {(p) => (
                  <input
                    {...p}
                    className={inputClass}
                    autoComplete="address-line1"
                    value={address.street}
                    onChange={(e) => setAddress({ ...address, street: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Suburb" error={errors["address.suburb"]}>
                {(p) => (
                  <input
                    {...p}
                    className={inputClass}
                    autoComplete="address-level3"
                    value={address.suburb}
                    onChange={(e) => setAddress({ ...address, suburb: e.target.value })}
                  />
                )}
              </Field>
              <Field label="City or town" error={errors["address.city"]}>
                {(p) => (
                  <input
                    {...p}
                    className={inputClass}
                    autoComplete="address-level2"
                    value={address.city}
                    onChange={(e) => setAddress({ ...address, city: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Province" error={errors["address.province"]}>
                {(p) => (
                  <select
                    {...p}
                    className={inputClass}
                    autoComplete="address-level1"
                    value={address.province}
                    onChange={(e) => setAddress({ ...address, province: e.target.value })}
                  >
                    {SA_PROVINCES.map((province) => (
                      <option key={province}>{province}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Postal code" error={errors["address.postalCode"]}>
                {(p) => (
                  <input
                    {...p}
                    className={inputClass}
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={4}
                    value={address.postalCode}
                    onChange={(e) => setAddress({ ...address, postalCode: e.target.value })}
                  />
                )}
              </Field>
            </div>
            <p role="status" aria-live="polite" className="mt-4 min-h-5 text-[13px] leading-snug">
              {checking ? (
                <span className="text-muted motion-safe:animate-pulse">Checking delivery to this address&hellip;</span>
              ) : checkError ? (
                <span className="font-medium text-error">{checkError}</span>
              ) : reachNote ? (
                <span className="text-ink-soft">{reachNote}</span>
              ) : null}
            </p>
          </section>
        ) : null}

        <section className="glass rounded-card p-5 sm:p-7" aria-labelledby="step-payment">
          <div id="step-payment">
            <StepHeading n={4} title="Payment" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CHECKOUT_PAYMENT_METHODS.map((key) => (
              <ChoiceCard
                key={key}
                name="payment"
                value={key}
                checked={payment === key}
                onChange={(v) => setPayment(v as PaymentMethod)}
                title={PAYMENT_OPTIONS[key].label}
                detail={PAYMENT_OPTIONS[key].detail}
              />
            ))}
          </div>
          <p className="mt-3 flex items-center gap-2 text-[13px] text-muted">
            <ShieldCheckIcon className="size-[18px] text-success" />
            You&rsquo;ll pay on a secure payment page. Card details never touch our servers.
          </p>
        </section>
      </div>

      <aside aria-labelledby="summary-title" className="lg:sticky lg:top-28 lg:self-start">
        <div className="glass rounded-card p-6 sm:p-7">
          <h2 id="summary-title" className="text-[17px] font-semibold">
            Order summary
          </h2>
          <ul className="mt-4 max-h-64 space-y-2.5 overflow-y-auto pr-1 text-[14px]">
            {lines.map((line) => (
              <li key={line.key} className="flex justify-between gap-3">
                <span className="min-w-0">
                  <span className="text-muted tabular-nums">{line.qty} × </span>
                  {line.name}
                  {line.optionLabel ? <span className="text-muted"> · {line.optionLabel}</span> : null}
                </span>
                <span className="shrink-0 tabular-nums">{formatRand(line.lineTotalCents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-5 space-y-2.5 border-t border-ink/10 pt-5 text-[15px]">
            <div className="flex justify-between">
              <dt className="text-ink-soft">Subtotal</dt>
              <dd className="tabular-nums">{formatRand(subtotalCents)}</dd>
            </div>
            {method === "courier" ? (
              <DeliveryRows charge={courierCharge} />
            ) : (
              <div className="flex justify-between">
                <dt className="text-ink-soft">Collection</dt>
                <dd>Free</dd>
              </div>
            )}
            {fromWallet > 0 ? (
              <div className="flex justify-between font-semibold text-success">
                <dt>From your wallet</dt>
                <dd className="tabular-nums">&minus;{formatRand(fromWallet)}</dd>
              </div>
            ) : null}
          </dl>
          {method === "courier" && !fresh && remoteNote ? <p className="mt-2 text-[12px] leading-snug text-muted">{remoteNote}</p> : null}
          {walletOffer > 0 ? (
            <div className="mt-4">
              <WalletOffer
                balanceCents={walletCents}
                totalCents={total}
                applyCents={walletOffer}
                using={useWallet}
                onChange={setUseWallet}
              />
            </div>
          ) : null}
          <div className="mt-4 flex items-baseline justify-between border-t border-ink/10 pt-4">
            <p className="font-semibold">{fromWallet > 0 ? "To pay" : "Total"}</p>
            <p className="flex items-baseline gap-2">
              {fromWallet > 0 ? (
                <del className="text-[15px] font-semibold text-muted tabular-nums">
                  <span className="sr-only">was </span>
                  {formatRand(total)}
                </del>
              ) : null}
              <span className="type-display text-[2rem] font-extrabold leading-none tabular-nums">{formatRand(toPay)}</span>
            </p>
          </div>
          <p className="mt-1 text-right text-[12px] text-muted">
            {fromWallet > 0
              ? `Order total ${formatRand(total)}, including VAT of ${formatRand(vatIncludedCents(total))}`
              : `Includes VAT of ${formatRand(vatIncludedCents(total))}`}
          </p>
          <button
            type="submit"
            disabled={pending}
            className="mt-6 flex h-14 w-full items-center justify-center rounded-full bg-ink text-[16px] font-semibold text-paper transition-[background-color,transform] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-70"
          >
            {pending
              ? "Placing your order…"
              : toPay === 0
                ? `Pay with my wallet · ${formatRand(total)}`
                : `Continue to payment · ${formatRand(toPay)}`}
          </button>
          {formError ? (
            <p role="alert" className="mt-3 text-center text-[13px] font-medium text-error">
              {formError}
            </p>
          ) : null}
        </div>
      </aside>
    </form>
  );
}
