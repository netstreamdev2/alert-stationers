"use client";

import { canHandOver, collectProblem, type CollectOrder } from "@alert/db/collect";
import { formatDateTimeSA } from "@alert/core/time";
import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { handOver, lookupCollection } from "./actions";

const firstName = (name: string) => name.split(" ")[0] ?? name;

const STATUS_WORDS: Record<string, { text: string; tone: "good" | "warn" | "bad" }> = {
  ready: { text: "Packed and ready", tone: "good" },
  packed: { text: "Packed (not marked ready yet, that's fine)", tone: "good" },
  paid: { text: "Not packed yet", tone: "warn" },
  packing: { text: "Still being packed", tone: "warn" },
  collected: { text: "Already collected", tone: "bad" },
  cancelled: { text: "Cancelled", tone: "bad" },
  expired: { text: "Never paid", tone: "bad" },
};

/**
 * One field that's always ready: a USB or Bluetooth barcode scanner types the QR and presses Enter,
 * or staff type the 8 digits. `only` limits it to one order (on that order's page).
 */
export function Counter({ only }: { only?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [order, setOrder] = useState<CollectOrder | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<CollectOrder | null>(null);
  const [pending, start] = useTransition();

  const reset = () => {
    setOrder(null);
    setConfirming(false);
    setProblem(null);
    input.current?.focus();
  };
  const find = (e: FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (!value) return;
    start(async () => {
      setDone(null);
      setConfirming(false);
      setProblem(null);
      const result = await lookupCollection(value);
      setCode("");
      input.current?.focus();
      if (!result.ok) return setProblem(result.error);
      if (!result.answer.ok) {
        setOrder(null);
        return setProblem(collectProblem(result.answer));
      }
      setOrder(result.answer.order);
    });
  };
  const give = () =>
    order &&
    start(async () => {
      const result = await handOver(order.id);
      if (!result.ok) return setProblem(result.error);
      setDone(order);
      setOrder(null);
      setConfirming(false);
      input.current?.focus();
    });

  const elsewhere = order && only && order.number !== only;
  const status = order ? (STATUS_WORDS[order.status] ?? { text: order.status, tone: "warn" as const }) : null;

  return (
    <div className="space-y-5">
      <form onSubmit={find} className="flex max-w-xl gap-2">
        <label htmlFor="collect-code" className="sr-only">
          Collection code
        </label>
        <input
          id="collect-code"
          ref={input}
          autoFocus={!only}
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={80}
          placeholder="Scan the QR, or type 8 digits"
          className="h-12 min-w-0 flex-1 rounded-full border border-line-strong bg-surface px-5 text-[16px] tabular-nums tracking-wide focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
        />
        <Button variant="ink" type="submit" disabled={pending || !code.trim()} className="h-12 px-6">
          {pending && !order ? "Checking…" : "Find"}
        </Button>
      </form>

      {problem ? (
        <p role="alert" className="max-w-xl text-[14px] font-semibold text-error">
          {problem}
        </p>
      ) : null}

      {done ? (
        <div role="status" className="max-w-xl border-l-4 border-success py-2 pl-4">
          <p className="text-[18px] font-extrabold text-success">Collected</p>
          <p className="text-[14px] text-ink-soft">
            {done.number} is with {firstName(done.name)}. They&apos;ve been told. Ready for the next customer.
          </p>
        </div>
      ) : null}

      {order ? (
        <div className="max-w-xl border-y border-line py-5">
          {elsewhere ? (
            <p className="mb-3 text-[14px] font-semibold text-warning">
              That code is for{" "}
              <Link href={`/orders/${order.number}`} className="underline underline-offset-4">
                {order.number}
              </Link>
              , not this order.
            </p>
          ) : null}
          <p className="text-[13px] font-bold text-pink">
            <Link href={`/orders/${order.number}`} className="tabular-nums hover:underline">
              {order.number}
            </Link>
            {order.store ? ` · collects at ${order.store.name}` : ""}
          </p>
          <p className="type-display mt-1 text-[2rem] font-extrabold leading-tight">{order.name}</p>
          <p
            className={cn(
              "mt-1 text-[14px] font-bold",
              status?.tone === "good" ? "text-success" : status?.tone === "warn" ? "text-warning" : "text-error",
            )}
          >
            {status?.text}
            {order.status === "collected" && order.collectedAt
              ? ` ${formatDateTimeSA(order.collectedAt)}${order.collectedBy ? ` by ${order.collectedBy}` : ""}`
              : ""}
          </p>
          <ul className="mt-4 divide-y divide-line border-y border-line text-[14px]">
            {order.items.map((item, i) => (
              <li key={i} className="flex gap-3 py-2">
                <span className="w-10 shrink-0 font-bold tabular-nums">{item.qty} ×</span>
                <span className="min-w-0">
                  {item.name}
                  {item.option ? <span className="text-muted"> · {item.option}</span> : null}
                </span>
              </li>
            ))}
          </ul>
          {canHandOver(order) && !elsewhere ? (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {confirming ? (
                <>
                  <p className="w-full text-[14px] font-semibold">Is this {order.name}? Check the name with them.</p>
                  <Button variant="primary" className="h-12 px-6 text-[15px]" disabled={pending} onClick={give}>
                    {pending ? "Handing over…" : "Yes, hand it over"}
                  </Button>
                  <Button variant="quiet" disabled={pending} onClick={() => setConfirming(false)}>
                    Not yet
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" className="h-12 px-6 text-[15px]" onClick={() => setConfirming(true)}>
                    Hand over to {firstName(order.name)}
                  </Button>
                  <Button variant="quiet" onClick={reset}>
                    Clear
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-5">
              <Button variant="quiet" onClick={reset}>
                Clear
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
