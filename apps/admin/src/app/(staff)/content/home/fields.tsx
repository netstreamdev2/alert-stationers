"use client";

import { shapeIds, shapes, toneIds, tones, type Cta, type Heading, type ImageRef, type ShapeId, type ToneId } from "@alert/content";
import Image from "next/image";
import { useId, useRef, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { Button, IconButton, TextField, Toggle } from "@/components/ui";
import { cn } from "@/lib/cn";
import { uploadBannerImage } from "./actions";

export type ErrorFor = (path: string) => string | undefined;

/** An empty optional text field means "not set". */
export const optional = (value: string) => (value.trim() === "" ? undefined : value);

/** Sets an optional field, or removes it when the value is undefined, so drafts stay schema-clean. */
export function withField<T extends object, K extends keyof T>(obj: T, key: K, value: T[K] | undefined): T {
  const next = { ...obj };
  if (value === undefined) Reflect.deleteProperty(next, key);
  else next[key] = value;
  return next;
}

export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <legend className="eyebrow float-left mb-4 w-full text-muted">{title}</legend>
      {children}
    </fieldset>
  );
}

export function CtaField({
  label,
  value,
  onChange,
  errorFor,
  path,
  optionalToggle,
}: {
  label: string;
  value: Cta | undefined;
  onChange: (value: Cta | undefined) => void;
  errorFor: ErrorFor;
  path: string;
  optionalToggle?: boolean;
}) {
  const on = value !== undefined;
  return (
    <div className="space-y-3 rounded-2xl bg-ink/[0.03] p-4">
      {optionalToggle ? (
        <Toggle label={label} checked={on} onChange={(checked) => onChange(checked ? { label: "Shop now", href: "/shop" } : undefined)} />
      ) : (
        <p className="text-[13px] font-semibold">{label}</p>
      )}
      {on ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Button text" value={value.label} max={32} onChange={(v) => onChange({ ...value, label: v })} error={errorFor(`${path}.label`)} />
          <TextField
            label="Goes to"
            value={value.href}
            onChange={(v) => onChange({ ...value, href: v.trim() })}
            error={errorFor(`${path}.href`)}
            hint="A page in this store, like /shop or /specials"
            placeholder="/shop"
          />
        </div>
      ) : null}
    </div>
  );
}

export function HeadingField({
  value,
  onChange,
  errorFor,
  path,
  max = 60,
}: {
  value: Heading;
  onChange: (value: Heading) => void;
  errorFor: ErrorFor;
  path: string;
  max?: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <TextField label="Heading" value={value.text} max={max} onChange={(v) => onChange({ ...value, text: v })} error={errorFor(`${path}.text`)} />
      <TextField
        label="Accent phrase"
        value={value.accent ?? ""}
        max={40}
        onChange={(v) => {
          const accent = optional(v);
          onChange(accent === undefined ? { text: value.text } : { ...value, accent });
        }}
        error={errorFor(`${path}.accent`)}
        hint="Optional. Shown in pink serif italic."
      />
    </div>
  );
}

