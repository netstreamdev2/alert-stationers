"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, CloseIcon, ExternalIcon, MenuIcon, MoreIcon, SearchIcon, SignOutIcon, StarIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import type { Badge, NavGroup, NavItem } from "@/lib/nav";
import { browserDb } from "@/lib/supabase/browser";
import { signOut } from "../actions";
import { CommandPalette } from "./command-palette";
import { ICONS, Sticker } from "./nav-parts";


const YEAR = 60 * 60 * 24 * 365;
function remember(name: string, values: string[]) {
  document.cookie = `${name}=${encodeURIComponent(values.join(","))}; path=/; max-age=${YEAR}; samesite=lax`;
}

export interface SidebarProps {
  groups: NavGroup[];
  badges: Record<string, Badge>;
  pins: string[];
  collapsed: string[];
  staff: { name: string; email: string; role: string };
  storeUrl: string;
}

/**
 * The admin's sidebar: pinned favourites, collapsible groups, and live badges that say where work is
 * waiting. Flat on paper with a rule beside it; on phones it slides in from a menu button.
 */
export function Sidebar(props: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  // Close the phone menu when a link is followed.
  if (openedAt !== pathname) {
    setOpenedAt(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <LiveBadges />
      {/* Phones and tablets: a slim bar with the menu and search. */}
      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-ink/10 bg-paper/90 px-3 backdrop-blur-xl lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open the menu" aria-expanded={open} className="grid size-10 place-items-center rounded-xl hover:bg-ink/5">
          <MenuIcon className="size-5" />
        </button>
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2">
          <Image src="/brand/logo-badge.svg" alt="" width={28} height={28} />
          <span className="truncate text-[15px] font-bold">Admin</span>
        </Link>
        <button type="button" onClick={() => setPalette(true)} aria-label="Search the admin" className="grid size-10 place-items-center rounded-xl hover:bg-ink/5">
          <SearchIcon className="size-5" />
        </button>
      </div>

      <aside className="hidden shrink-0 border-r border-ink/10 lg:sticky lg:top-0 lg:block lg:h-dvh lg:w-[17.5rem]">
        <SidebarBody {...props} onSearch={() => setPalette(true)} />
      </aside>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close the menu" className="sheet-fade absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <div className="sheet-in absolute inset-y-0 left-0 w-[min(19rem,88vw)] bg-paper shadow-lift">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close the menu" className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-xl hover:bg-ink/5">
              <CloseIcon className="size-5" />
            </button>
            <SidebarBody {...props} onSearch={() => setPalette(true)} />
          </div>
        </div>
      ) : null}

      <CommandPalette open={palette} onClose={() => setPalette(false)} groups={props.groups} badges={props.badges} />
    </>
  );
}

