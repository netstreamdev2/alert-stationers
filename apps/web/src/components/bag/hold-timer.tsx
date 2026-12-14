"use client";

import { formatTimeSA } from "@alert/core/time";
import { useRouter } from "next/navigation";
import { ClockIcon } from "@/components/icons";
import { useNow } from "@/lib/use-now";

const pad = (n: number) => n.toString().padStart(2, "0");

/**
 * How long the bag's stock stays held, counting down live. The server render (and the first
 * client frame) shows the end time instead, so the HTML matches. When it runs out, one tap
 * re-checks the bag and holds whatever is still there.
 */
export function HoldTimer({ expiresAt }: { expiresAt: string }) {
  const now = useNow();
  const router = useRouter();
  const left = Date.parse(expiresAt) - now;

  if (now !== 0 && left <= 0) {
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-ink-soft">
        <ClockIcon className="size-[18px] text-warning" />
        Your hold has ended.
        <button type="button" onClick={() => router.refresh()} className="font-semibold text-ink underline underline-offset-4 hover:text-pink">
          Hold these again
        </button>
      </p>
    );
  }

  const minutes = Math.floor(left / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  return (
    <p className="flex items-center gap-2.5 text-[14px] text-ink-soft">
      <ClockIcon className="size-[18px] shrink-0 text-pink" />
      {now === 0 ? (
        <span>
          Held for you until <span className="font-semibold text-ink tabular-nums">{formatTimeSA(expiresAt)}</span>
        </span>
      ) : (
        <span>
          Held for you for <span className="font-semibold text-ink tabular-nums">{`${pad(minutes)}:${pad(seconds)}`}</span>
          <span className="hidden sm:inline">, so nobody else can buy them first</span>
        </span>
      )}
    </p>
  );
}
