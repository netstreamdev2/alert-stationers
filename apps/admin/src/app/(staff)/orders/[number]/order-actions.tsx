"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, TextField } from "@/components/ui";
import type { DbOrderStatus } from "@/lib/orders";
import { advanceOrder, cancelUnpaidOrder } from "../actions";
import { usePacking } from "./packing";

/**
 * The one button staff press to move an order on, with an optional note for the history.
 * `needsBoxes`: a courier order whose boxes aren't weighed yet can't be marked packed.
 */
export function NextStep({
  orderId,
  current,
  action,
  needsBoxes = false,
}: {
  orderId: string;
  current: DbOrderStatus;
  action: string;
  needsBoxes?: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const packing = usePacking();
  const gate = packing?.active ? packing.gate : ({ kind: "ready" } as const);
  const weigh = needsBoxes && gate.kind === "ready";
  const locked = gate.kind === "pick" || gate.kind === "waiting" || weigh;
  const why =
    gate.kind === "pick"
      ? `Tick ${gate.left} more ${gate.left === 1 ? "item" : "items"}, or mark what isn't on the shelf, to unlock.`
      : gate.kind === "waiting"
        ? [gate.customer ? `${gate.customer} waiting for the customer's choice` : "", gate.stock ? `${gate.stock} waiting for stock` : ""]
            .filter(Boolean)
            .join(" · ") + ". The box waits."
        : weigh
          ? "Weigh and measure the box first (under Boxes): its size and weight go to the courier."
          : null;

  const run = () =>
    startTransition(async () => {
      setError(null);
      if (gate.kind === "report" && packing) {
        const problem = await packing.report();
        if (problem) setError(problem);
        return;
      }
      const result = await advanceOrder(orderId, current, note);
      if (!result.ok) setError(result.error);
      else {
        setNote("");
        packing?.clear();
      }
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {gate.kind === "report" ? (
        <p className="text-[14px]">
          <span className="font-bold">Something isn&apos;t on the shelf.</span>{" "}
          <span className="text-ink-soft">
            Reporting it corrects the stock and asks the customer: the alternative you offered, wait for stock, or a refund. They have 24
            hours, then it&apos;s refunded automatically.
          </span>
        </p>
      ) : (
        <TextField
          label="Note for the history (optional)"
          value={note}
          onChange={setNote}
          max={300}
          placeholder="e.g. Courier waybill 123456"
        />
      )}
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <Button
        variant={gate.kind === "report" ? "ink" : "primary"}
        className="h-12 w-full text-[15px]"
        disabled={pending || locked}
        aria-describedby={why ? "pack-lock" : undefined}
        onClick={run}
      >
        {pending ? (
          "Updating…"
        ) : locked ? (
          <LockedLabel text={gate.kind === "waiting" ? "Waiting on missing items" : weigh ? "Weigh the box first" : "Pick every item first"} />
        ) : gate.kind === "report" ? (
          `Report ${gate.lines === 1 ? "the missing item" : `${gate.lines} missing items`} and ask the customer`
        ) : (
          <span key="open" className="stamp-in">
            {action}
          </span>
        )}
      </Button>
      {why ? (
        <p id="pack-lock" className="text-[13px] font-semibold text-warning">
          {why}
        </p>
      ) : null}
      <p className="text-[12px] text-muted">The customer sees this straight away on the website and in the app.</p>
    </div>
  );
}

function LockedLabel({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 24 24"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="10.5" width="14" height="10" rx="2" />
        <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
      </svg>
      {text}
    </span>
  );
}

export function CancelUnpaid({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <Button variant="danger" onClick={() => setOpen(true)}>
        Cancel this order
      </Button>
    );
  }
  return (
    <div className="space-y-3">
      <TextField
        label="Why is it being cancelled?"
        value={reason}
        onChange={setReason}
        max={300}
        placeholder="e.g. Customer asked by phone"
      />
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button variant="quiet" onClick={() => setOpen(false)}>
          Keep it
        </Button>
        <Button
          variant="ink"
          disabled={pending || reason.trim().length < 3}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await cancelUnpaidOrder(orderId, reason);
              if (!result.ok) setError(result.error);
              router.refresh();
            })
          }
        >
          {pending ? "Cancelling…" : "Cancel and release stock"}
        </Button>
      </div>
    </div>
  );
}
