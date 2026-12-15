import { formatRand } from "@alert/core/money";
import { orderProgress, type OrderProgress } from "@alert/core/orders";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ACCOUNT_GROUPS } from "@/components/account/account-sections";
import { SignOutButton } from "@/components/account/sign-out-button";
import { ChevronRightIcon } from "@/components/icons";
import { ORDER_HEADLINES } from "@/components/orders/headlines";
import { PencilMascot } from "@/components/site/mascot";
import { Breadcrumbs, ButtonLink } from "@/components/ui";
import { currentAccount, readProfile, type Account, type ShopperProfile } from "@/lib/account";
import { getCatalogue } from "@/lib/catalogue";
import { cn } from "@/lib/cn";
import { readOrders, type ShopperOrder } from "@/lib/orders";
import { readUnreadAlerts, type Alert } from "@/lib/alerts";
import { readWalletBalance } from "@/lib/wallet";

export const metadata: Metadata = {
  title: "Your account",
  robots: { index: false, follow: false },
};

const TILE_TINTS = ["bg-tint-blush", "bg-tint-sky", "bg-tint-butter", "bg-tint-sage"] as const;

export default function AccountPage() {
  return (
    <div>
      <div className="hidden lg:block">
        <Breadcrumbs trail={[{ href: "/", label: "Home" }, { label: "Account" }]} />
      </div>
      <Suspense fallback={<OverviewLoading />}>
        <Overview />
      </Suspense>
    </div>
  );
}

/** Database orders carry the status staff recorded, so the clock passed here doesn't move them. */
function progressOf(order: ShopperOrder): OrderProgress {
  return orderProgress(order, Date.parse(order.paidAt ?? order.placedAt));
}

async function Overview() {
  const account = await currentAccount();
  if (!account) return <GuestPitch />;
  const [profile, orders, walletCents, alerts] = await Promise.all([
    readProfile(account),
    readOrders(),
    readWalletBalance(),
    readUnreadAlerts().catch(() => ({ count: 0, latest: null })),
  ]);
  const inProgress = orders.filter((o) => o.paidAt && !progressOf(o).final).length;
  const latest = orders[0];

  return (
    <>
      {/* Phones: the account is a list, like a chat app's; each row opens its section full screen. */}
      <PhoneList account={account} profile={profile} orders={orders} inProgress={inProgress} walletCents={walletCents} alerts={alerts} />

      <div className="hidden lg:block">
        <Greeting account={account} profile={profile} />
        <div className="mt-10 space-y-10">
          {latest ? <LatestOrder order={latest} /> : <NoOrders />}

          <ul aria-label="At a glance" className="grid grid-cols-3 divide-x divide-ink/10 border-y border-ink/10">
            <Stat href="/account/orders" label="Orders" value={String(orders.length)} />
            <Stat href="/account/orders" label="In progress" value={String(inProgress)} />
            <Stat href="/account/credits" label="Wallet" value={formatRand(walletCents)} />
          </ul>
        </div>
      </div>
    </>
  );
}

function dayMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(iso));
}

interface Row {
  href: string;
  label: string;
  preview: string;
  /** Top right, like a chat's time. */
  meta?: string;
  /** Bottom right, in pink: something needs a look. */
  note?: string;
  previewTone?: "pink";
}

