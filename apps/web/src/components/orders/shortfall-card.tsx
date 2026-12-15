"use client";

import { formatRand } from "@alert/core/money";
import {
  shortfallChoices,
  shortfallCreditFor,
  shortfallRefundFor,
  type Shortfall,
  type ShortfallChoice,
  type ShortfallOption,
} from "@alert/core/orders";
import Image from "next/image";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { chooseShortfall } from "@/app/actions/shortfall";
import { Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ItemSheet, type SheetItem } from "./item-sheet";

/**
 * Items packing couldn't find, and the customer's choice for each: one of the alternatives offered
 * (never dearer; any difference goes to their wallet), waiting for stock, or a refund. The database decides everything; this only asks.
 * `nowMs` and the deadline text come from the server, so the first render matches it.
 */
export function ShortfallCard({
  shortfalls,
  status,
  nowMs,
  deadlines,
}: {
  shortfalls: Shortfall[];
  status: string | undefined;
  nowMs: number;
  /** "15 Dec 2026, 14:05" by shortfall id. */
  deadlines: Record<number, string>;
}) {
  const open = shortfalls.filter((s) => s.choice === undefined && shortfallChoices(s, status, nowMs).length > 0);
  const firstDeadline = open.map((s) => deadlines[s.id]).find(Boolean);
  return (
    <section aria-labelledby="shortfall-heading" className="mb-10 border-b border-ink/10 pb-8">
      <Label tone="pink">{open.length > 0 ? "Your choice needed" : "Missing items"}</Label>
      <h2 id="shortfall-heading" className="type-display mt-3 text-[22px] font-extrabold leading-tight tracking-tight sm:text-[26px]">
        {open.length > 0 ? "We couldn't find everything" : "What happens with the missing items"}
      </h2>
      {open.length > 0 ? (
        <p className="mt-2 max-w-prose text-[15px] text-ink-soft">
          While packing we came up short. Choose what you&apos;d like for each item{firstDeadline ? ` by ${firstDeadline}` : ""}. Your order
          waits for your answer, and if we don&apos;t hear from you by then, we refund the item.
        </p>
      ) : null}
      <ul className="mt-5 divide-y divide-ink/10 border-y border-ink/10">
        {shortfalls.map((s) => (
          <li key={s.id} className="py-5">
            <ShortfallItem s={s} choices={shortfallChoices(s, status, nowMs)} deadline={deadlines[s.id]} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One missing item: its photo (click for a closer look), what was decided, and the choice. */
function ShortfallItem({ s, choices, deadline }: { s: Shortfall; choices: ShortfallChoice[]; deadline: string | undefined }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ item: SheetItem; pick?: string } | null>(null);
  const photo = s.details?.images[0];
  const showOriginal = () =>
    setViewing({
      item: {
        eyebrow: "We couldn't find",
        name: s.name,
        priceCents: s.unitPriceCents,
        note: `You ordered ${s.qty}. ${s.qty === 1 ? "It wasn't" : "They weren't"} on the shelf when we packed.`,
        ...(s.details ? { details: s.details } : {}),
      },
    });
  return (
    <div>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={showOriginal}
          aria-label={`Photos and details of ${s.name}`}
          className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-tint-sand transition-transform hover:scale-[1.03]"
        >
          {photo?.startsWith("/") ? <Image src={photo} alt="" fill sizes="64px" className="product-shot object-contain p-1.5" /> : null}
        </button>
        <div className="min-w-0">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-error">Not found</p>
          <p className="text-[15px] font-semibold">
            <span className="tabular-nums">{s.qty} ×</span> {s.name}
            {s.optionLabel ? <span className="font-normal text-muted"> · {s.optionLabel}</span> : null}
          </p>
          <button
            type="button"
            onClick={showOriginal}
            className="text-[13px] font-semibold text-muted underline decoration-ink/30 underline-offset-2 hover:text-ink"
          >
            See details
          </button>
        </div>
      </div>
      {s.failedName && s.choice === undefined ? (
        <p className="mt-3 max-w-prose text-[14px] text-ink-soft">
          <span className="font-semibold text-ink">We couldn&apos;t find the {s.failedName} you chose either.</span> Sorry. Please choose
          again.
          {s.creditKeptCents > 0
            ? ` You'd already used the ${formatRand(s.creditKeptCents)} difference from your wallet, so it's yours to keep and comes off what you choose now.`
            : ""}
        </p>
      ) : null}
      <Outcome s={s} />
      {choices.length > 0 ? (
        <ChoiceForm
          s={s}
          choices={choices}
          deadline={s.choice === undefined ? deadline : undefined}
          picked={picked}
          setPicked={setPicked}
          onView={setViewing}
        />
      ) : null}
      <ItemSheet
        item={viewing?.item ?? null}
        {...(viewing?.pick && choices.length > 0
          ? {
              action: {
                label: "Choose this one",
                onClick: () => {
                  setPicked(viewing.pick ?? null);
                  setViewing(null);
                },
              },
            }
          : {})}
        onClose={() => setViewing(null)}
      />
    </div>
  );
}

/**
 * The wallet line for a cheaper alternative, clear when several are missing: R290 for two bags reads
 * as "R145.00 less each, so R290.00", never a bare total next to a single price.
 */
function creditWords(s: Shortfall, o: ShortfallOption, long: boolean): string {
  const credit = shortfallCreditFor(s, o);
  if (s.creditKeptCents > 0) {
    // The per-unit sum no longer adds up once part of it is already theirs, so say the result.
    return credit > 0
      ? `Nothing to pay, and ${formatRand(credit)} more goes to your wallet.`
      : `Nothing to pay. The difference is the ${formatRand(s.creditKeptCents)} you already have.`;
  }
  if (credit <= 0) return long ? "Same price as what you paid. Nothing more to pay." : "Same price. Nothing to pay.";
  if (s.qty === 1) return `Costs less${long ? " than what you paid" : ""}, so the ${formatRand(credit)} difference goes to your wallet.`;
  const each = formatRand(s.unitPriceCents - o.unitCents);
  return long
    ? `You'd get ${s.qty} of these for the ${s.qty} missing. Each costs ${each} less, so ${formatRand(credit)} goes to your wallet.`
    : `${s.qty} of these. ${each} less each, so ${formatRand(credit)} goes to your wallet.`;
}

/** An alternative, for the sheet: its price and what choosing it means for the wallet. */
function optionItem(s: Shortfall, o: ShortfallOption): SheetItem {
  return {
    eyebrow: "Instead, we can send",
    name: o.name,
    ...(o.image ? { image: o.image } : {}),
    priceCents: o.unitCents,
    note: creditWords(s, o, true),
    ...(o.details ? { details: o.details } : {}),
  };
}

/** What was decided, in plain words. Nothing when the customer hasn't answered yet. */
function Outcome({ s }: { s: Shortfall }) {
  if (s.choice === undefined) return null;
  const who = s.chosenBy === "staff" ? "Chosen with our team: " : s.chosenBy === "auto" ? "No answer within 24 hours, so " : "You chose ";
  let text: string;
  if (s.choice === "refund") {
    text =
      s.chosenBy === "auto"
        ? `${who}we're refunding ${formatRand(s.refundCents)}.`
        : `${who}a refund. ${formatRand(s.refundCents)} is owed back to you.`;
    if (s.creditKeptCents > 0) text += ` With the ${formatRand(s.creditKeptCents)} you kept in your wallet, that's the whole item.`;
  } else if (s.choice === "alternative" && s.alternative) {
    text = `${who}${s.alternative.name} instead. It goes in your box${s.creditCents > 0 ? `, and the ${formatRand(s.creditCents)} difference is in your wallet` : ""}.`;
  } else {
    text = s.resolved
      ? `${who}to wait. It's back in stock and goes in your box.`
      : `${who}to wait. We send everything together when it's back.`;
  }
  return (
    <p className="mt-1 text-[14px] text-ink-soft">
      {text}
      {s.choice === "alternative" && s.creditCents > 0 ? (
        <>
          {" "}
          <Link
            href="/account/credits"
            className="font-semibold text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
          >
            See your wallet
          </Link>
        </>
      ) : null}
    </p>
  );
}

/** One radio per alternative offered, then waiting and a refund. */
type Pick = { choice: "alternative"; option: ShortfallOption } | { choice: "wait" | "refund" };
const pickKeyOf = (p: Pick) => (p.choice === "alternative" ? `alt:${p.option.variantId}` : p.choice);

function ChoiceForm({
  s,
  choices,
  deadline,
  picked,
  setPicked,
  onView,
}: {
  s: Shortfall;
  choices: ShortfallChoice[];
  deadline: string | undefined;
  picked: string | null;
  setPicked: (key: string) => void;
  onView: (v: { item: SheetItem; pick: string }) => void;
}) {
  const name = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A swap or a refund is final, so Confirm first asks "are you sure?" right where the button was.
  const [asking, setAsking] = useState(false);
  const changing = s.choice === "wait";

  const picks: Pick[] = [
    ...(choices.includes("alternative") ? s.options.map((option) => ({ choice: "alternative" as const, option })) : []),
    ...choices.filter((c): c is "wait" | "refund" => c !== "alternative").map((choice) => ({ choice })),
  ];
  const chosen = picks.find((p) => pickKeyOf(p) === picked);
  const check = chosen ? finalCheck(s, chosen) : null;

  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!chosen) return setError("Choose one of the options.");
        setError(null);
        if (check && !asking) return setAsking(true);
        setAsking(false);
        start(async () => {
          const result = await chooseShortfall({
            shortfall: s.id,
            choice: chosen.choice,
            ...(chosen.choice === "alternative" ? { alternative: chosen.option.variantId } : {}),
          });
          if (!result.ok) setError(result.error);
        });
      }}
    >
      <fieldset disabled={pending}>
        <legend className="text-[13px] font-semibold text-muted">
          {changing ? "Changed your mind?" : "What would you like?"}
          {deadline ? <span className="font-normal"> Choose by {deadline}.</span> : null}
        </legend>
        {s.options.length > 0 && choices.includes("alternative") ? (
          <p className="mt-3 text-[12px] font-extrabold uppercase tracking-[0.1em] text-pink">
            {s.options.length === 1 ? "Instead, we can send" : `Instead, we can send one of these ${s.options.length}`}
          </p>
        ) : null}
        <div className="mt-2 space-y-1">
          {picks.map((p, i) => {
            const key = pickKeyOf(p);
            const firstOther = p.choice !== "alternative" && i > 0 && picks[i - 1]?.choice === "alternative";
            return (
              <div key={key}>
                {firstOther ? <p className="mt-4 mb-1 text-[12px] font-extrabold uppercase tracking-[0.1em] text-muted">Or</p> : null}
                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-ink/[0.04]",
                    picked === key && "bg-ink/[0.05]",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={key}
                    checked={picked === key}
                    onChange={() => {
                      setPicked(key);
                      setAsking(false);
                    }}
                    className="mt-0.5 size-5 shrink-0 accent-pink"
                  />
                  {p.choice === "alternative" ? (
                    <button
                      type="button"
                      onClick={() => onView({ item: optionItem(s, p.option), pick: key })}
                      aria-label={`Photos and details of ${p.option.name}`}
                      className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-tint-sand transition-transform hover:scale-[1.03]"
                    >
                      {p.option.image?.startsWith("/") ? (
                        <Image src={p.option.image} alt="" fill sizes="80px" className="product-shot object-contain p-1.5" />
                      ) : null}
                    </button>
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{p.choice === "alternative" ? p.option.name : TITLES[p.choice]}</span>
                    <span className="block text-[14px] text-ink-soft">{detail(s, p)}</span>
                    {p.choice === "alternative" ? (
                      <button
                        type="button"
                        onClick={() => onView({ item: optionItem(s, p.option), pick: key })}
                        className="mt-1 text-[13px] font-semibold text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink"
                      >
                        See details
                      </button>
                    ) : null}
                  </span>
                  {p.choice === "alternative" ? (
                    <span className="shrink-0 text-right text-[14px] font-semibold tabular-nums">
                      {formatRand(p.option.unitCents)}
                      {s.qty > 1 ? <span className="block text-[12px] font-normal text-muted">each</span> : null}
                    </span>
                  ) : null}
                </label>
              </div>
            );
          })}
        </div>
        {asking && check ? (
          // Flat on the page, held by an ink rule: the question, then the two ways out.
          <div className="mt-3 border-l-2 border-ink pl-4" aria-live="polite">
            <p className="text-[15px] font-semibold">{check.question}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                autoFocus
                className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-50"
              >
                {pending ? "Saving…" : check.yes}
              </button>
              <button
                type="button"
                onClick={() => setAsking(false)}
                className="inline-flex h-11 items-center rounded-full px-4 text-[15px] font-semibold text-ink-soft transition-colors hover:bg-ink/[0.06] hover:text-ink"
              >
                Go back
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-50"
            >
              {pending ? "Saving…" : changing ? "Change my choice" : "Confirm my choice"}
            </button>
            {chosen?.choice === "refund" ? <span className="text-[13px] text-muted">A refund can&apos;t be undone.</span> : null}
          </div>
        )}
        <p role="alert" className="mt-2 min-h-5 text-[14px] font-semibold text-error">
          {error}
        </p>
      </fieldset>
    </form>
  );
}

const TITLES = { wait: "Wait for it", refund: "Refund this item" } as const;

/**
 * The last check before a choice that can't be changed: exactly what happens. Waiting can still be
 * changed later, so it needs no second step.
 */
function finalCheck(s: Shortfall, p: Pick): { question: string; yes: string } | null {
  if (p.choice !== "alternative") {
    if (p.choice === "wait") return null;
    return {
      question: `Refund ${formatRand(shortfallRefundFor(s, "refund"))} to how you paid? A refund can't be undone.`,
      yes: "Yes, refund it",
    };
  }
  const credit = shortfallCreditFor(s, p.option);
  return {
    question: `Send ${s.qty > 1 ? `${s.qty} × ` : ""}${p.option.name} instead?${credit > 0 ? ` ${formatRand(credit)} goes to your wallet.` : ""} You can't change this afterwards.`,
    yes: "Yes, send it",
  };
}

function detail(s: Shortfall, p: Pick): string {
  if (p.choice === "alternative") {
    return creditWords(s, p.option, false);
  }
  if (p.choice === "wait") return "We send everything together when it's back in stock. Your whole order waits.";
  return `${formatRand(shortfallRefundFor(s, "refund"))} back to how you paid. The rest of your order goes ahead.`;
}
