"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const buttonBase =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-[background-color,box-shadow,transform,opacity] duration-200 ease-glide active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45";

const buttonVariants = {
  primary: "bg-brand text-on-brand hover:bg-pink-press",
  ink: "bg-ink text-paper hover:bg-ink-soft",
  outline: "border border-line-strong bg-surface text-ink hover:border-ink",
  quiet: "text-ink hover:bg-ink/5",
  danger: "text-error hover:bg-error/10",
} as const;

export function Button({
  variant = "outline",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof buttonVariants }) {
  return <button type="button" className={cn(buttonBase, buttonVariants[variant], className)} {...props} />;
}

/** A square icon-only button. `label` is required: it's the accessible name and the tooltip. */
export function IconButton({ label, className, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-35 [&>svg]:size-[18px]",
        className,
      )}
      {...props}
    />
  );
}

/** Small caps behind a ruled line, as in the store. */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("eyebrow flex items-center gap-2.5 text-muted", className)}>
      <span aria-hidden="true" className="h-px w-6 shrink-0 bg-current" />
      {children}
    </p>
  );
}

const inputBase =
  "w-full rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] text-ink placeholder:text-muted/70 transition-[border-color,box-shadow] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25 aria-invalid:border-error";

/** A labelled text input (or textarea) with a live character count and inline error. */
export function TextField({
  label,
  value,
  onChange,
  max,
  multiline = false,
  hint,
  error,
  placeholder,
  prefix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  multiline?: boolean;
  hint?: string;
  error?: string | undefined;
  placeholder?: string;
  prefix?: string;
}) {
  const id = useId();
  const over = max !== undefined && value.trim().length > max;
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-semibold">
          {label}
        </label>
        {max !== undefined ? (
          <span className={cn("text-[12px] tabular-nums", over ? "font-semibold text-error" : "text-muted")}>
            {value.trim().length}/{max}
          </span>
        ) : null}
      </div>
      <div className="relative mt-1.5">
        {prefix ? <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[15px] text-muted">{prefix}</span> : null}
        {multiline ? (
          <textarea
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
            rows={3}
            placeholder={placeholder}
            aria-invalid={Boolean(error) || over}
            aria-describedby={describedBy}
            className={cn(inputBase, "resize-y py-2.5 leading-relaxed")}
          />
        ) : (
          <input
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-invalid={Boolean(error) || over}
            aria-describedby={describedBy}
            className={cn(inputBase, "h-11", prefix && "pl-7")}
          />
        )}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[12px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[12px] font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  error?: string | undefined;
  hint?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className={cn(inputBase, "mt-1.5 h-11 appearance-none bg-[length:12px] pr-9")}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <p className="mt-1.5 text-[12px] text-muted">{hint}</p> : null}
      {error ? <p className="mt-1.5 text-[12px] font-semibold text-error">{error}</p> : null}
    </div>
  );
}

/** A row of mutually exclusive choices, as radio buttons styled like a segmented control. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1 rounded-2xl bg-ink/5 p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex-1 cursor-pointer rounded-xl px-3 py-2 text-center text-[13px] font-semibold text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-lift has-focus-visible:ring-2 has-focus-visible:ring-pink"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 text-[14px] font-semibold">
      {label}
      <span className="relative inline-flex">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span className="h-6 w-10 rounded-full bg-line-strong transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-pink peer-focus-visible:ring-offset-2" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-surface shadow transition-transform duration-200 ease-snap peer-checked:translate-x-4" />
      </span>
    </label>
  );
}
