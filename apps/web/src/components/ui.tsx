import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { ArrowRightIcon, ArrowUpRightIcon, ChevronRightIcon, PulseIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

const buttonBase =
  "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-[transform,background-color,box-shadow] duration-200 ease-glide hover:-translate-y-px active:translate-y-0 active:scale-[0.98]";

/** Pill buttons. Ink is the primary action; "inverse" sits on ink surfaces, "on-brand" on pink. */
const buttonVariants = {
  ink: "bg-ink text-paper hover:bg-ink-soft hover:shadow-lift",
  inverse: "bg-on-contrast text-contrast hover:shadow-lift",
  "on-brand": "bg-on-brand text-brand hover:shadow-lift",
  outline: "border border-line-strong bg-surface text-ink hover:border-ink",
  "ghost-on-contrast": "text-on-contrast ring-1 ring-inset ring-on-contrast/25 hover:bg-on-contrast/10",
} as const;

export function ButtonLink({
  variant = "ink",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: keyof typeof buttonVariants }) {
  return <Link className={cn(buttonBase, buttonVariants[variant], className)} {...props} />;
}

const tagTones = {
  ink: "bg-ink text-paper",
  brand: "bg-brand text-on-brand",
  muted: "bg-surface text-muted",
  glass: "bg-surface/90 text-ink backdrop-blur",
} as const;

/** A crisp rectangular sticker, like a price tag, for product states. Never a dot-in-a-pill. */
export function Tag({ tone, children, className }: { tone: keyof typeof tagTones; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11px] font-bold uppercase tracking-[0.06em] tabular-nums",
        tagTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const labelTones = {
  muted: "text-muted",
  pink: "text-pink",
  "on-contrast": "text-pink-bright",
  "on-brand": "text-on-brand",
} as const;

/** A typographic label: small caps behind a short ruled line (or an icon). No container. */
export function Label({
  children,
  tone = "muted",
  icon,
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof labelTones;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("eyebrow flex items-center gap-2.5", labelTones[tone], className)}>
      {icon ?? <span aria-hidden="true" className="h-px w-6 shrink-0 bg-current" />}
      {children}
    </p>
  );
}

/** "Live" marker: a pulse line that draws itself, instead of a status dot. */
export function LiveLabel({ children = "Live stock", className }: { children?: ReactNode; className?: string }) {
  return (
    <Label tone="pink" className={className} icon={<PulseIcon className="pulse-line size-[18px] shrink-0" strokeWidth={2} />}>
      {children}
    </Label>
  );
}

const arrowTones = {
  surface: "bg-surface text-ink",
  paper: "bg-paper text-ink",
  "on-brand": "bg-on-brand text-brand",
} as const;

/** Decorative corner arrow; turns to point right when its group is hovered. */
export function ArrowCircle({ className, tone = "surface" }: { className?: string; tone?: keyof typeof arrowTones }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-transform duration-300 ease-snap group-hover:rotate-45",
        arrowTones[tone],
        className,
      )}
    >
      <ArrowUpRightIcon className="size-[18px]" />
    </span>
  );
}

export function Breadcrumbs({ trail }: { trail: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
        {trail.map((crumb, index) => (
          <li key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <ChevronRightIcon className="size-3.5" /> : null}
            {crumb.href ? (
              <Link href={crumb.href} className="transition-colors hover:text-pink">
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="font-semibold text-ink">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  href,
  linkLabel,
}: {
  id: string;
  eyebrow?: string;
  title: ReactNode;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        {eyebrow ? <Label>{eyebrow}</Label> : null}
        <h2 id={id} className="type-display mt-3 text-[2rem] font-extrabold leading-none sm:text-[2.5rem]">
          {title}
        </h2>
      </div>
      {href && linkLabel ? (
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1.5 rounded-full py-2 text-sm font-semibold text-ink transition-colors hover:text-pink"
        >
          {linkLabel}
          <ArrowRightIcon className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      ) : null}
    </div>
  );
}

/**
 * A soft wash of brand tints behind a page, for frosted-glass panels to blur. Static (nothing
 * moves), decorative only, and the tints have their own dark-mode values.
 */
export function Ambient({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 top-0 -z-10 h-[46rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]", className)}>
      <span className="absolute -left-32 -top-24 size-[34rem] rounded-full bg-tint-blush opacity-45 blur-3xl" />
      <span className="absolute right-[-8rem] top-10 size-[30rem] rounded-full bg-tint-sky opacity-45 blur-3xl" />
      <span className="absolute left-1/3 top-64 size-[26rem] rounded-full bg-tint-butter opacity-35 blur-3xl" />
      <span className="absolute right-1/4 top-[26rem] size-[18rem] rounded-full bg-pink-tint opacity-30 blur-3xl" />
    </div>
  );
}