/** An editable list with add, remove and reorder. */
export function ListField<T>({
  label,
  items,
  onChange,
  min,
  max,
  make,
  render,
  addLabel,
}: {
  label: string;
  items: T[];
  onChange: (items: T[]) => void;
  min: number;
  max: number;
  make: () => T;
  render: (item: T, index: number, set: (item: T) => void) => React.ReactNode;
  addLabel: string;
}) {
  const move = (from: number, to: number) => {
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item as T);
    onChange(next);
  };
  return (
    <div>
      <p className="text-[13px] font-semibold">
        {label} <span className="font-normal text-muted">({items.length} of up to {max})</span>
      </p>
      <ol className="mt-2 space-y-3">
        {items.map((item, index) => (
          <li key={index} className="flex gap-2">
            <div className="min-w-0 flex-1">{render(item, index, (value) => onChange(items.map((it, i) => (i === index ? value : it))))}</div>
            <div className="flex shrink-0 flex-col pt-6">
              <IconButton label="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}>
                <ArrowUpIcon />
              </IconButton>
              <IconButton label="Move down" disabled={index === items.length - 1} onClick={() => move(index, index + 1)}>
                <ArrowDownIcon />
              </IconButton>
              <IconButton label="Remove" disabled={items.length <= min} onClick={() => onChange(items.filter((_, i) => i !== index))}>
                <TrashIcon />
              </IconButton>
            </div>
          </li>
        ))}
      </ol>
      {items.length < max ? (
        <Button variant="quiet" className="mt-2 -ml-2" onClick={() => onChange([...items, make()])}>
          <PlusIcon className="size-4" /> {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

const toneSwatch: Record<ToneId, string> = {
  paper: "bg-surface ring-1 ring-inset ring-line-strong",
  ink: "bg-contrast",
  brand: "bg-brand",
  blush: "bg-tint-blush",
  sand: "bg-tint-sand",
  sage: "bg-tint-sage",
  sky: "bg-tint-sky",
  lilac: "bg-tint-lilac",
  butter: "bg-tint-butter",
};
const toneInk: Record<ToneId, string> = {
  paper: "text-ink",
  ink: "text-on-contrast",
  brand: "text-on-brand",
  blush: "text-ink",
  sand: "text-ink",
  sage: "text-ink",
  sky: "text-ink",
  lilac: "text-ink",
  butter: "text-ink",
};

/** Brand colours only. Every one is pre-checked for readable text. */
export function TonePicker({ value, onChange }: { value: ToneId; onChange: (value: ToneId) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold">Colour</legend>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {toneIds.map((id) => (
          <label
            key={id}
            className={cn(
              "flex h-14 cursor-pointer flex-col justify-end rounded-xl p-2 text-[12px] font-semibold outline-offset-2 has-checked:outline has-checked:outline-2 has-checked:outline-ink has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-pink",
              toneSwatch[id],
              toneInk[id],
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={value === id} onChange={() => onChange(id)} />
            {tones[id].label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const shapePreview: Record<ShapeId, string> = {
  card: "shape-card",
  crisp: "shape-crisp",
  notched: "shape-notched",
  arch: "shape-arch",
  ticket: "shape-ticket",
};

/** The shape library, each option drawn with the real shape. */
export function ShapePicker({ value, onChange, tone }: { value: ShapeId; onChange: (value: ShapeId) => void; tone: ToneId }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold">Shape</legend>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {shapeIds.map((id) => (
          <label
            key={id}
            title={shapes[id].hint}
            className="cursor-pointer rounded-xl p-2 text-center text-[12px] font-semibold text-muted has-checked:bg-ink/5 has-checked:text-ink has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-pink"
          >
            <input type="radio" name={name} className="sr-only" checked={value === id} onChange={() => onChange(id)} />
            <span aria-hidden="true" className={cn("mx-auto block h-12 w-full", toneSwatch[tone], shapePreview[id], "[--radius-card:0.9rem]")} />
            <span className="mt-1.5 block">{shapes[id].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface ProductOption {
  slug: string;
  name: string;
  brand: string;
  price: string;
  image: string | null;
  special: boolean;
}

/** Pick up to `max` products, in the order they'll show. */
export function ProductPicker({
  value,
  onChange,
  options,
  max,
  error,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  options: ProductOption[];
  max: number;
  error?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const bySlug = new Map(options.map((o) => [o.slug, o]));
  const q = query.trim().toLowerCase();
  const results = q
    ? options.filter((o) => !value.includes(o.slug) && `${o.name} ${o.brand}`.toLowerCase().includes(q)).slice(0, 8)
    : [];
  const move = (from: number, to: number) => {
    const next = [...value];
    const [slug] = next.splice(from, 1);
    next.splice(to, 0, slug as string);
    onChange(next);
  };

  return (
    <div>
      <p className="text-[13px] font-semibold">
        Products <span className="font-normal text-muted">({value.length} of up to {max}, in this order)</span>
      </p>
      <ol className="mt-2 divide-y divide-line rounded-2xl ring-1 ring-line">
        {value.map((slug, index) => {
          const product = bySlug.get(slug);
          return (
            <li key={slug} className="flex items-center gap-3 px-3 py-2">
              <span className="w-5 text-right text-[12px] tabular-nums text-muted">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{product?.name ?? "Product no longer exists"}</span>
                <span className="block text-[12px] text-muted">{product ? `${product.brand} · ${product.price}` : slug}</span>
              </span>
              <IconButton label="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}>
                <ArrowUpIcon />
              </IconButton>
              <IconButton label="Move down" disabled={index === value.length - 1} onClick={() => move(index, index + 1)}>
                <ArrowDownIcon />
              </IconButton>
              <IconButton label={`Remove ${product?.name ?? slug}`} onClick={() => onChange(value.filter((s) => s !== slug))}>
                <TrashIcon />
              </IconButton>
            </li>
          );
        })}
        {value.length === 0 ? <li className="px-3 py-3 text-[14px] text-muted">No products yet. Search below to add some.</li> : null}
      </ol>
      {error ? <p className="mt-1.5 text-[12px] font-semibold text-error">{error}</p> : null}
      {value.length < max ? (
        <div className="mt-3">
          <TextField label="Add a product" value={query} onChange={setQuery} placeholder="Search by name or brand" />
          {results.length > 0 ? (
            <ul className="mt-2 max-h-72 overflow-auto rounded-2xl ring-1 ring-line">
              {results.map((o) => (
                <li key={o.slug}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-ink/5 focus-visible:bg-ink/5"
                    onClick={() => {
                      onChange([...value, o.slug]);
                      setQuery("");
                    }}
                  >
                    <PlusIcon className="size-4 shrink-0 text-pink" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{o.name}</span>
                      <span className="block text-[12px] text-muted">
                        {o.brand} · {o.price}
                        {o.special ? " · on special" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : q ? (
            <p className="mt-2 text-[13px] text-muted">No matching products that aren&rsquo;t already on this shelf.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A banner image: upload (re-encoded on the server), alt text, and a focal point. Click the image
 * to set what stays in frame when it's cropped for phones and wide screens.
 */
export function ImageField({
  value,
  onChange,
  mediaBase,
  errorFor,
  path,
}: {
  value: ImageRef | undefined;
  onChange: (value: ImageRef | undefined) => void;
  mediaBase: string;
  errorFor: ErrorFor;
  path: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    const form = new FormData();
    form.set("file", file);
    const result = await uploadBannerImage(form);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    onChange({ ...result.data, alt: value?.alt ?? "", focalX: 0.5, focalY: 0.5 });
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px] font-semibold">Image</p>
      {value ? (
        <div className="relative overflow-hidden rounded-2xl bg-ink/5">
          <button
            type="button"
            className="relative block w-full cursor-crosshair"
            aria-label="Set the focal point: click the part of the image that must stay in frame"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const round = (n: number) => Math.min(1, Math.max(0, Math.round(n * 100) / 100));
              onChange({ ...value, focalX: round((event.clientX - rect.left) / rect.width), focalY: round((event.clientY - rect.top) / rect.height) });
            }}
          >
            <Image
              src={`${mediaBase}/${value.path}`}
              alt=""
              width={value.width}
              height={value.height}
              sizes="32rem"
              className="h-auto w-full"
            />
            <span
              aria-hidden="true"
              className="absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface shadow-lift ring-2 ring-ink"
              style={{ left: `${value.focalX * 100}%`, top: `${value.focalY * 100}%` }}
            />
          </button>
          <p className="px-3 py-2 text-[12px] text-muted">Click the image to choose what stays in frame on every screen.</p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          <UploadIcon className="size-4" />
          {busy ? "Uploading…" : value ? "Replace image" : "Upload image"}
        </Button>
        {value ? (
          <Button variant="danger" onClick={() => onChange(undefined)}>
            Remove image
          </Button>
        ) : null}
      </div>
      {message ? (
        <p className="text-[12px] font-semibold text-error" role="alert">
          {message}
        </p>
      ) : (
        <p className="text-[12px] text-muted">JPEG, PNG, WebP or HEIC, up to 15 MB. We resize it and remove location data.</p>
      )}
      {errorFor(`${path}`) ? <p className="text-[12px] font-semibold text-error">{errorFor(path)}</p> : null}
      {value ? (
        <TextField
          label="Describe the image"
          value={value.alt}
          max={200}
          onChange={(alt) => onChange({ ...value, alt })}
          error={errorFor(`${path}.alt`)}
          hint="For people using screen readers. Say what it shows, e.g. “Three children with new backpacks”."
        />
      ) : null}
    </div>
  );
}
