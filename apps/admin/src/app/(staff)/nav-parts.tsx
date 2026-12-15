"use client";

import type { ComponentType, SVGProps } from "react";
import {
  AislesIcon,
  BadgeIcon,
  BoxIcon,
  CardIcon,
  CheckIcon,
  HistoryIcon,
  HomeIcon,
  LayoutIcon,
  ListCheckIcon,
  PeopleIcon,
  PriceTagIcon,
  ScanIcon,
  ShelvesIcon,
  SlidersIcon,
  StoreIcon,
  TruckIcon,
  UploadIcon,
} from "@/components/icons";
import { cn } from "@/lib/cn";
import type { Badge, IconName } from "@/lib/nav";

export const ICONS: Record<IconName, ComponentType<SVGProps<SVGSVGElement>>> = {
  home: HomeIcon,
  box: BoxIcon,
  card: CardIcon,
  people: PeopleIcon,
  tag: PriceTagIcon,
  shelves: ShelvesIcon,
  aisles: AislesIcon,
  truck: TruckIcon,
  list: ListCheckIcon,
  upload: UploadIcon,
  layout: LayoutIcon,
  badge: BadgeIcon,
  sliders: SlidersIcon,
  history: HistoryIcon,
  store: StoreIcon,
  scan: ScanIcon,
};

const TONES: Record<Badge["tone"], string> = {
  red: "bg-error text-surface",
  amber: "bg-warning text-surface",
  flash: "badge-flash bg-warning text-surface",
  green: "bg-success text-surface",
  ink: "bg-ink text-paper",
  muted: "bg-ink/[0.08] text-ink-soft",
};

/** A crisp rectangular sticker, like the store's product tags. Its words are for screen readers and the tooltip. */
export function Sticker({ badge }: { badge: Badge }) {
  return (
    <span
      title={badge.label}
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[4px] px-1.5 text-[11px] font-extrabold tabular-nums leading-none",
        TONES[badge.tone],
      )}
    >
      {badge.text ? <span aria-hidden="true">{badge.text}</span> : <CheckIcon className="size-3.5" strokeWidth={3} />}
      <span className="sr-only">{badge.label}</span>
    </span>
  );
}
