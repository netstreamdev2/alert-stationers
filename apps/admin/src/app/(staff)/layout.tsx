import { cookies } from "next/headers";
import { ROLE_NAMES } from "@/lib/admin";
import { ALL_HREFS, GROUP_KEYS, navBadges, navFor } from "@/lib/nav";
import { requireStaff } from "@/lib/staff";
import { Sidebar } from "./sidebar";

/** A cookie list, kept only if every value is one we know (the sidebar writes them; anyone could edit them). */
function list(raw: string | undefined, allowed: Set<string>): string[] {
  if (!raw) return [];
  return decodeURIComponent(raw)
    .split(",")
    .filter((v) => allowed.has(v))
    .slice(0, 20);
}

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const [store, badges] = await Promise.all([cookies(), navBadges(staff.role)]);
  const groups = navFor(staff.role);
  const visible = new Set(groups.flatMap((g) => g.items.map((i) => i.href)));
  return (
    <div className="flex min-h-dvh flex-col bg-paper lg:flex-row">
      <Sidebar
        groups={groups}
        badges={badges}
        pins={list(store.get("admin-pins")?.value, ALL_HREFS).filter((h) => visible.has(h))}
        collapsed={list(store.get("admin-collapsed")?.value, GROUP_KEYS)}
        staff={{ name: staff.displayName, email: staff.email, role: ROLE_NAMES[staff.role] }}
        storeUrl={process.env.WEB_ORIGIN ?? "http://localhost:3000"}
      />
      <main id="main" className="min-w-0 flex-1">
        {children}
      </main>
    </div>
  );
}