function PhoneList({
  account,
  profile,
  orders,
  inProgress,
  walletCents,
  alerts,
}: {
  account: Account;
  profile: ShopperProfile;
  orders: ShopperOrder[];
  inProgress: number;
  walletCents: number;
  alerts: { count: number; latest: Alert | null };
}) {
  const name = profile.fullName?.trim() || null;
  const missing = [!name && "name", !profile.phone && "mobile number"].filter(Boolean) as string[];
  const latest = orders[0];
  const paid = orders.filter((o) => o.paidAt).length;
  const live: Record<string, Partial<Row>> = {
    "/account/alerts": alerts.latest
      ? {
          preview: alerts.latest.title,
          meta: dayMonth(alerts.latest.at),
          ...(alerts.count > 0 ? { note: `${alerts.count} new` } : {}),
          ...(alerts.latest.needsAction && !alerts.latest.read ? { previewTone: "pink" as const } : {}),
        }
      : { preview: "Nothing yet" },
    "/account/orders": latest
      ? {
          preview: `${latest.id} · ${ORDER_HEADLINES[progressOf(latest).status]}`,
          meta: dayMonth(latest.placedAt),
          ...(inProgress > 0 ? { note: `${inProgress} active` } : {}),
        }
      : { preview: "No orders yet" },
    "/account/invoices": {
      preview: paid > 0 ? `${paid} paid ${paid === 1 ? "order" : "orders"}, each with proof of purchase` : "None yet",
    },
    "/account/credits": { preview: walletCents > 0 ? `${formatRand(walletCents)} in your wallet` : "Nothing in it right now" },
    ...(missing.length > 0
      ? {
          "/account/settings": {
            preview: `Add your ${missing.join(" and ")}`,
            previewTone: "pink" as const,
          },
        }
      : {}),
  };

  return (
    <div className="group mascot-hello lg:hidden">
      <header className="flex items-center gap-4 pb-5 pt-5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-pink">Your account</p>
          <h1 className="type-display mt-0.5 truncate text-[1.75rem] font-extrabold leading-tight">{name ?? "Hi there"}</h1>
          <p className="truncate text-[14px] text-muted">{account.email}</p>
        </div>
        <PencilMascot name="account-mascot-phone" className="-my-2 h-24 w-auto shrink-0" />
      </header>

      {ACCOUNT_GROUPS.map((group) => (
        <nav key={group.title} aria-label={group.title} className="mt-4">
          <h2 className="pb-1 text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">{group.title}</h2>
          <ul className="divide-y divide-ink/10 border-b border-ink/10">
            {group.links.map((link) => {
              const row: Row = {
                href: link.href,
                label: link.label,
                preview: link.detail,
                ...live[link.href],
              };
              return (
                <li key={link.href}>
                  <Link href={row.href} className="flex items-center gap-3 py-3 active:bg-ink/4">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[16px] font-semibold">{row.label}</span>
                        {row.meta ? <span className="shrink-0 text-[12px] text-muted">{row.meta}</span> : null}
                      </span>
                      <span className="mt-0.5 flex items-baseline justify-between gap-3">
                        <span className={cn("truncate text-[14px]", row.previewTone === "pink" ? "font-semibold text-pink" : "text-muted")}>
                          {row.preview}
                        </span>
                        {row.note ? <span className="shrink-0 text-[12px] font-bold text-pink">{row.note}</span> : null}
                      </span>
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-ink/30" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ))}

      <div className="mt-6 border-y border-ink/10 py-3.5">
        <SignOutButton className="text-error hover:text-error" />
        <p className="text-[13px] text-muted">Your orders stay safe in your account.</p>
      </div>
    </div>
  );
}

function Greeting({ account, profile }: { account: Account; profile: ShopperProfile }) {
  const name = profile.fullName?.trim() || null;
  const first = name?.split(/\s+/)[0] ?? null;
  const since = new Intl.DateTimeFormat("en-ZA", {
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(account.createdAt));
  const missing = [!name && "your name", !profile.phone && "your mobile number"].filter(Boolean) as string[];

  return (
    <header className="group mascot-hello mt-4 lg:mt-6">
      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 pb-2">
          <p className="text-[14px] font-bold text-pink">Your account</p>
          <h1 className="type-display mt-2 text-[2.75rem] font-extrabold leading-[0.95] tracking-tight sm:text-[4rem]">
            {first ? `Hi, ${first}.` : "Hi there."}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink-soft">
            <span className="min-w-0 truncate">{account.email}</span>
            <span aria-hidden="true" className="text-ink/25">
              /
            </span>
            <span>Member since {since}</span>
            <span aria-hidden="true" className="text-ink/25">
              /
            </span>
            <Link href="/account/settings" className="font-semibold text-pink underline-offset-4 hover:underline">
              Edit details
            </Link>
          </p>
        </div>
        <PencilMascot name="account-mascot" className="-mb-3 hidden h-44 w-auto sm:block lg:h-52" />
      </div>
      {missing.length > 0 ? (
        <Link
          href="/account/settings"
          className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold text-pink underline-offset-4 hover:underline"
        >
          <span>Add {missing.join(" and ")}, and checkout fills itself in.</span>
          <ChevronRightIcon className="size-4 shrink-0" />
        </Link>
      ) : null}
    </header>
  );
}

async function LatestOrder({ order }: { order: ShopperOrder }) {
  const catalogue = await getCatalogue();
  const progress = progressOf(order);
  const items = order.lines.reduce((n, l) => n + l.qty, 0);
  const placed = new Intl.DateTimeFormat("en-ZA", {
    day: "numeric",
    month: "long",
    timeZone: "Africa/Johannesburg",
  }).format(new Date(order.placedAt));
  const unpaid = !order.paidAt && !order.cancelledAt;
  const thumbs = order.lines.slice(0, 4).map((line) => {
    const product = catalogue.findProduct(line.slug);
    const option = line.option ? product?.options?.values.find((o) => o.key === line.option) : undefined;
    return {
      key: `${line.slug}:${line.option ?? ""}`,
      name: line.name,
      image: line.option ? option?.image : product?.image,
    };
  });
  const tone =
    progress.status === "cancelled" || progress.status === "payment-failed"
      ? "text-error"
      : progress.status === "awaiting-payment"
        ? "text-warning"
        : progress.final
          ? "text-success"
          : "text-pink";

  return (
    <section aria-labelledby="latest-order" className="border-t border-ink/10 pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p id="latest-order" className="text-[14px] font-bold text-muted">
          Latest order <span className="text-ink tabular-nums">{order.id}</span>
        </p>
        <p className="text-[14px] text-muted">Placed {placed}</p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <h2 className={cn("type-display text-[1.875rem] font-extrabold leading-tight sm:text-[2.25rem]", tone)}>
            {ORDER_HEADLINES[progress.status]}
          </h2>
          <p className="mt-1.5 text-[15px] text-ink-soft">
            {items} {items === 1 ? "item" : "items"} · {formatRand(order.totalCents)} ·{" "}
            {order.method === "collect" ? "Collect in store" : "Courier delivery"}
          </p>
        </div>
        <ul className="flex -space-x-3" aria-label="In this order">
          {thumbs.map((t, i) => (
            <li
              key={t.key}
              title={t.name}
              className={cn(
                "relative size-16 overflow-hidden rounded-tile ring-2 ring-paper sm:size-[4.5rem]",
                TILE_TINTS[i % TILE_TINTS.length],
              )}
            >
              {t.image ? (
                <Image src={t.image} alt={t.name} fill sizes="72px" className="product-shot object-contain p-1.5" />
              ) : (
                <span className="sr-only">{t.name}</span>
              )}
            </li>
          ))}
          {order.lines.length > thumbs.length ? (
            <li className="relative flex size-16 bg-ink/6 ring-2 ring-paper items-center justify-center rounded-tile text-[14px] font-bold sm:size-[4.5rem]">
              +{order.lines.length - thumbs.length}
            </li>
          ) : null}
        </ul>
      </div>

      {order.paidAt && !order.cancelledAt ? (
        <ol
          aria-label="Order progress"
          className="mt-8 grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${progress.steps.length}, minmax(0, 1fr))`,
          }}
        >
          {progress.steps.map((step) => (
            <li key={step.status} aria-current={step.current ? "step" : undefined}>
              <span aria-hidden="true" className={cn("block h-1.5 rounded-full", step.done ? "bg-brand" : "bg-ink/10")} />
              <span
                className={cn(
                  "mt-2.5 block text-[12px] leading-snug sm:text-[13px]",
                  step.current ? "font-bold text-ink" : step.done ? "text-ink-soft" : "text-muted",
                )}
              >
                {step.label}
              </span>
              <span className="sr-only">{step.done ? "done" : "not yet"}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <ButtonLink href={unpaid ? `/checkout/pay/${order.id}` : `/orders/${order.id}`}>
          {unpaid ? (order.failedAt ? "Try paying again" : "Pay now") : "Track this order"}
        </ButtonLink>
        <Link href="/account/orders" className="text-[15px] font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline">
          All orders
        </Link>
      </div>
    </section>
  );
}

function Stat({ href, label, value }: { href: string; label: string; value: string }) {
  return (
    <li className="min-w-0">
      <Link
        href={href}
        className="group/stat block h-full py-5 pl-4 transition-colors hover:text-pink sm:py-6 sm:pl-7 [li:first-child_&]:pl-0"
      >
        <span className="block text-[13px] font-semibold text-muted">{label}</span>
        <span className="type-display mt-1 flex items-center gap-1 truncate text-[1.5rem] font-extrabold tabular-nums sm:text-[2rem]">
          {value}
          <ChevronRightIcon className="hidden size-5 shrink-0 text-muted transition-transform group-hover/stat:translate-x-0.5 sm:block" />
        </span>
      </Link>
    </li>
  );
}

function NoOrders() {
  return (
    <section className="border-t border-ink/10 pt-8">
      <h2 className="type-display text-[1.875rem] font-extrabold leading-tight">No orders yet</h2>
      <p className="mt-1.5 max-w-[48ch] text-[15px] text-ink-soft">When you order, you can follow it here, from payment to your door.</p>
      <ButtonLink href="/shop" className="mt-6">
        Start shopping
      </ButtonLink>
    </section>
  );
}

function GuestPitch() {
  return (
    <div className="mt-4 space-y-5 lg:mt-6">
      <section className="group mascot-hello grid grid-cols-1 items-end pt-5 lg:pt-0 gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-pink">Your account</p>
          <h1 className="type-display mt-2 text-[2rem] font-extrabold leading-[0.95] tracking-tight sm:text-[3.25rem]">
            Track orders, ask for returns.
          </h1>
          <p className="mt-4 max-w-[46ch] text-[15px] text-ink-soft">
            Sign in with a code we email you. No password, you stay signed in on this device, and your bag comes with you.
          </p>
          <ButtonLink href="/sign-in?next=/account" className="mt-7 h-14 px-8 text-[16px]">
            Sign in
          </ButtonLink>
        </div>
        <PencilMascot name="guest-mascot" className="hidden h-52 w-auto sm:block" />
      </section>
    </div>
  );
}

function OverviewLoading() {
  return (
    <div aria-busy="true" className="mt-4 lg:mt-6">
      <div className="h-[11rem] max-w-md animate-pulse">
        <div className="h-4 w-28 rounded-full bg-ink/8" />
        <div className="mt-4 h-14 w-64 rounded-2xl bg-ink/8" />
        <div className="mt-5 h-4 w-80 max-w-full rounded-full bg-ink/8" />
      </div>
      <div className="mt-10 h-80 animate-pulse rounded-tile bg-ink/5" />
    </div>
  );
}
