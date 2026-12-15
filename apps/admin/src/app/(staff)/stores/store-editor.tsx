"use client";

import { formatPhone, parsePhone } from "@alert/core/stores";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Field, Input, Section, Select, Textarea } from "@/components/form";
import { StoreMap, type Point } from "@/components/store-map";
import { Switch } from "@/components/switch";
import { cn } from "@/lib/cn";
import { placeAt, type Place } from "@/lib/geocode";
import type { AdminStore } from "@/lib/stores";
import { saveStore } from "./actions";
import { closedWeek, fromWeek, HoursEditor, toWeek, type DayDraft } from "./hours-editor";
import { PlaceSearch } from "./place-search";
import { ShopperPreview } from "./shopper-preview";

const READY = [1, 2, 3, 4, 6, 12, 24, 48, 72];
const HOLD = [1, 2, 3, 5, 7, 10, 14, 21, 30];

/** "Gateway Theatre of Shopping" → "GATEWAY-THEATRE" (2–16 capitals, numbers and dashes). */
function codeFrom(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  let code = "";
  for (const w of words) {
    const next = code ? `${code}-${w}` : w;
    if (next.length > 16) break;
    code = next;
  }
  return code || words[0]?.slice(0, 16) || "";
}

/**
 * Adding or changing a store: where it is (search, then drag the pin to the door), its details,
 * opening hours, and how collection works there. The preview shows what shoppers will see.
 */
