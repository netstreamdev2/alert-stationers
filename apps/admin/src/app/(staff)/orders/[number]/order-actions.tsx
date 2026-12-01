"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, TextField } from "@/components/ui";
import type { DbOrderStatus } from "@/lib/orders";
import { advanceOrder, cancelUnpaidOrder } from "../actions";

/** The one button staff press to move an order on, with an optional note for the history. */
export function NextStep({ orderId, current, action }: { orderId: string; current: DbOrderStatus; action: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-3">
      <TextField label="Note for the history (optional)" value={note} onChange={setNote} max={300} placeholder="e.g. Courier waybill 123456" />
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <Button
        variant="primary"
        className="h-12 w-full text-[15px]"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await advanceOrder(orderId, current, note);
            if (!result.ok) setError(result.error);
            else setNote("");
            router.refresh();
          })
        }
      >
        {pending ? "Updating…" : action}
      </Button>
      <p className="text-[12px] text-muted">The customer sees this straight away on the website and in the app.</p>
    </div>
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
      <TextField label="Why is it being cancelled?" value={reason} onChange={setReason} max={300} placeholder="e.g. Customer asked by phone" />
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
