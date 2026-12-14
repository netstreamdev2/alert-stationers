import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { Breadcrumbs } from "@/components/ui";

/**
 * A phone screen's app bar, pinned under the site header: back, and the screen's name. Render it as a
 * direct child of the page (not inside a short <header>) so it stays pinned for the whole page.
 */
export function PhoneBar({
  title,
  back = { href: "/account", label: "Back to your account" },
  titleIsHeading = true,
}: {
  title: string;
  back?: { href: string; label: string };
  /** False when the page has its own visible <h1> on phones. */
  titleIsHeading?: boolean;
}) {
  const Title = titleIsHeading ? "h1" : "p";
  return (
    <div className="sticky top-16 z-30 -mx-4 flex h-14 items-center gap-1 border-b border-ink/10 bg-paper/90 px-2 backdrop-blur-xl sm:-mx-6 sm:px-4 lg:hidden">
      <Link href={back.href} aria-label={back.label} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-ink/6">
        <ArrowLeftIcon className="size-5" />
      </Link>
      <Title className="min-w-0 truncate text-[17px] font-bold">{title}</Title>
    </div>
  );
}

/**
 * The top of every account page. Phones get an app bar pinned under the site header: back to the
 * account list, and the section's name. Wide screens get breadcrumbs, a pink eyebrow and a big heading.
 */
export function AccountHeader({
  title,
  accent,
  lead,
  eyebrow = "Your account",
  short,
}: {
  title: string;
  accent?: string;
  lead?: ReactNode;
  eyebrow?: string;
  /** The section's plain name for the phone bar, when the heading is a phrase. */
  short?: string;
}) {
  const heading = accent ? `${title} ${accent}` : title;
  return (
    <>
      <PhoneBar title={short ?? heading} />
      <header>
        <div className="hidden lg:block">
          <Breadcrumbs trail={[{ href: "/", label: "Home" }, { href: "/account", label: "Account" }, { label: title }]} />
          <p className="mt-6 text-[14px] font-bold text-pink">{eyebrow}</p>
          <h1 className="type-display mt-2 text-[3rem] font-extrabold leading-none">{heading}</h1>
        </div>
        {lead ? <p className="mt-4 max-w-[60ch] text-[14px] text-ink-soft lg:mt-3 lg:text-[15px]">{lead}</p> : null}
      </header>
    </>
  );
}

/** A section that isn't switched on yet: what it will do, said plainly, never a fake form. */
export function ComingSoon({ title, points, children }: { title: string; points?: readonly string[]; children?: ReactNode }) {
  return (
    <section className="mt-8 border-t border-ink/10 pt-7">
      <p className="text-[14px] font-bold text-pink">Coming next</p>
      <h2 className="type-display mt-2 text-[1.5rem] font-extrabold">{title}</h2>
      {points ? (
        <ul className="mt-4 space-y-2.5">
          {points.map((point) => (
            <li key={point} className="flex gap-3 text-[15px] text-ink-soft">
              <span aria-hidden="true" className="font-bold text-pink">
                —
              </span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </section>
  );
}

/** Placeholder while an account page's data streams in. */
export function AccountLoading({ tall = false }: { tall?: boolean }) {
  return <div aria-busy="true" className={tall ? "mt-8 h-96 animate-pulse rounded-tile bg-ink/5" : "mt-8 h-48 animate-pulse rounded-tile bg-ink/5"} />;
}
