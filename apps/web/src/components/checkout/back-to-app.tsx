"use client";

import { useEffect } from "react";
import { ArrowRightIcon } from "@/components/icons";

/**
 * Takes the shopper back to their order in the app, straight away when `auto` is set. Some browsers
 * only open an app after a tap, so the button is always there too.
 */
export function BackToApp({ href, auto = false }: { href: string; auto?: boolean }) {
  useEffect(() => {
    if (auto) window.location.assign(href);
  }, [auto, href]);

  return (
    <a
      href={href}
      className="group flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink text-[16px] font-semibold text-paper transition-[background-color,transform] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98]"
    >
      Back to the app
      <ArrowRightIcon className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" />
    </a>
  );
}
