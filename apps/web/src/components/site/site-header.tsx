import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { HeartIcon, SchoolListIcon, UserIcon } from "@/components/icons";
import { currentAccount } from "@/lib/account";
import { readBag } from "@/lib/bag-store";
import { cn } from "@/lib/cn";
import { BagLink } from "./bag-link";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { getCatalogue } from "@/lib/catalogue";
import { aisleLinks as toAisleLinks } from "./nav-links";
import { SearchForm } from "./search-form";

function IconLink({
  href,
  label,
  onPhones = true,
  className,
  children,
}: {
  href: string;
  label: string;
  /** False hides the icon below the sm breakpoint (it lives in the menu there). */
  onPhones?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        onPhones ? "inline-flex" : "hidden sm:inline-flex",
        "size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-ink/6",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/**
 * The account link: "Sign in" for visitors and guests, "Account" once signed in. A plain icon and
 * word, like any serious store; on phones just the icon.
 */
async function HeaderAccount() {
  const account = await currentAccount();
  return <AccountLink signedIn={Boolean(account)} />;
}

/** signedIn null: still loading, so no word yet (never a wrong "Sign in" flash). */
function AccountLink({ signedIn }: { signedIn: boolean | null }) {
  return (
    <Link
      href={signedIn === false ? "/sign-in?next=/account" : "/account"}
      aria-label={signedIn === false ? "Sign in" : "Your account"}
      className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-2.5 text-[14px] font-semibold text-ink transition-colors hover:bg-ink/6 lg:px-3.5"
    >
      <UserIcon className="size-6" />
      <span aria-hidden="true" className="hidden lg:inline">
        {signedIn === null ? "" : signedIn ? "Account" : "Sign in"}
      </span>
    </Link>
  );
}

async function HeaderBag() {
  const count = (await readBag()).reduce((sum, line) => sum + line.qty, 0);
  return <BagLink count={count} />;
}

/**
 * Rendered as siblings (not one wrapper) so the main bar can stay sticky for the whole page
 * while the search row and aisle chips scroll away.
 */
export async function SiteHeader() {
  const aisleLinks = toAisleLinks((await getCatalogue()).categories);
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur-xl">
        <div className="shell flex h-16 items-center gap-2 lg:h-[76px] lg:gap-8">
          <MobileNav aisleLinks={aisleLinks} />
          <Logo preload />
          <SearchForm id="search-desktop" className="hidden max-w-[560px] flex-1 lg:flex" />
          <nav aria-label="Account and bag" className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
            {/* Who's signed in reads the session cookie, so it streams in after the shell. */}
            <Suspense fallback={<AccountLink signedIn={null} />}>
              <HeaderAccount />
            </Suspense>
            <IconLink href="/wishlist" label="Wishlist" onPhones={false}>
              <HeartIcon />
            </IconLink>
            {/* The bag reads the shopper's cookie, so it streams in; the empty bag shows first. */}
            <Suspense fallback={<BagLink count={0} />}>
              <HeaderBag />
            </Suspense>
          </nav>
        </div>
      </header>

      <div data-shop-subnav className="shell pt-3 lg:hidden">
        <SearchForm id="search-mobile" className="flex" />
      </div>

      <nav data-shop-subnav aria-label="Aisles" className="shell">
        <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <li className="shrink-0">
            <Link
              href="/specials"
              className="inline-flex h-9 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-on-brand transition-transform active:scale-[0.97]"
            >
              Specials
            </Link>
          </li>
          <li className="shrink-0">
            <Link
              href="/school-lists"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-contrast px-4 text-sm font-semibold text-on-contrast transition-transform active:scale-[0.97]"
            >
              <SchoolListIcon className="size-4" />
              School lists
            </Link>
          </li>
          {aisleLinks.map((link) => (
            <li key={link.href} className="shrink-0">
              <Link
                href={link.href}
                className="inline-flex h-9 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-line-strong active:scale-[0.97]"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
