"use client";

import { COURIER_NAME } from "@alert/core/courier";
import { agoText } from "@alert/core/tracking";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { RefreshIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/use-now";

/** While the page is open and in front, look again this often (the server asks at most every 2 minutes). */
const EVERY_MS = 125_000;
type Answer = "asked" | "recent" | "nothing" | "failed";

/**
 * Keeps the parcel fresh while someone is looking: asks our server to ask the courier, now and then
 * on its own and whenever they press the button, and says how old the answer is. What's new arrives
 * on the page by itself (OrderLive).
 */
export function ParcelWatch({ number, checkedAt, active }: { number: string; checkedAt: string | null; active: boolean }) {
  const router = useRouter();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const ask = useCallback(
    async (pressed: boolean) => {
      setAsking(true);
      // A quick answer still shows the arrows turn once: it did look.
      const turn = new Promise((done) => setTimeout(done, pressed ? 700 : 0));
      const answer = await fetch(`/api/v1/orders/${encodeURIComponent(number)}/tracking`, { method: "POST" })
        .then(async (r) => (r.ok ? ((await r.json()) as { result: Answer }).result : "failed"))
        .catch((): Answer => "failed");
      await turn;
      setAsking(false);
      setSaid(answer === "failed" ? `We couldn’t reach ${COURIER_NAME} just now. We’ll keep trying.` : pressed ? "That’s the latest." : null);
      if (answer === "asked") router.refresh();
    },
    [number, router],
  );

  useEffect(() => {
    if (!active) return;
    const look = () => {
      if (document.visibilityState === "visible") void ask(false);
    };
    const first = setTimeout(look, 400);
    const again = setInterval(look, EVERY_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(first);
      clearInterval(again);
      document.removeEventListener("visibilitychange", look);
    };
  }, [active, ask]);

  if (!active) return null;
  return (
    <div className="flex min-h-11 items-center gap-1 text-[13px] text-muted">
      <button
        type="button"
        onClick={() => void ask(true)}
        disabled={asking}
        aria-label="Check for updates"
        className="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-ink/6"
      >
        <RefreshIcon className={cn("size-[18px]", asking && "motion-safe:animate-spin")} />
      </button>
      <p role="status">
        {asking
          ? `Checking with ${COURIER_NAME}…`
          : (said ?? (checkedAt && now ? `Updated ${agoText(checkedAt, now)}. It updates by itself.` : "It updates by itself."))}
      </p>
    </div>
  );
}
