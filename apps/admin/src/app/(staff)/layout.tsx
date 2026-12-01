import Image from "next/image";
import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { signOut } from "../actions";
import { NavLink } from "./nav-link";

const roleNames = {
  owner: "Owner",
  content_editor: "Content editor",
  stock_manager: "Stock manager",
  order_handler: "Orders",
} as const;

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  return (
    <div className="flex min-h-dvh flex-col bg-paper lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 bg-contrast px-4 py-4 text-on-contrast lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:py-6">
        <Link href="/" className="flex items-center gap-3 rounded-xl px-2 py-1">
          <Image src="/brand/logo-badge.svg" alt="" width={36} height={36} />
          <span className="leading-tight">
            <span className="block text-[14px] font-bold">Alert Stationers</span>
            <span className="type-accent block text-[15px] text-pink-bright">admin</span>
          </span>
        </Link>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
          <NavLink href="/" exact>
            Overview
          </NavLink>
          <NavLink href="/content/home">Home page</NavLink>
          <span className="px-3 py-2 text-[14px] text-contrast-muted/70" title="Coming next">
            Stock <span className="text-[11px] uppercase tracking-wider">· soon</span>
          </span>
          <span className="px-3 py-2 text-[14px] text-contrast-muted/70" title="Coming next">
            Orders <span className="text-[11px] uppercase tracking-wider">· soon</span>
          </span>
        </nav>
        <div className="mt-auto hidden border-t border-on-contrast/15 pt-4 lg:block">
          <p className="truncate text-[14px] font-semibold">{staff.displayName}</p>
          <p className="text-[12px] text-contrast-muted">{roleNames[staff.role]}</p>
          <form action={signOut} className="mt-3">
            <button className="text-[13px] font-semibold text-contrast-muted underline-offset-4 hover:text-on-contrast hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1">
        {children}
      </main>
    </div>
  );
}