export function StoreEditor({ store }: { store: AdminStore | null }) {
  const router = useRouter();
  const [name, setName] = useState(store?.name ?? "");
  const [code, setCode] = useState(store?.code ?? "");
  const [codeTouched, setCodeTouched] = useState(Boolean(store));
  const [active, setActive] = useState(store?.active ?? true);
  const [collects, setCollects] = useState(store?.collects ?? true);
  const [street, setStreet] = useState(store?.street ?? "");
  const [suburb, setSuburb] = useState(store?.suburb ?? "");
  const [city, setCity] = useState(store?.city ?? "");
  const [postalCode, setPostalCode] = useState(store?.postalCode ?? "");
  const [pin, setPin] = useState<Point | null>(store?.lat != null && store.lng != null ? { lat: store.lat, lng: store.lng } : null);
  const [focus, setFocus] = useState<(Point & { zoom?: number }) | null>(pin ? { ...pin, zoom: 15 } : null);
  const [phone, setPhone] = useState(store?.phone ? formatPhone(store.phone) : "");
  const [note, setNote] = useState(store?.collectNote ?? "");
  const [readyHours, setReadyHours] = useState<number | null>(store?.readyHours ?? null);
  const [holdDays, setHoldDays] = useState<number | null>(store?.holdDays ?? null);
  const [sameHours, setSameHours] = useState(store?.collectSameHours ?? true);
  const [open, setOpen] = useState<DayDraft[]>(store ? toWeek(store.hours.filter((h) => h.kind === "open")) : closedWeek());
  const [collect, setCollect] = useState<DayDraft[]>(
    store && !store.collectSameHours ? toWeek(store.hours.filter((h) => h.kind === "collect")) : closedWeek(),
  );
  const [suggested, setSuggested] = useState<Place | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, start] = useTransition();
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const first = useRef(true);

  const openHours = useMemo(() => fromWeek(open, "open"), [open]);
  const collectHours = useMemo(() => (sameHours ? openHours : fromWeek(collect, "collect")), [sameHours, openHours, collect]);

  // Anything changed since the last save? Then leaving the page asks first.
  const snapshot = JSON.stringify([
    name,
    code,
    active,
    collects,
    street,
    suburb,
    city,
    postalCode,
    pin,
    phone,
    note,
    readyHours,
    holdDays,
    sameHours,
    open,
    collect,
  ]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setDirty(true);
  }, [snapshot]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const applyPlace = (p: Place) => {
    if (p.street) setStreet(p.street);
    if (p.suburb) setSuburb(p.suburb);
    if (p.city) setCity(p.city);
    if (p.postalCode) setPostalCode(p.postalCode);
    setSuggested(null);
  };

  const movePin = (p: Point) => {
    setPin(p);
    setSuggested(null);
    // Offer the address at the new spot; never overwrite what staff typed.
    void placeAt(p.lat, p.lng)
      .then((found) => {
        if (found?.street && found.street !== street) setSuggested(found);
      })
      .catch(() => {});
  };

  const save = () =>
    start(async () => {
      setResult(null);
      const r = await saveStore({
        id: store?.id ?? null,
        name,
        code,
        active,
        collects,
        street,
        suburb,
        city,
        postalCode,
        lat: pin?.lat ?? null,
        lng: pin?.lng ?? null,
        phone,
        collectNote: note,
        readyHours,
        holdDays,
        collectSameHours: sameHours,
        hours: [...openHours, ...(sameHours ? [] : fromWeek(collect, "collect"))],
      });
      setResult(r);
      if (r.ok) {
        setDirty(false);
        setSaved(true);
        // A beat to see the tick, then back to every store with this one pointed out.
        setTimeout(() => router.push(`/stores?saved=${encodeURIComponent(r.code)}`), 900);
      }
    });

  const phoneBad = phone.trim() !== "" && !parsePhone(phone);
  return (
    <div>
      {/* Where it is: the map leads, with search on top and the pin to drag. */}
      <div className="relative mt-6">
        <StoreMap pin={pin} onPin={movePin} focus={focus} className="h-[26rem] rounded-card lg:h-[30rem]" />
        <PlaceSearch
          className="absolute left-4 right-4 top-4 sm:right-auto sm:w-[28rem]"
          onPick={(p) => {
            setPin({ lat: p.lat, lng: p.lng });
            setFocus({ lat: p.lat, lng: p.lng, zoom: 17 });
            applyPlace(p);
          }}
        />
        <p className="absolute bottom-4 left-4 max-w-[calc(100%-2rem)] rounded-[0.375rem] bg-ink px-3 py-1.5 text-[12px] font-semibold text-paper">
          {pin ? (
            <>
              Drag the pin to the front door{" "}
              <span className="font-normal tabular-nums opacity-70">
                · {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
              </span>
            </>
          ) : (
            "Search above, or click the map where the store is"
          )}
        </p>
      </div>
      {suggested ? (
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 text-[14px]" role="status">
          <span className="text-muted">The pin is at</span>
          <span className="font-semibold">
            {suggested.name}
            {suggested.suburb ? `, ${suggested.suburb}` : ""}
          </span>
          <button type="button" onClick={() => applyPlace(suggested)} className="font-semibold text-pink underline underline-offset-4">
            Use this address
          </button>
        </p>
      ) : null}

      <div className="mt-8 grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <Section title="The store" description="How it's named for shoppers and staff.">
            <Field label="Name" hint="As shoppers know it, like the centre or street it's on.">
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!codeTouched) setCode(codeFrom(e.target.value));
                }}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Store code" hint="Short, for staff and links. Made from the name; change it if you like.">
                <Input
                  value={code}
                  maxLength={16}
                  onChange={(e) => {
                    setCodeTouched(true);
                    setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""));
                  }}
                  className="uppercase tabular-nums"
                />
              </Field>
              <Field
                label="Phone"
                hint={
                  phoneBad ? (
                    <span className="font-semibold text-error">A South African number, like 031 123 4567</span>
                  ) : (
                    "Shoppers can call it from the app."
                  )
                }
              >
                <Input
                  value={phone}
                  inputMode="tel"
                  autoComplete="off"
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => {
                    const e164 = parsePhone(phone);
                    if (e164) setPhone(formatPhone(e164));
                  }}
                  className={cn(phoneBad && "border-error")}
                />
              </Field>
            </div>
            <Switch checked={active} onChange={setActive} label={active ? "Open for business" : "Closed for now (hidden from shoppers)"} />
          </Section>

          <Section title="Address" description="Filled from the search or the pin. Check it reads the way shoppers would say it.">
            <Field label="Street address">
              <Input value={street} maxLength={120} onChange={(e) => setStreet(e.target.value)} placeholder="Shop 12, 1 Long Street" />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem]">
              <Field label="Suburb">
                <Input value={suburb} maxLength={80} onChange={(e) => setSuburb(e.target.value)} />
              </Field>
              <Field label="City or town">
                <Input value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} />
              </Field>
              <Field label="Postal code">
                <Input
                  value={postalCode}
                  inputMode="numeric"
                  maxLength={4}
                  onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ""))}
                  className="tabular-nums"
                />
              </Field>
            </div>
          </Section>

          <Section title="Opening hours" description="South African time. One stretch a day.">
            <HoursEditor week={open} onChange={setOpen} name="Opening hours" />
          </Section>

          <Section
            title="Collection"
            description="Whether shoppers can choose this store at checkout, and what to expect when they come in."
          >
            <Switch checked={collects} onChange={setCollects} label={collects ? "Shoppers can collect here" : "No collection here"} />
            <div className={cn("space-y-5", !collects && "opacity-50")}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Orders are ready within" hint="After payment. Shoppers see it before they choose.">
                  <Select value={readyHours ?? ""} onChange={(e) => setReadyHours(e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Choose…</option>
                    {READY.map((h) => (
                      <option key={h} value={h}>
                        {h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${h / 24} day${h === 24 ? "" : "s"}`}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="We keep an order for" hint="How long it waits to be collected.">
                  <Select value={holdDays ?? ""} onChange={(e) => setHoldDays(e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Choose…</option>
                    {HOLD.map((d) => (
                      <option key={d} value={d}>
                        {d} day{d === 1 ? "" : "s"}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Switch checked={sameHours} onChange={setSameHours} label="Collect any time the store is open" />
              {!sameHours ? (
                <div>
                  <p className="mb-2 text-[13px] text-muted">
                    Collection hours, inside the opening hours (say the counter closes earlier).
                  </p>
                  <HoursEditor week={collect} onChange={setCollect} name="Collection hours" />
                </div>
              ) : null}
              <Field label="When you collect" hint={`Where to go and what to bring. ${400 - note.length} characters left.`}>
                <Textarea
                  rows={4}
                  maxLength={400}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="For example: come to the collection counter at the back, and show your collection code."
                />
              </Field>
            </div>
          </Section>
        </div>

        <aside className="xl:sticky xl:top-6 xl:self-start">
          <p className="mb-3 text-[13px] font-bold">What shoppers see</p>
          <ShopperPreview
            name={name}
            street={street}
            suburb={suburb}
            city={city}
            postalCode={postalCode}
            phone={phone}
            hours={openHours}
            collectHours={collectHours}
            readyHours={readyHours}
            holdDays={holdDays}
            note={note}
            collects={collects && active}
          />
        </aside>
      </div>

      {/* The save bar stays in reach on long forms. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-8 border-t border-line bg-paper/90 px-5 py-4 backdrop-blur lg:-mx-10 lg:px-10">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={save}
            disabled={saving || saved}
            className={cn(
              "inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-[14px] font-semibold text-paper transition-colors",
              saved ? "bg-success" : "bg-ink hover:bg-ink-soft disabled:opacity-50",
            )}
          >
            {saved ? (
              <>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} className="tick-in" />
                </svg>
                {store ? "Saved" : "Store added"}
              </>
            ) : saving ? (
              "Saving…"
            ) : store ? (
              "Save changes"
            ) : (
              "Add the store"
            )}
          </button>
          <Link href="/stores" className="text-[14px] font-semibold text-muted hover:text-ink">
            {dirty ? "Leave without saving" : "Back to stores"}
          </Link>
          {saved ? (
            <p role="status" className="text-[14px] font-semibold text-success">
              {result?.message} Taking you to your stores…
            </p>
          ) : result && !saving ? (
            <p role={result.ok ? "status" : "alert"} className={cn("text-[14px] font-semibold", result.ok ? "text-success" : "text-error")}>
              {result.message}
            </p>
          ) : dirty ? (
            <p className="text-[13px] text-muted">Unsaved changes</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
