"use client";

import { formatRand } from "@alert/core/money";
import { pickKey } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ItemSheet, type SheetItem } from "./item-sheet";
import { browserDb } from "@/lib/supabase/browser";
import {
  chooseForCustomer,
  lookupAlternative,
  markRestocked,
  reportAlternativeMissing,
  reportShortfall,
  resetPicks,
  scanPick,
  setPick,
  type Alternative,
  type ScanResult,
} from "../actions";

export interface Shortfall {
  id: number;
  qty: number;
  choice: "alternative" | "wait" | "refund" | null;
  chosenBy: "customer" | "staff" | "auto" | null;
  decideBy: string;
  refundCents: number;
  /** The difference that went to the customer's wallet when the alternative costs less. */
  creditCents: number;
  /** A failed swap's difference the customer had already spent: comes off their next choice. */
  creditKeptCents: number;
  /** The alternative they chose last that wasn't on the shelf either. */
  failedName: string | null;
  resolved: boolean;
  /** What the customer was offered, best first. */
  options: { variantId: string; name: string; unitCents: number }[];
  /** The alternative chosen, once it is. */
  alternative: {
    name: string;
    image: string | null;
    sku: string | null;
    barcode: string | null;
  } | null;
}

export interface PackLine {
  key: string;
  position: number;
  name: string;
  option: string | null;
  sku: string;
  barcode: string | null;
  image: string | null;
  shelf: string | null;
  qty: number;
  /** Units already short when the payment landed. */
  paymentShort: number;
  lineTotalCents: number;
  unitCents: number;
  shortfall: Shortfall | null;
  /** What the item is, for the picker's closer look. No cost or supplier fields. */
  info: ItemInfo;
}

export interface ItemInfo {
  brand: string | null;
  description: string | null;
  /** Full URLs, this option's photo first. */
  images: string[];
  swatch: string | null;
  specs: { label: string; value: string }[];
  weightGrams: number | null;
  dimensions: string | null;
  storeUrl: string | null;
}

/** Some units can't be found (stock drops by them), or the shelf is empty (stock goes to 0). */
type Reason = "missing" | "out_of_stock";
type Missing = { qty: number; alt: Alternative | null; reason?: Reason };

/** What's stopping the order from being packed, if anything. */
export type Gate =
  | { kind: "pick"; left: number }
  | { kind: "report"; lines: number }
  | { kind: "waiting"; customer: number; stock: number }
  | { kind: "ready" };

interface Packing {
  active: boolean;
  gate: Gate;
  report: () => Promise<string | null>;
  clear: () => void;
}

const PackingContext = createContext<Packing | null>(null);
const StateContext = createContext<{
  picked: Record<string, number>;
  missing: Record<string, Missing>;
  setPicked: (key: string, n: number) => void;
  saveMissing: (next: Record<string, Missing>) => void;
  scan: (code: string) => Promise<ScanResult>;
  startOver: () => Promise<void>;
  pickError: string | null;
  /** The chosen alternative isn't on the shelf either: how many were in the box, or what went wrong. */
  altMissing: (position: number, reason: Reason) => Promise<{ ok: true; found: number } | { ok: false; error: string }>;
} | null>(null);

export function usePacking(): Packing | null {
  return useContext(PackingContext);
}

/** One row on the pick list: an ordered item, or an alternative the customer chose instead. */
interface PickRow {
  key: string;
  line: PackLine;
  need: number;
  alt: boolean;
}

function pickRows(lines: PackLine[], missing: Record<string, Missing>): PickRow[] {
  const rows: PickRow[] = [];
  for (const l of lines) {
    const s = l.shortfall;
    const need = s ? (s.choice === "wait" && s.resolved ? l.qty : l.qty - s.qty) : l.qty - l.paymentShort - (missing[l.key]?.qty ?? 0);
    rows.push({ key: l.key, line: l, need: Math.max(0, need), alt: false });
    if (s?.choice === "alternative" && s.alternative) rows.push({ key: `alt:${l.key}`, line: l, need: s.qty, alt: true });
  }
  return rows;
}

/**
 * The pick list's state, shared by the list and the button in the side column. Counts live in the
 * database (a phone scanning the shelf crosses lines off here live); "can't find it" marks stay on
 * this device until reported. Once reported, the database holds the truth: what's missing, what the
 * customer chose, and what's owed back.
 */
