"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export function NavLink({ href, exact = false, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const active = exact ? path === href : path.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "whitespace-nowrap rounded-xl px-3 py-2 text-[14px] font-semibold transition-colors",
        active ? "bg-on-contrast text-contrast" : "text-contrast-muted hover:bg-on-contrast/10 hover:text-on-contrast",
      )}
    >
      {children}
    </Link>
  );
}
