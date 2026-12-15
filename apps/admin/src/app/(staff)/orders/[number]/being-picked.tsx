"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { releaseClaim } from "../actions";

/**
 * Someone has this order on a handheld or their phone. The console can still pick it (counts are
 * shared live), and can free it when that person has gone home or been called away.
 */
export function BeingPicked({ orderId, name, since }: { orderId: string; name: string; since: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const free = () =>
    startTransition(async () => {
      setError(null);
      const result = await releaseClaim(orderId);
      if (!result.ok) return setError(result.error);
      setAsking(false);
      router.refresh();
    });

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-y border-line py-4">
      <div className="min-w-0" role="status">
        <p className="text-[16px] font-bold">
          <span className="text-pink">{name}</span> is picking this now
        </p>
        <p className="text-[13px] text-muted">
          {asking
            ? `${name} can't scan it any more after this. What's counted stays counted.`
            : `Since ${since}. You can still pick it here; you both see the same counts.`}
        </p>
        {error ? (
          <p role="alert" className="mt-1 text-[13px] font-semibold text-error">
            {error}
          </p>
        ) : null}
      </div>
      {asking ? (
        <div className="flex gap-2">
          <Button variant="quiet" onClick={() => setAsking(false)}>
            Leave it
          </Button>
          <Button variant="ink" disabled={pending} onClick={free}>
            {pending ? "Freeing…" : "Yes, free it"}
          </Button>
        </div>
      ) : (
        <Button variant="quiet" onClick={() => setAsking(true)}>
          Let someone else pick it
        </Button>
      )}
    </div>
  );
}