export function PackingProvider({
  orderId,
  lines,
  active,
  initialPicks,
  children,
}: {
  orderId: string;
  lines: PackLine[];
  active: boolean;
  /** Counts by pick key ("3", "alt:3"), as the page loaded them. */
  initialPicks: Record<string, number>;
  children: ReactNode;
}) {
  const router = useRouter();
  const storageKey = `pick-missing:${orderId}`;
  const [picked, setPickedState] = useState<Record<string, number>>(initialPicks);
  const [missingSaved, setMissingSaved] = useState<Record<string, Missing>>({});
  const [pickError, setPickError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, Missing>;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- unreported marks only exist in the browser
      setMissingSaved(raw);
    } catch {
      // A damaged entry just means marking it again.
    }
  }, [storageKey]);

  // Scans from a phone (or another screen) land here as they happen.
  useEffect(() => {
    if (!active) return;
    const db = browserDb();
    type PickRowPayload = { order_id?: string; position?: number; alternative?: boolean; qty?: number };
    const apply = (row: PickRowPayload, qty: number) => {
      if (row.order_id !== orderId || typeof row.position !== "number" || typeof row.alternative !== "boolean") return;
      const key = pickKey(row.position, row.alternative);
      setPickedState((prev) => (prev[key] === qty ? prev : { ...prev, [key]: qty }));
    };
    const channel = db
      .channel(`picks-${orderId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "order_picks", filter: `order_id=eq.${orderId}` }, (p) =>
        apply(p.new as PickRowPayload, (p.new as PickRowPayload).qty ?? 0),
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "order_picks", filter: `order_id=eq.${orderId}` }, (p) =>
        apply(p.new as PickRowPayload, (p.new as PickRowPayload).qty ?? 0),
      )
      // Deletes can't be filtered by Realtime; the row's own order id is checked instead.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "order_picks" }, (p) => apply(p.old as PickRowPayload, 0))
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [orderId, active]);

  const saveMissing = (next: Record<string, Missing>) => {
    setMissingSaved(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Private browsing: it all still works, it just isn't kept.
    }
  };
  /** Shows the count at once and saves it; puts it back if the database refuses. */
  const setPicked = (key: string, n: number) => {
    const before = picked[key] ?? 0;
    if (before === n) return;
    const alternative = key.startsWith("alt:");
    const position = Number(alternative ? key.slice(4) : key);
    setPickedState((prev) => ({ ...prev, [key]: n }));
    setPickError(null);
    void setPick(orderId, position, alternative, n).then((result) => {
      if (!result.ok) {
        setPickedState((prev) => ({ ...prev, [key]: before }));
        setPickError(result.error);
      }
    });
  };
  const scan = async (code: string) => {
    const result = await scanPick(orderId, code);
    if (result.ok) setPickedState((prev) => ({ ...prev, [pickKey(result.position, result.alternative)]: result.qty }));
    return result;
  };
  const startOver = async () => {
    const before = picked;
    setPickedState({});
    saveMissing({});
    setPickError(null);
    const result = await resetPicks(orderId);
    if (!result.ok) {
      setPickedState(before);
      setPickError(result.error);
    }
  };

  const missing = Object.fromEntries(Object.entries(missingSaved).filter(([k]) => lines.some((l) => l.key === k && !l.shortfall)));
  const rows = pickRows(lines, missing);
  const left = rows.filter((r) => r.need > 0 && (picked[r.key] ?? 0) < r.need).length;
  const unreported = lines.filter((l) => !l.shortfall && (l.paymentShort > 0 || (missing[l.key]?.qty ?? 0) > 0));
  const open = lines.map((l) => l.shortfall).filter((s): s is Shortfall => Boolean(s && !s.resolved));
  const gate: Gate = !active
    ? { kind: "ready" }
    : left > 0
      ? { kind: "pick", left }
      : unreported.length > 0
        ? { kind: "report", lines: unreported.length }
        : open.length > 0
          ? {
              kind: "waiting",
              customer: open.filter((s) => !s.choice).length,
              stock: open.filter((s) => s.choice === "wait").length,
            }
          : { kind: "ready" };

  const report = async () => {
    const result = await reportShortfall(
      orderId,
      unreported.map((l) => ({
        position: l.position,
        missing: missing[l.key]?.qty ?? 0,
        alternative: missing[l.key]?.alt?.variantId ?? null,
        reason: missing[l.key]?.reason ?? "missing",
      })),
    );
    if (!result.ok) return result.error;
    saveMissing({});
    router.refresh();
    return null;
  };
  const altMissing = async (position: number, reason: Reason) => {
    const result = await reportAlternativeMissing(orderId, position, reason);
    // The box's units of it go back on the shelf, so its count starts again from nothing.
    if (result.ok) setPickedState((prev) => ({ ...prev, [pickKey(position, true)]: 0 }));
    router.refresh();
    return result;
  };
  const clear = () => {
    setMissingSaved({});
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  };
  return (
    <PackingContext.Provider value={{ active, gate, report, clear }}>
      <StateContext.Provider value={{ picked, missing, setPicked, saveMissing, scan, startOver, pickError, altMissing }}>
        {children}
      </StateContext.Provider>
    </PackingContext.Provider>
  );
}

/** The pick list: tick or scan each item into the box, or say it isn't on the shelf. */
export function PackList({ lines }: { lines: PackLine[] }) {
  const { picked, missing, setPicked, saveMissing, scan, startOver, pickError } = useContext(StateContext)!;
  const [code, setCode] = useState("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [finding, setFinding] = useState<string | null>(null);
  const [scanning, startScan] = useTransition();
  const rows = pickRows(lines, missing);
  const units = rows.reduce((n, r) => n + r.need, 0);
  const done = rows.reduce((n, r) => n + Math.min(picked[r.key] ?? 0, r.need), 0);
  const all = done === units;
  const hasShelves = lines.some((l) => l.shelf);

  // The database decides: what the code matches, and whether there's room for one more.
  const onScan = () => {
    const value = code.trim();
    setCode("");
    if (!value) return;
    startScan(async () => {
      const result = await scan(value);
      setSaid(result.ok ? { ok: true, text: `${result.name}: ${result.qty} of ${result.need}` } : { ok: false, text: result.error });
    });
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-[14px]">
          <span className={cn("text-[1.4rem] font-extrabold tabular-nums", all && units > 0 && "text-success")}>
            {done}/{units}
          </span>{" "}
          <span className="text-muted">units picked</span>
          {hasShelves ? <span className="text-muted"> · in shelf order</span> : null}
        </p>
        {done > 0 || Object.keys(missing).length > 0 ? (
          <button
            type="button"
            onClick={() => void startOver()}
            className="text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Start over
          </button>
        ) : null}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", all ? "bg-success" : "bg-chart")}
          style={{ width: `${units ? (done / units) * 100 : 100}%` }}
        />
      </div>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          onScan();
        }}
      >
        <label className="block">
          <span className="text-[13px] font-semibold">Scan or type a barcode or SKU</span>
          <input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="Scan the item, or type and press Enter"
            className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-paper px-3.5 text-[15px] uppercase tabular-nums placeholder:normal-case focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          />
        </label>
        <p role="status" className={cn("mt-1.5 min-h-5 text-[13px] font-semibold", pickError || !said?.ok ? "text-error" : "text-success")}>
          {pickError ?? (scanning ? "Checking…" : said?.text)}
        </p>
      </form>

      <ul className="mt-2 divide-y divide-line border-y border-line">
        {rows.map((r) => (
          <li key={r.key} className={cn(r.alt && "bg-pink/[0.04]")}>
            <TickRow
              row={r}
              count={Math.min(picked[r.key] ?? 0, r.need)}
              onToggle={() => setPicked(r.key, (picked[r.key] ?? 0) >= r.need ? 0 : r.need)}
              onCount={(n) => setPicked(r.key, Math.max(0, Math.min(r.need, n)))}
            />
            {!r.alt ? (
              <LineState
                line={r.line}
                missing={missing[r.key] ?? null}
                finding={finding === r.key}
                onFind={() => setFinding(r.key)}
                onCancel={() => setFinding(null)}
                onMissing={(m) => {
                  // Fewer to pick now: a count already past it comes down to match.
                  const room = r.line.qty - r.line.paymentShort - m.qty;
                  if ((picked[r.key] ?? 0) > room) setPicked(r.key, Math.max(0, room));
                  saveMissing({ ...missing, [r.key]: m });
                  setFinding(null);
                }}
                onUndo={() => {
                  const next = { ...missing };
                  delete next[r.key];
                  saveMissing(next);
                }}
              />
            ) : (
              <AltMissing row={r} count={Math.min(picked[r.key] ?? 0, r.need)} onSaid={setSaid} />
            )}
          </li>
        ))}
      </ul>
      {all && units > 0 ? (
        <p className="stamp-in mt-4 text-[14px] font-bold text-success" role="status">
          Everything that&apos;s here is picked.
        </p>
      ) : null}
    </div>
  );
}

function TickRow({ row, count, onToggle, onCount }: { row: PickRow; count: number; onToggle: () => void; onCount: (n: number) => void }) {
  const l = row.line;
  const alt = row.alt ? l.shortfall?.alternative : null;
  // Missing units still waiting on the customer (or for stock) keep the line open, however much
  // of it is in the box: it never shows as done while the order can't go out.
  const waiting = !row.alt && l.shortfall !== null && !l.shortfall.resolved;
  const complete = row.need > 0 && count >= row.need && !waiting;
  const name = alt ? alt.name : l.name;
  const image = alt ? alt.image : l.image;
  const [refused, setRefused] = useState(false);
  const [open, setOpen] = useState(false);
  const tickButton = useRef<HTMLButtonElement>(null);
  const countInput = useRef<HTMLInputElement>(null);
  if (row.need === 0) {
    return (
      <div className="flex items-center gap-3.5 pb-1 pt-3 opacity-70">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-[6px] border-2 border-dashed border-ink/25" />
        <Thumb src={image} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-muted line-through decoration-error/70 decoration-2">
            {l.qty} × {name}
          </span>
          <span className="block text-[13px] text-muted">
            {l.sku}
            {l.option ? ` · ${l.option}` : ""} · nothing to pick
          </span>
        </span>
      </div>
    );
  }
  // Pressing the big tick on a line of several doesn't count them: the counter below has to.
  const refuse = () => {
    setRefused(true);
    countInput.current?.focus();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tickButton.current?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-5px)" },
          { transform: "translateX(5px)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(3px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 380, easing: "ease-out" },
      );
    }
  };
  const sheetItem: SheetItem = {
    name,
    option: alt ? null : l.option,
    sku: alt ? (alt.sku ?? "") : l.sku,
    barcode: alt ? alt.barcode : l.barcode,
    shelf: alt ? null : l.shelf,
    need: row.need,
    unitCents: alt ? null : l.unitCents,
    insteadOf: alt ? l.name : null,
    info: alt
      ? {
          brand: null,
          description: null,
          images: alt.image ? [alt.image] : [],
          swatch: null,
          specs: [],
          weightGrams: null,
          dimensions: null,
          storeUrl: null,
        }
      : l.info,
  };
  const several = row.need > 1;
  return (
    <div className="py-3">
      <div className={cn("flex items-center gap-3.5 transition-opacity", complete && "opacity-60")}>
        <button
          ref={tickButton}
          type="button"
          role="checkbox"
          aria-checked={complete}
          aria-label={`${name}: ${complete ? "picked" : "not picked"}${several ? `, ${count} of ${row.need} counted` : ""}`}
          onClick={() => (several ? refuse() : onToggle())}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-[6px] border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink/40",
            complete ? "border-ink bg-ink text-paper" : refused ? "border-error bg-error/10" : "border-ink/30 hover:border-ink",
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className={cn("tick-draw", complete && "tick-on")} />
          </svg>
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="-my-1 flex min-w-0 flex-1 items-center gap-3.5 rounded-xl py-1 pr-1 text-left transition-colors hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink/40"
        >
          <Thumb src={image} />
          <span className="min-w-0 flex-1">
            {alt ? (
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.12em] text-pink">Instead of {l.name}</span>
            ) : null}
            <span className="relative inline-block max-w-full">
              <span className="block truncate text-[15px] font-semibold">
                <span className="tabular-nums">{row.need} ×</span> {name}
              </span>
              <span aria-hidden="true" className={cn("scratch", complete && "scratch-on")} />
            </span>
            <span className="block text-[13px] text-muted">
              {!alt && l.shelf ? <span className="font-bold text-ink">Shelf {l.shelf} · </span> : null}
              {alt ? alt.sku : l.sku}
              {!alt && l.option ? ` · ${l.option}` : ""}
              {!alt && row.need < l.qty ? (
                <span className={cn("font-semibold", waiting ? "text-error" : "text-warning")}>
                  {" "}
                  · {l.qty - row.need} of {l.qty} missing
                  {waiting ? (l.shortfall?.choice === "wait" ? ", waiting for stock" : ", the customer is choosing") : ""}
                </span>
              ) : null}
            </span>
          </span>
          <span className="shrink-0 text-right text-[13px] tabular-nums text-muted">{alt ? "Swap" : formatRand(l.lineTotalCents)}</span>
        </button>
      </div>
      {refused && !complete ? (
        <p role="alert" className="ml-[2.625rem] mt-2 text-[13px] font-bold text-error">
          Confirm the quantity below: count all {row.need} into the box.
        </p>
      ) : null}
      {several ? <UnitCounter ref={countInput} name={name} need={row.need} count={count} onCount={onCount} /> : null}
      <ItemSheet item={sheetItem} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/**
 * Lines with more than one unit (2 pens or 432 for a school): a count staff can type, or step with − and +. It can never go
 * past what was ordered: typing more snaps back to the order quantity and says so.
 */
function UnitCounter({
  ref,
  name,
  need,
  count,
  onCount,
}: {
  ref?: React.Ref<HTMLInputElement>;
  name: string;
  need: number;
  count: number;
  onCount: (n: number) => void;
}) {
  // While typing, the box shows what's typed (even empty); otherwise the saved count, which scans also move.
  const [draft, setDraft] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const step =
    "grid size-9 shrink-0 place-items-center rounded-full border border-line-strong text-[17px] font-bold leading-none hover:border-ink disabled:opacity-35 disabled:hover:border-line-strong";
  const set = (n: number) => {
    setOver(false);
    onCount(Math.max(0, Math.min(need, n)));
  };
  return (
    <div className="ml-[2.625rem] mt-2.5">
      <div role="group" aria-label={`${name}: ${count} of ${need} picked`} className="flex items-center gap-2.5">
        <button type="button" aria-label="One fewer" disabled={count === 0} onClick={() => set(count - 1)} className={step}>
          −
        </button>
        <label className="flex items-baseline gap-1">
          <span className="sr-only">Units picked of {need}</span>
          <input
            ref={ref}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={String(need).length + 1}
            value={draft ?? String(count)}
            onFocus={(e) => {
              setDraft(String(count));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              if (digits === "") return setDraft("");
              const n = Number(digits);
              if (n > need) {
                setDraft(String(need));
                setOver(true);
                onCount(need);
                return;
              }
              setDraft(String(n));
              setOver(false);
              onCount(n);
            }}
            onBlur={() => setDraft(null)}
            onKeyDown={(e) => {
              // Enter keeps the figure and stays out of the scan box's form.
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className={cn(
              "h-9 rounded-lg border bg-paper px-2 text-center text-[16px] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-pink/25",
              over ? "border-warning" : "border-line-strong focus:border-ink",
            )}
            style={{ width: `${String(need).length + 2}ch` }}
          />
          <span className="text-[15px] font-semibold tabular-nums text-muted">/{need}</span>
        </label>
        <button type="button" aria-label="One more" disabled={count >= need} onClick={() => set(count + 1)} className={step}>
          +
        </button>
        <span aria-hidden="true" className="relative h-1 min-w-10 flex-1 overflow-hidden rounded-full bg-ink/10">
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-ink transition-[width] duration-200"
            style={{ width: `${(count / need) * 100}%` }}
          />
        </span>
      </div>
      <p role="status" className="mt-1 min-h-4 text-[12px] font-semibold text-warning">
        {over ? `Only ${need} ordered. Extra units stay on the shelf.` : ""}
      </p>
    </div>
  );
}

function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- the store serves its own optimised WebP
    <img src={src} alt="" className="size-11 shrink-0 rounded-lg bg-tint-sand object-cover" />
  ) : (
    <span className="size-11 shrink-0 rounded-lg bg-tint-sand" />
  );
}

/** Under each ordered item: "Can't find it?", the marked shortfall, or where the customer's choice stands. */
function LineState({
  line,
  missing,
  finding,
  onFind,
  onCancel,
  onMissing,
  onUndo,
}: {
  line: PackLine;
  missing: Missing | null;
  finding: boolean;
  onFind: () => void;
  onCancel: () => void;
  onMissing: (m: Missing) => void;
  onUndo: () => void;
}) {
  const s = line.shortfall;
  const pickable = line.qty - line.paymentShort;
  if (s) return <ShortfallState s={s} line={line} />;
  if (finding) return <MissingForm line={line} max={pickable} onCancel={onCancel} onDone={onMissing} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-3 pl-[2.6rem] text-[13px]">
      {line.paymentShort > 0 ? (
        <span className="font-semibold text-warning">
          {line.paymentShort} already short at payment: the customer will be asked{missing ? "" : " when you report"}.
        </span>
      ) : null}
      {missing ? (
        <span className="font-semibold text-error">
          {missing.qty} {missing.reason === "out_of_stock" ? "out of stock (shelf empty)" : "missing"}
          {missing.alt ? `, offering ${missing.alt.name}` : ""}.{" "}
          <button type="button" onClick={onUndo} className="text-muted underline underline-offset-4 hover:text-ink">
            Found it
          </button>
        </span>
      ) : pickable > 0 ? (
        <button
          type="button"
          onClick={onFind}
          className="inline-flex h-8 items-center rounded-lg bg-error/10 px-3 font-semibold text-error transition-colors hover:bg-error/15"
        >
          Can&apos;t find it?
        </button>
      ) : null}
    </div>
  );
}

function MissingForm({ line, max, onCancel, onDone }: { line: PackLine; max: number; onCancel: () => void; onDone: (m: Missing) => void }) {
  const [qty, setQty] = useState(String(max));
  const [reason, setReason] = useState<Reason | null>(null);
  const [code, setCode] = useState("");
  const [alt, setAlt] = useState<Alternative | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const n = Number.parseInt(qty, 10);
  const valid = Number.isInteger(n) && n >= 1 && n <= max;
  const find = () =>
    start(async () => {
      setError("");
      const result = await lookupAlternative(code);
      if (!result.ok) return setError(result.error);
      if (result.item.sku === line.sku) return setError("That's the same item. Choose a different one.");
      setAlt(result.item);
    });
  return (
    <div className="mb-3 ml-[2.6rem] border-l-2 border-error pl-4">
      <p className="text-[14px] font-bold">What&apos;s wrong?</p>
      <div role="radiogroup" aria-label="Why it can't be packed" className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(["missing", "out_of_stock"] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-left transition-colors",
              reason === r ? "border-ink bg-ink/[0.05]" : "border-line-strong hover:border-ink",
            )}
          >
            <span className="block text-[14px] font-bold">{r === "missing" ? "Missing" : "Out of stock"}</span>
            <span className="block text-[12px] text-muted">
              {r === "missing"
                ? "Not where it should be. Stock drops by the missing units."
                : "The shelf is empty. Stock goes to 0 and the store stops selling it."}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <label className="w-28">
          <span className="text-[12px] font-semibold text-muted">How many missing</span>
          <input
            type="number"
            min={1}
            max={max}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-[15px] tabular-nums focus:border-ink focus:outline-none"
          />
        </label>
        <span className="text-[13px] text-muted">of {max}</span>
      </div>
      <p className="mt-4 text-[13px] font-semibold">Offer something instead (optional)</p>
      <p className="text-[12px] text-muted">The customer never pays more. If it costs less, they get the difference back.</p>
      {alt ? (
        <div className="mt-2 flex items-center gap-3">
          <span className="min-w-0 flex-1 text-[14px]">
            <span className="font-semibold">{alt.name}</span>{" "}
            <span className="text-muted">
              · {formatRand(alt.priceCents)} · {alt.available} free to sell
            </span>
            {alt.available < n ? (
              <span className="block text-[12px] font-semibold text-error">Not enough free to sell for this.</span>
            ) : null}
          </span>
          <button type="button" onClick={() => setAlt(null)} className="text-[13px] font-semibold text-muted underline underline-offset-4">
            Remove
          </button>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                find();
              }
            }}
            placeholder="Scan or type its SKU"
            className="h-10 min-w-0 flex-1 rounded-xl border border-line-strong bg-paper px-3 text-[14px] uppercase placeholder:normal-case focus:border-ink focus:outline-none"
          />
          <button
            type="button"
            onClick={find}
            disabled={pending || !code.trim()}
            className="h-10 rounded-full border border-line-strong px-4 text-[13px] font-semibold disabled:opacity-50"
          >
            {pending ? "Finding…" : "Find"}
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-1.5 text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          disabled={!valid || !reason || (alt !== null && alt.available < n)}
          onClick={() => reason && onDone({ qty: n, alt, reason })}
          className="h-10 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper disabled:opacity-40"
        >
          {reason === "out_of_stock" ? "Mark out of stock" : "Mark missing"}
        </button>
        <button type="button" onClick={onCancel} className="h-10 px-2 text-[14px] font-semibold text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}

const CHOICE_WORDS = {
  alternative: "the alternative",
  wait: "to wait for stock",
  refund: "a refund",
} as const;

/** A reported shortfall: waiting on the customer, waiting for stock, swapped, or refunded. */
function ShortfallState({ s, line }: { s: Shortfall; line: PackLine }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const act = (run: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError("");
      const result = await run();
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  // A swap or a refund can't be undone, so recording one for the customer asks first, with the money.
  const [asking, setAsking] = useState<{
    question: string;
    yes: string;
    run: () => Promise<{ ok: true } | { ok: false; error: string }>;
  } | null>(null);
  const refund = Math.max(0, s.qty * line.unitCents - s.creditKeptCents);
  const askRefund = () =>
    setAsking({
      question: `Record a refund for the customer? ${formatRand(refund)} goes back to how they paid. It can't be undone.`,
      yes: "Yes, refund it",
      run: () => chooseForCustomer(s.id, "refund"),
    });
  const askAlternative = (o: Shortfall["options"][number]) => {
    const credit = Math.max(0, s.qty * (line.unitCents - o.unitCents) - s.creditKeptCents);
    setAsking({
      question: `Record ${s.qty > 1 ? `${s.qty} × ` : ""}${o.name} for the customer?${credit > 0 ? ` ${formatRand(credit)} goes to their wallet.` : ""} It can't be changed afterwards.`,
      yes: "Yes, send it",
      run: () => chooseForCustomer(s.id, "alternative", o.variantId),
    });
  };
  const who = s.chosenBy === "auto" ? "No answer in 24 hours, so" : s.chosenBy === "staff" ? "Staff recorded" : "The customer chose";
  if (asking) {
    return (
      // Flat, held by an ink rule: the question, then the two ways out.
      <div className="mb-3 ml-[2.6rem] border-l-2 border-ink pl-4 text-[13px]" aria-live="polite">
        <p className="text-[14px] font-bold">{asking.question}</p>
        <p className="mt-0.5 text-muted">Only if the customer told you so.</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            autoFocus
            disabled={pending}
            onClick={() => {
              const run = asking.run;
              act(async () => {
                const result = await run();
                setAsking(null);
                return result;
              });
            }}
            className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-40"
          >
            {pending ? "Saving…" : asking.yes}
          </button>
          <button type="button" onClick={() => setAsking(null)} className="text-[13px] font-semibold text-muted hover:text-ink">
            Go back
          </button>
        </div>
        {error ? (
          <p role="alert" className="mt-1 font-semibold text-error">
            {error}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="pb-3 pl-[2.6rem] text-[13px]">
      {s.choice === null ? (
        <>
          {s.failedName ? (
            <p className="mb-1 font-semibold text-error">
              They chose {s.failedName}, but it wasn&apos;t on the shelf either. Offered again without it.
              {s.creditKeptCents > 0 ? (
                <span className="font-normal text-muted">
                  {" "}
                  They&apos;d already spent its {formatRand(s.creditKeptCents)} difference, so that comes off their next choice and waiting
                  isn&apos;t offered.
                </span>
              ) : null}
            </p>
          ) : null}
          <p>
            <span className="font-bold text-warning">{s.qty} missing · waiting for the customer.</span>{" "}
            <span className="text-muted">
              They choose until {formatDateTimeSA(s.decideBy)}, then it&apos;s refunded automatically.
              {s.options.length === 0
                ? " Nothing in stock was close enough to offer instead."
                : ` Offered ${s.options.length} alternative${s.options.length === 1 ? "" : "s"}.`}
            </span>
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-muted">They phoned? Record their choice:</span>
            {s.options.map((o) => (
              <ChoiceButton key={o.variantId} disabled={pending} onClick={() => askAlternative(o)}>
                {o.name} · {formatRand(o.unitCents)}
              </ChoiceButton>
            ))}
            {s.creditKeptCents === 0 ? (
              <ChoiceButton disabled={pending} onClick={() => act(() => chooseForCustomer(s.id, "wait"))}>
                Wait
              </ChoiceButton>
            ) : null}
            <ChoiceButton disabled={pending} onClick={askRefund}>
              Refund
            </ChoiceButton>
          </p>
        </>
      ) : s.choice === "refund" ? (
        <p>
          <span className="font-bold text-error">
            {s.qty} missing · {who === "No answer in 24 hours, so" ? `${who} refunded` : `${who} a refund`}: {formatRand(s.refundCents)}.
          </span>{" "}
          <span className="text-muted">Listed under Payments → Refunds due.</span>
        </p>
      ) : s.choice === "alternative" ? (
        <p>
          <span className="font-bold text-pink">
            {who} {CHOICE_WORDS.alternative}: pick {s.alternative?.name} below.
          </span>
          {s.creditCents > 0 ? (
            <span className="text-muted"> It costs less, so the {formatRand(s.creditCents)} difference went to their wallet.</span>
          ) : null}
        </p>
      ) : s.resolved ? (
        <p className="font-bold text-success">Back in stock: pick all {line.qty} above.</p>
      ) : (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-bold text-warning">
            {s.qty} missing · {who} {CHOICE_WORDS.wait}. The box waits.
          </span>
          <ChoiceButton disabled={pending} onClick={() => act(() => markRestocked(s.id))}>
            It&apos;s back: put it in the box
          </ChoiceButton>
          <ChoiceButton disabled={pending} onClick={askRefund}>
            Refund instead
          </ChoiceButton>
        </p>
      )}
      {error ? (
        <p role="alert" className="mt-1 font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ChoiceButton({ children, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="h-8 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-semibold hover:border-ink disabled:opacity-50"
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * Under a chosen alternative: it can be missing too. Reporting it undoes the swap (stock and wallet)
 * and the customer chooses again; anything already in the box goes back on the shelf.
 */
function AltMissing({
  row,
  count,
  onSaid,
}: {
  row: PickRow;
  count: number;
  /** Shown in the list's status line, since this row goes once the swap is cancelled. */
  onSaid: (said: { ok: boolean; text: string }) => void;
}) {
  const { altMissing } = useContext(StateContext)!;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const name = row.line.shortfall?.alternative?.name ?? "the alternative";
  if (count >= row.need) return null;
  if (!open) {
    return (
      <div className="pb-3 pl-[2.6rem] text-[13px]">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-8 items-center rounded-lg bg-error/10 px-3 font-semibold text-error transition-colors hover:bg-error/15"
        >
          Can&apos;t find it?
        </button>
      </div>
    );
  }
  const report = () =>
    start(async () => {
      if (!reason) return;
      const result = await altMissing(row.line.position, reason);
      if (!result.ok) return setError(result.error);
      setOpen(false);
      onSaid({
        ok: true,
        text: `Swap cancelled.${result.found > 0 ? ` Put the ${result.found} you found back on the shelf.` : ""} The customer chooses again.`,
      });
    });
  return (
    <div className="mb-3 ml-[2.6rem] border-l-2 border-error pl-4">
      <p className="text-[14px] font-bold">What&apos;s wrong with {name}?</p>
      <div role="radiogroup" aria-label="Why it can't be packed" className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(["missing", "out_of_stock"] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              "rounded-xl border px-3.5 py-2.5 text-left transition-colors",
              reason === r ? "border-ink bg-ink/[0.05]" : "border-line-strong hover:border-ink",
            )}
          >
            <span className="block text-[14px] font-bold">{r === "missing" ? "Missing" : "Out of stock"}</span>
            <span className="block text-[12px] text-muted">
              {r === "missing"
                ? "Not where it should be. Stock drops by the units not found."
                : "The shelf is empty. Stock goes to 0 and the store stops selling it."}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-muted">
        The swap is cancelled{count > 0 ? `, so put the ${count} in the box back on the shelf` : ""}. The customer chooses again, and is
        never offered this one again.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!reason || pending}
          onClick={report}
          className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-paper transition-colors hover:bg-ink-soft disabled:opacity-40"
        >
          {pending ? "Reporting…" : "Report it"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setReason(null);
            setError(null);
          }}
          className="text-[14px] font-semibold text-muted hover:text-ink"
        >
          Cancel
        </button>
      </div>
      <p role="alert" className="mt-2 min-h-5 text-[13px] font-semibold text-error">
        {error}
      </p>
    </div>
  );
}
