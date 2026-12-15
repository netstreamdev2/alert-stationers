"use client";

import { cn } from "@/lib/cn";

/** An on/off switch: a real control, so it may be a pill. The label says what "on" means. */
export function Switch({
  checked,
  onChange,
  label,
  hideLabel = false,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hideLabel?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={hideLabel ? label : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-3 rounded-full text-left focus-visible:outline-none disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-[1.375rem] w-9 shrink-0 rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-pink/40",
          checked ? "bg-brand" : "bg-line-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-[3px] size-4 rounded-full bg-paper transition-[left] duration-150 motion-reduce:transition-none",
            checked ? "left-[17px]" : "left-[3px]",
          )}
        />
      </span>
      {hideLabel ? null : <span className="text-[14px] font-semibold">{label}</span>}
    </button>
  );
}
