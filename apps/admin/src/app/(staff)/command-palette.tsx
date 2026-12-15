"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BoxIcon, PeopleIcon, PlusIcon, PriceTagIcon, SearchIcon, ShelvesIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import type { Badge, NavGroup } from "@/lib/nav";
import { ICONS, Sticker } from "./nav-parts";

type Command = { id: string; label: string; hint?: string; href: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; badge?: Badge; keywords?: string };

/**
 * Ctrl/⌘ K: jump anywhere by typing. Sections, quick actions, an order by its number, and a search
 * of products, customers, stock or orders, each offered only if this person can open that page.
 */
export function CommandPalette({ open, onClose, groups, badges }: { open: boolean; onClose: () => void; groups: NavGroup[]; badges: Record<string, Badge> }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  const can = new Set(groups.flatMap((g) => g.items.map((i) => i.href)));
  const q = query.trim();
  const words = q.toLowerCase();

  const sections: Command[] = groups.flatMap((g) =>
    g.items.map((i) => ({ id: i.href, label: i.label, hint: g.label || undefined, href: i.href, icon: ICONS[i.icon], badge: badges[i.href], keywords: i.keywords })),
  );
  const actions = ([
    can.has("/products") ? { id: "new-product", label: "New product", hint: "Action", href: "/products/new", icon: PlusIcon, keywords: "add create" } : null,
    can.has("/stock") ? { id: "low", label: "What's running low", hint: "Action", href: "/stock?show=low", icon: ShelvesIcon, keywords: "reorder out of stock" } : null,
    can.has("/orders") ? { id: "unpaid", label: "Orders waiting for payment", hint: "Action", href: "/orders?status=unpaid", icon: BoxIcon, keywords: "unpaid awaiting" } : null,
  ] as (Command | null)[]).filter((c): c is Command => c !== null);

  const matches = (c: Command) => !words || `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""}`.toLowerCase().includes(words);
  const found: Command[] = [...sections, ...actions].filter(matches);

  if (q) {
    const order = /^(?:AS-?)?(\d{4,8})$/i.exec(q);
    if (order && can.has("/orders")) found.unshift({ id: "order", label: `Open order AS-${order[1]}`, href: `/orders/AS-${order[1]}`, icon: BoxIcon });
    const term = encodeURIComponent(q.slice(0, 60));
    if (can.has("/products")) found.push({ id: "sp", label: `Search products for “${q}”`, href: `/products?q=${term}`, icon: PriceTagIcon });
    if (can.has("/customers")) found.push({ id: "sc", label: `Search customers for “${q}”`, href: `/customers?q=${term}`, icon: PeopleIcon });
    if (can.has("/stock")) found.push({ id: "ss", label: `Search stock for “${q}”`, href: `/stock?q=${term}`, icon: ShelvesIcon });
    if (can.has("/orders")) found.push({ id: "so", label: `Search orders for “${q}”`, href: `/orders?status=all&q=${term}`, icon: BoxIcon });
  }
  const selected = Math.min(index, Math.max(0, found.length - 1));

  const go = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    setQuery("");
    setIndex(0);
    router.push(c.href);
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      aria-label="Search the admin"
      className="palette m-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-ink/10 bg-paper p-0 text-ink shadow-lift backdrop:bg-ink/30"
    >
      <div className="flex items-center gap-3 border-b border-ink/10 px-4">
        <SearchIcon className="size-5 text-muted" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, found.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(found[selected]);
            }
          }}
          placeholder="Go to a page, an order number, or search…"
          aria-label="Search the admin"
          aria-controls="palette-results"
          aria-activedescendant={found[selected] ? `cmd-${found[selected].id}` : undefined}
          role="combobox"
          aria-expanded="true"
          className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted"
        />
        <kbd className="rounded-[5px] border border-ink/10 px-1.5 text-[11px] font-semibold text-muted">Esc</kbd>
      </div>
      <ul id="palette-results" role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto p-2">
        {found.length === 0 ? <li className="px-3 py-6 text-center text-[14px] text-muted">Nothing matches “{q}”.</li> : null}
        {found.map((c, i) => {
          const Icon = c.icon;
          return (
            <li
              key={c.id}
              id={`cmd-${c.id}`}
              role="option"
              aria-selected={i === selected}
              onMouseMove={() => setIndex(i)}
              onClick={() => go(c)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === selected && "bg-ink/[0.06]")}
            >
              <Icon className={cn("size-[18px] shrink-0", i === selected ? "text-pink" : "text-ink-soft")} strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{c.label}</span>
              {c.badge ? <Sticker badge={c.badge} /> : null}
              {c.hint ? <span className="text-[12px] text-muted">{c.hint}</span> : null}
            </li>
          );
        })}
      </ul>
      <p className="flex gap-4 border-t border-ink/10 px-4 py-2.5 text-[12px] text-muted">
        <span>
          <kbd className="font-semibold">↑↓</kbd> move
        </span>
        <span>
          <kbd className="font-semibold">Enter</kbd> open
        </span>
        <span>Type an order number, like 100017, to open it</span>
      </p>
    </dialog>
  );
}