function SidebarBody({ groups, badges, pins: initialPins, collapsed: initialCollapsed, staff, storeUrl, onSearch }: SidebarProps & { onSearch: () => void }) {
  const pathname = usePathname();
  const [pins, setPins] = useState(initialPins);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const items = groups.flatMap((g) => g.items);
  const pinned = pins.map((href) => items.find((i) => i.href === href)).filter((i): i is NavItem => Boolean(i));
  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const [mac, setMac] = useState(false);
  useEffect(() => {
    // Read after hydration so the server and first client render agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- platform is only known in the browser
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  const togglePin = (href: string) => {
    const next = pins.includes(href) ? pins.filter((p) => p !== href) : [...pins, href];
    setPins(next);
    remember("admin-pins", next);
  };
  const toggleGroup = (key: string) => {
    const next = collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key];
    setCollapsed(next);
    remember("admin-collapsed", next);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 pb-3 pt-4">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl">
          <Image src="/brand/logo-badge.svg" alt="" width={38} height={38} className="shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[15px] font-extrabold">Alert Stationers</span>
            <span className="block truncate text-[12px] text-muted">Admin · {staff.role}</span>
          </span>
        </Link>
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={onSearch}
          className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-ink/15 bg-surface/70 px-3 text-left text-[14px] text-muted transition-colors hover:border-ink/30"
        >
          <SearchIcon className="size-[18px]" />
          <span className="flex-1">Search…</span>
          <kbd className="rounded-[5px] border border-ink/10 px-1.5 font-sans text-[11px] font-semibold text-muted">{mac ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
      </div>

      <nav aria-label="Admin" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {pinned.length > 0 ? (
          <div className="pt-3">
            <GroupHeading label="Pinned" />
            <ul className="mt-1 space-y-0.5">
              {pinned.map((item) => (
                <Row key={item.href} item={item} badge={badges[item.href]} active={isActive(item)} pinned onPin={togglePin} />
              ))}
            </ul>
          </div>
        ) : null}
        {groups.map((g) => {
          const shut = collapsed.includes(g.key);
          const shown = shut ? g.items.filter(isActive) : g.items;
          const waiting = shut ? g.items.map((i) => badges[i.href]).find((b) => b && (b.tone === "flash" || b.tone === "red")) : undefined;
          return (
            <div key={g.key} className={g.label ? "pt-4" : "pt-1"}>
              {g.label ? (
                <button type="button" onClick={() => toggleGroup(g.key)} aria-expanded={!shut} className="group/head flex w-full items-center gap-2 rounded-lg px-3 py-1.5">
                  <span className="flex-1 text-left text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">{g.label}</span>
                  {waiting ? <Sticker badge={waiting} /> : null}
                  <ChevronDownIcon className={cn("size-4 text-muted transition-transform duration-200 group-hover/head:text-ink", shut && "-rotate-90")} />
                </button>
              ) : null}
              <ul className="mt-0.5 space-y-0.5">
                {shown.map((item) => (
                  <Row key={item.href} item={item} badge={badges[item.href]} active={isActive(item)} pinned={pins.includes(item.href)} onPin={togglePin} />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <UserMenu staff={staff} storeUrl={storeUrl} />
    </div>
  );
}

function GroupHeading({ label }: { label: string }) {
  return <p className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">{label}</p>;
}

function Row({ item, badge, active, pinned, onPin }: { item: NavItem; badge?: Badge; active: boolean; pinned: boolean; onPin: (href: string) => void }) {
  const Icon = ICONS[item.icon];
  return (
    <li className={cn("group/row relative flex items-center rounded-xl transition-colors", active ? "bg-ink/[0.07]" : "hover:bg-ink/[0.04]")}>
      <Link href={item.href} aria-current={active ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-3 pr-1 text-[14.5px]">
        <Icon className={cn("size-[19px] shrink-0 transition-colors", active ? "text-pink" : "text-ink-soft group-hover/row:text-ink")} strokeWidth={1.8} />
        <span className={cn("min-w-0 flex-1 truncate", active ? "font-bold" : "font-medium")}>{item.label}</span>
        {badge ? <Sticker badge={badge} /> : null}
      </Link>
      <span className="relative mr-1.5 flex">
        <button
          type="button"
          onClick={() => onPin(item.href)}
          aria-pressed={pinned}
          aria-label={pinned ? `Unpin ${item.label}` : `Pin ${item.label} to the top`}
          className={cn(
            "peer grid size-7 place-items-center rounded-lg transition-[opacity,color] hover:bg-ink/5 focus-visible:opacity-100",
            pinned ? "text-warning" : "text-muted opacity-0 group-hover/row:opacity-100",
          )}
        >
          <StarIcon className="size-[17px]" fill={pinned ? "currentColor" : "none"} strokeWidth={1.8} />
        </button>
        <span
          role="presentation"
          className="pointer-events-none absolute bottom-full right-0 z-20 mb-1.5 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12px] font-semibold text-paper opacity-0 transition-opacity delay-300 peer-hover:opacity-100 peer-focus-visible:opacity-100"
        >
          {pinned ? "Unpin" : "Pin to the top"}
        </span>
      </span>
    </li>
  );
}

function UserMenu({ staff, storeUrl }: { staff: SidebarProps["staff"]; storeUrl: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative border-t border-ink/10 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[14px] font-bold">{staff.name}</p>
          <p className="truncate text-[12px] text-muted">{staff.email}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="Your account"
          className="grid size-9 place-items-center rounded-xl text-muted hover:bg-ink/5 hover:text-ink"
        >
          <MoreIcon className="size-5" />
        </button>
      </div>
      {open ? (
        <div role="menu" className="absolute bottom-full right-3 z-30 mb-1 w-56 rounded-xl border border-ink/10 bg-surface p-1.5 shadow-lift">
          <a role="menuitem" href={storeUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-semibold hover:bg-ink/5">
            <ExternalIcon className="size-4" /> Open the store
          </a>
          <form action={signOut}>
            <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] font-semibold text-error hover:bg-error/10">
              <SignOutIcon className="size-4" /> Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Keeps the badges current without polling: the database pushes order changes over Realtime (with
 * the staff member's own permissions), and the counts refresh when the tab comes back into view.
 */
function LiveBadges() {
  const router = useRouter();
  useEffect(() => {
    const db = browserDb();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = Date.now();
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        last = Date.now();
        router.refresh();
      }, 600);
    };
    const channel = db.channel("staff-nav").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh).subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > 60_000) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void db.removeChannel(channel);
    };
  }, [router]);
  return null;
}
