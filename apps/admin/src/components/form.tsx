import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Plain, server-rendered form parts for the admin's back-office pages. Fields are uncontrolled and
 * named, so a form posts straight to a server action. Each label wraps its control, so no ids are needed.
 */

export const inputClass =
  "mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] text-ink placeholder:text-muted/70 transition-[border-color,box-shadow] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25";

export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="text-[13px] font-semibold">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-[12px] text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function MoneyInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <span className="relative mt-1.5 block">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[15px] text-muted">R</span>
      <input inputMode="decimal" className={cn(inputClass, "mt-0 pl-8 tabular-nums", className)} {...props} />
    </span>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto resize-y py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn(inputClass, "pr-9", className)} {...props}>
      {children}
    </select>
  );
}

export function Checkbox({ label, hint, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" {...props} />
      <span>
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint ? <span className="block text-[12px] text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

/** A titled block of a form: the title and a line of help on the left, the fields on the right. Flat, ruled. */
export function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-5 border-t border-line py-7 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <h2 className="text-[15px] font-bold">{title}</h2>
        {description ? <p className="mt-1 text-[13px] text-muted">{description}</p> : null}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

export function Row({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cn("grid grid-cols-1 gap-4", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3", cols === 4 && "sm:grid-cols-2 lg:grid-cols-4")}>
      {children}
    </div>
  );
}

/** The top of every admin page. */
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-pink">{eyebrow}</p>
        <h1 className="type-display mt-1 text-[2rem] font-extrabold leading-tight">{title}</h1>
        {description ? <p className="mt-2 max-w-[70ch] text-[14px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={cn("mx-auto px-5 py-8 lg:px-10 lg:py-12", wide ? "max-w-7xl" : "max-w-5xl")}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mt-8 border-y border-line py-10 text-center">
      <p className="text-[17px] font-bold">{title}</p>
      {children ? <div className="mt-2 text-[14px] text-muted">{children}</div> : null}
    </div>
  );
}

/** A status word, typographic: no pill, no dot. */
export function Status({ tone, children }: { tone: "good" | "warn" | "bad" | "muted" | "pink"; children: ReactNode }) {
  const color = { good: "text-success", warn: "text-warning", bad: "text-error", muted: "text-muted", pink: "text-pink" }[tone];
  return <span className={cn("text-[12px] font-bold uppercase tracking-[0.08em]", color)}>{children}</span>;
}

export const linkButton =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors";
export const linkButtonInk = cn(linkButton, "bg-ink text-paper hover:bg-ink-soft");
export const linkButtonOutline = cn(linkButton, "border border-line-strong bg-surface text-ink hover:border-ink");

/** A filter bar's search box and selects, posted as a GET so the URL holds the filter. */
export function FilterBar({ action, children }: { action: string; children: ReactNode }) {
  return (
    <form action={action} className="mt-6 flex flex-wrap items-end gap-3">
      {children}
      <button className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">Filter</button>
    </form>
  );
}
