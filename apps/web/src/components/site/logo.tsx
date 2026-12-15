import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Header lockup: the client's badge (brand/derived/logo-badge.svg) plus a readable wordmark,
 * because the badge's own lettering is too small to read at header size.
 * Replace with an approved horizontal lockup when one exists (see ASSET-BRIEF §2.2).
 */
export function Logo({
  className,
  preload = false,
  tone = "paper",
  linked = true,
}: {
  className?: string;
  preload?: boolean;
  /** "contrast" on ink surfaces: the typed wordmark turns light. The client's badge is never recoloured. */
  tone?: "paper" | "contrast";
  /** False where leaving the page would lose the shopper's place, like while paying. */
  linked?: boolean;
}) {
  const shape = cn("inline-flex shrink-0 items-center gap-2.5 rounded-full", className);
  const lockup = (
    <>
      <Image
        src="/brand/logo-badge.svg"
        alt=""
        width={48}
        height={48}
        preload={preload}
        className="size-10 sm:size-11 lg:size-12"
      />
      <span aria-hidden="true" className="type-display text-[1rem] font-extrabold italic leading-[0.9]">
        <span className={cn("block", tone === "contrast" ? "text-pink-bright" : "text-pink")}>ALERT</span>
        <span className={cn("block", tone === "contrast" ? "text-on-contrast" : "text-ink")}>STATIONERS</span>
      </span>
    </>
  );
  return linked ? (
    <Link href="/" aria-label="Alert Stationers, home" className={shape}>
      {lockup}
    </Link>
  ) : (
    <span role="img" aria-label="Alert Stationers" className={shape}>
      {lockup}
    </span>
  );
}
