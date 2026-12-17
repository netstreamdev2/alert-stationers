"use client";

import { useEffect, useState } from "react";

/** The tracking number, and a way to take it along. */
export function CopyNumber({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <p className="flex items-baseline justify-between gap-4">
      <span className="type-display text-[1.75rem] font-extrabold leading-none tabular-nums">{value}</span>
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true), () => undefined)}
        className="-my-2 -mr-2 rounded-full px-2 py-3 text-[14px] font-semibold text-pink underline-offset-4 hover:underline"
      >
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        <span className="sr-only"> tracking number</span>
      </button>
    </p>
  );
}
