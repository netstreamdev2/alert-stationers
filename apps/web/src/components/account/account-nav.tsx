"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { ACCOUNT_GROUPS } from "./account-sections";
import { SignOutButton } from "./sign-out-button";

const item = "block rounded-full px-4 py-2 text-[15px] transition-colors duration-200";

/** The account sidebar on wide screens, straight on the page. On phones the overview page is the list instead. */
export function AccountNav() {
  return <AccountNavList pathname={usePathname()} />;
}

/** The sidebar for a given path; with an empty path (before an order page knows its URL) nothing is highlighted. */
export function AccountNavList({ pathname }: { pathname: string }) {
  const isCurrent = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`) || (href === "/account/orders" && pathname.startsWith("/orders/"));
  return (
    <nav aria-label="Your account">
      <Link
        href="/account"
        aria-current={pathname === "/account" ? "page" : undefined}
        className={cn(item, "font-semibold", pathname === "/account" ? "bg-ink text-paper" : "text-ink hover:bg-ink/6")}
      >
        Overview
      </Link>
      {ACCOUNT_GROUPS.map((group) => (
        <div key={group.title} className="mt-4 border-t border-ink/8 pt-4">
          <h2 className="px-4 text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">{group.title}</h2>
          <ul className="mt-1.5 space-y-0.5">
            {group.links.map((link) => {
              const current = isCurrent(link.href);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(item, current ? "bg-ink font-semibold text-paper" : "text-ink-soft hover:bg-ink/6 hover:text-ink")}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="mt-5 border-t border-ink/8 px-4 pb-1 pt-4">
        <SignOutButton />
      </div>
    </nav>
  );
}
