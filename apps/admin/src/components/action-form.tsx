"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/lib/admin";
import { cn } from "@/lib/cn";

/**
 * A form posted to a server action, with its result said in words beside the button. Fields stay as
 * typed after an error, so nothing is lost; a successful save keeps them too (the page re-renders
 * with the saved values).
 */
export function ActionForm({
  action,
  submitLabel = "Save",
  pendingLabel = "Saving…",
  variant = "ink",
  className,
  footerClassName,
  children,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submitLabel?: string;
  pendingLabel?: string;
  variant?: "ink" | "brand" | "danger" | "outline";
  className?: string;
  footerClassName?: string;
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children}
      <div className={cn("mt-5 flex flex-wrap items-center gap-4", footerClassName)}>
        <button
          disabled={pending}
          className={cn(
            "inline-flex h-11 items-center justify-center rounded-full px-6 text-[14px] font-semibold transition-colors disabled:opacity-50",
            variant === "ink" && "bg-ink text-paper hover:bg-ink-soft",
            variant === "brand" && "bg-brand text-on-brand hover:bg-pink-press",
            variant === "danger" && "border border-error/40 text-error hover:bg-error/10",
            variant === "outline" && "border border-line-strong bg-surface text-ink hover:border-ink",
          )}
        >
          {pending ? pendingLabel : submitLabel}
        </button>
        {state && !pending ? (
          <p role={state.ok ? "status" : "alert"} className={cn("text-[14px] font-semibold", state.ok ? "text-success" : "text-error")}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
