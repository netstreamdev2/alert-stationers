"use client";

import { useEffect, useId, useRef, useState } from "react";
import { canSearch, searchPlaces, type Place } from "@/lib/geocode";
import { cn } from "@/lib/cn";

/** Search for an address in KZN. Choosing a result moves the map and the pin there. */
export function PlaceSearch({ onPick, className }: { onPick: (p: Place) => void; className?: string }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState<"idle" | "searching" | "none" | "failed">("idle");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    // Too short to search: the list just hides (see `short` below).
    if (q.length < 3) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setState("searching");
      searchPlaces(q, ctrl.signal)
        .then((r) => {
          setResults(r);
          setActive(r.length ? 0 : -1);
          setState(r.length ? "idle" : "none");
          setOpen(true);
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== "AbortError") setState("failed");
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  // Clicking anywhere else closes the list.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  const pick = (p: Place) => {
    onPick(p);
    setQuery(p.name);
    setOpen(false);
  };

  if (!canSearch) return null;
  const short = query.trim().length < 3;
  const showList = open && !short && (results.length > 0 || state === "none" || state === "failed");
  return (
    <div ref={box} className={cn("relative", className)}>
      <input
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-activedescendant={showList && active >= 0 ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        aria-label="Search for the store's address"
        placeholder="Search an address in KZN, like 12 Smith Street, Durban"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const p = short ? undefined : results[active];
            if (p) pick(p);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-12 w-full rounded-full border border-line-strong bg-paper pl-5 pr-24 text-[15px] text-ink placeholder:text-muted/80 focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
      />
      <span
        className="pointer-events-none absolute inset-y-0 right-5 flex items-center text-[12px] font-semibold text-muted"
        aria-live="polite"
      >
        {!short && state === "searching" ? "Searching…" : ""}
      </span>
      {showList ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+0.375rem)] z-10 overflow-hidden rounded-tile border border-line-strong bg-paper py-1.5"
        >
          {results.map((p, i) => (
            <li
              key={p.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer px-5 py-2.5", i === active && "bg-ink/[0.05]")}
            >
              <span className="block text-[14px] font-semibold">{p.name}</span>
              {p.detail ? <span className="block text-[12px] text-muted">{p.detail}</span> : null}
            </li>
          ))}
          {state === "none" ? (
            <li className="px-5 py-3 text-[13px] text-muted">
              Nothing found in KZN. Try the street and the town, or drop the pin by clicking the map.
            </li>
          ) : null}
          {state === "failed" ? (
            <li className="px-5 py-3 text-[13px] text-error">
              Search isn&apos;t working right now. Click the map to place the pin instead.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
